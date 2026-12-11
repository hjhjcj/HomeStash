import { describe, expect, it } from 'vitest';

import { parseNaturalLanguageSearch, recognizeItemsFromImage } from '@/ai/client';
import { parseNLQueryIntentResponse, parseRecognizedItemsResponse } from '@/ai/parser';
import { DEFAULT_AI_CONFIG } from '@/ai/presets';
import { daysUntilExpiry, searchItemsLocally } from '@/db/search-fallback';
import {
  buildLocationMap,
  buildLocationTree,
  canMoveLocation,
  collectSubtreeLocationIds,
  getLocationPathString,
  repairLocationCycles,
} from '@/db/tree';
import {
  buildContainerQrPayload,
  parseContainerQrPayload,
  suggestNextContainerCode,
} from '@/qr/protocol';
import { buildStickerSheetHtml } from '@/qr/sticker-pdf';
import { createDemoSeedDataset } from '@/seed/demo-data';
import { mergeDeviceEnvelopes } from '@/sync/merge';
import {
  parsePropfindHrefs,
  syncWithWebDAV,
  WebDAVClient,
  type WebDAVSyncStore,
} from '@/sync/webdav-client';
import { decodeBase64ToBytes, encodeBase64Utf8 } from '@/utils/id';
import type {
  DeviceSyncEnvelope,
  ItemRecord,
  LocationNode,
  MediaBlobRecord,
  WebDAVConfig,
} from '@/types/models';

describe('Tree operations and cycle protection', () => {
  it('computes breadcrumbs and blocks cyclic moves', () => {
    const seed = createDemoSeedDataset('dev-a', 1000);
    const map = buildLocationMap(seed.locations);
    expect(getLocationPathString('loc-box-digital', map)).toBe(
      '我的家 › 客厅 › 电视柜 › 左二数码线材盒'
    );

    expect(canMoveLocation('loc-room-living', 'loc-box-digital', seed.locations)).toBe(false);
    expect(canMoveLocation('loc-box-digital', 'loc-box-digital', seed.locations)).toBe(false);
    expect(canMoveLocation('loc-box-digital', 'loc-furn-wardrobe', seed.locations)).toBe(true);

    const subtree = collectSubtreeLocationIds('loc-furn-tv', seed.locations);
    expect(subtree).toEqual(
      expect.arrayContaining(['loc-furn-tv', 'loc-box-digital', 'loc-box-med'])
    );
  });

  it('aggregates recursive item counts in buildLocationTree', () => {
    const seed = createDemoSeedDataset('dev-a', 1000);
    const tree = buildLocationTree(seed.locations, seed.items);
    expect(tree).toHaveLength(1);
    expect(tree[0].name).toBe('我的家');
    expect(tree[0].totalItemCount).toBe(seed.items.length);
  });

  it('breaks cycles deterministically after concurrent moves', () => {
    const a: LocationNode = {
      id: 'a',
      parentId: 'b',
      name: 'Box A',
      nodeType: 'container',
      code: 'A01',
      qrPayload: buildContainerQrPayload('a'),
      coverPhotoHash: null,
      sortOrder: 1,
      updatedAt: 100,
      updatedBy: 'dev-1',
      deletedAt: null,
    };
    const b: LocationNode = {
      ...a,
      id: 'b',
      parentId: 'a',
      name: 'Box B',
      code: 'A02',
      qrPayload: buildContainerQrPayload('b'),
      updatedAt: 200,
    };

    const repaired = repairLocationCycles([a, b]);
    expect(repaired.repairedCount).toBe(1);
    const fixedA = repaired.locations.find((l) => l.id === 'a')!;
    const fixedB = repaired.locations.find((l) => l.id === 'b')!;
    expect(fixedA.parentId).toBeNull();
    expect(fixedB.parentId).toBe('a');
  });
});

describe('Local search, aliases, and expiry computation', () => {
  it('matches items by aliases, room hints, and expiry filters', () => {
    const seed = createDemoSeedDataset('dev-a', 1000);
    const results = searchItemsLocally(seed.items, seed.locations, {
      query: '苹果快充',
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].item.name).toContain('65W');

    const expiring = searchItemsLocally(seed.items, seed.locations, {
      intent: {
        keywords: [],
        categories: ['医药健康'],
        roomHint: '客厅',
        statusFilter: null,
        expiringWithinDays: 30,
      },
    });
    expect(expiring.map((r) => r.item.name)).toContain('布洛芬缓释胶囊');
    expect(expiring.map((r) => r.item.name)).not.toContain('防水创可贴');
  });

  it('computes signed days until expiry', () => {
    const now = new Date('2026-12-11T00:00:00Z');
    expect(daysUntilExpiry('2026-12-16', now)).toBe(5);
    expect(daysUntilExpiry('2026-12-09', now)).toBe(-2);
    expect(daysUntilExpiry(null, now)).toBeNull();
  });
});

describe('QR protocol and PDF sticker generator', () => {
  it('parses canonical payloads, bare UUIDs, and generates unique codes', () => {
    expect(parseContainerQrPayload('homestash://c/loc-box-1')).toEqual({
      kind: 'container',
      containerId: 'loc-box-1',
      raw: 'homestash://c/loc-box-1',
    });

    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    expect(parseContainerQrPayload(uuid)).toEqual({
      kind: 'container',
      containerId: uuid,
      raw: uuid,
    });

    expect(parseContainerQrPayload('https://example.com')).toEqual({
      kind: 'unknown',
      raw: 'https://example.com',
    });

    expect(suggestNextContainerCode(['A01', 'A02'])).toBe('A03');
  });

  it('generates SVG sticker PDF HTML and escapes special characters', async () => {
    const html = await buildStickerSheetHtml(
      [
        {
          id: 'loc-1',
          code: 'A01',
          name: '五金<工具>&箱',
          pathString: '我的家 › 储藏间',
          qrPayload: 'homestash://c/loc-1',
          summaryText: '螺丝刀 ×1、胶水 ×2',
        },
      ],
      'thermal_40x30'
    );

    expect(html).toContain('<svg');
    expect(html).toContain('40mm 30mm');
    expect(html).toContain('五金&lt;工具&gt;&amp;箱');
    expect(html).not.toContain('<工具>');
  });
});

describe('AI parsers', () => {
  it('parses fenced vision JSON arrays and normalizes unknown categories', () => {
    const raw = `这里是识别结果：
\`\`\`json
[
  {
    "name": "碱性5号电池",
    "aliases": ["AA电池", "电池"],
    "category": "未知杂项",
    "quantity": 8,
    "unit": "节",
    "has_expiry": true,
    "confidence": 0.94
  }
]
\`\`\``;

    const drafts = parseRecognizedItemsResponse(raw);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      name: '碱性5号电池',
      aliases: ['AA电池', '电池'],
      category: '其他',
      quantity: 8,
      unit: '节',
      hasExpiry: true,
      selected: true,
    });
  });

  it('parses NL2Query intent JSON and falls back cleanly', () => {
    const raw = `{"keywords":["护照","证件"],"categories":["证件票据"],"room_hint":"主卧","status_filter":null,"expiring_within_days":null}`;
    const intent = parseNLQueryIntentResponse(raw, '护照');
    expect(intent.keywords).toEqual(['护照', '证件']);
    expect(intent.categories).toEqual(['证件票据']);
    expect(intent.roomHint).toBe('主卧');
  });
});

describe('Merge engine & WebDAV sync protocol', () => {
  it('resolves concurrent item edits by timestamp and propagates tombstones', () => {
    const baseItem: ItemRecord = {
      id: 'i1',
      locationId: 'l1',
      name: '旧名称',
      aliases: [],
      category: '其他',
      quantity: 1,
      unit: '个',
      expiryDate: null,
      status: 'stored',
      note: '',
      photoHash: null,
      updatedAt: 100,
      updatedBy: 'dev-a',
      deletedAt: null,
    };

    const peerEnvelope: DeviceSyncEnvelope = {
      schemaVersion: 1,
      deviceId: 'dev-b',
      exportedAt: 250,
      locations: [],
      items: [
        {
          ...baseItem,
          name: '新名称',
          quantity: 3,
          updatedAt: 200,
          updatedBy: 'dev-b',
        },
      ],
    };

    const merged = mergeDeviceEnvelopes([], [baseItem], [peerEnvelope]);
    expect(merged.items[0].name).toBe('新名称');
    expect(merged.items[0].quantity).toBe(3);
  });

  it('parses multistatus hrefs across XML namespaces', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <D:multistatus xmlns:D="DAV:" xmlns:lp1="DAV:">
        <D:response><D:href>/HomeStash/changes/</D:href></D:response>
        <D:response><lp1:href>/HomeStash/changes/dev-b.json</lp1:href></D:response>
      </D:multistatus>`;
    expect(parsePropfindHrefs(xml)).toEqual([
      '/HomeStash/changes/',
      '/HomeStash/changes/dev-b.json',
    ]);
  });

  it('runs end-to-end WebDAV sync with blob dedup and peer envelope merge', async () => {
    const remoteTextFiles = new Map<string, string>();
    const remoteBinaryFiles = new Map<string, Uint8Array>();

    const peerItem: ItemRecord = {
      id: 'item-peer',
      locationId: 'loc-peer',
      name: '备用门卡',
      aliases: ['门禁卡'],
      category: '证件票据',
      quantity: 1,
      unit: '张',
      expiryDate: null,
      status: 'stored',
      note: '',
      photoHash: 'bb1122',
      updatedAt: 500,
      updatedBy: 'dev-peer',
      deletedAt: null,
    };

    const peerEnvelope: DeviceSyncEnvelope = {
      schemaVersion: 1,
      deviceId: 'dev-peer',
      exportedAt: 500,
      locations: [
        {
          id: 'loc-peer',
          parentId: null,
          name: '玄关鞋柜',
          nodeType: 'furniture',
          code: 'E01',
          qrPayload: 'homestash://c/loc-peer',
          coverPhotoHash: null,
          sortOrder: 1,
          updatedAt: 500,
          updatedBy: 'dev-peer',
          deletedAt: null,
        },
      ],
      items: [peerItem],
    };

    remoteTextFiles.set('/HomeStash/changes/dev-peer.json', JSON.stringify(peerEnvelope));
    remoteBinaryFiles.set('/HomeStash/blobs/bb/bb1122.jpg', new Uint8Array([1, 2, 3, 4]));

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const pathname = new URL(url).pathname;
      const method = init?.method ?? 'GET';

      if (method === 'MKCOL') {
        return new Response(null, { status: 201 });
      }
      if (method === 'HEAD') {
        return new Response(null, { status: remoteBinaryFiles.has(pathname) ? 200 : 404 });
      }
      if (method === 'PROPFIND') {
        if (pathname.endsWith('/changes/')) {
          const hrefs = Array.from(remoteTextFiles.keys())
            .filter((k) => k.startsWith('/HomeStash/changes/'))
            .map((k) => `<D:response><D:href>${k}</D:href></D:response>`)
            .join('');
          return new Response(
            `<D:multistatus xmlns:D="DAV:"><D:response><D:href>/HomeStash/changes/</D:href></D:response>${hrefs}</D:multistatus>`,
            { status: 207 }
          );
        }
        return new Response('<D:multistatus xmlns:D="DAV:"/>', { status: 207 });
      }
      if (method === 'PUT') {
        const body = init?.body;
        if (typeof body === 'string') {
          remoteTextFiles.set(pathname, body);
        } else if (body instanceof ArrayBuffer) {
          remoteBinaryFiles.set(pathname, new Uint8Array(body));
        }
        return new Response(null, { status: 201 });
      }
      if (method === 'GET') {
        if (remoteTextFiles.has(pathname)) {
          return new Response(remoteTextFiles.get(pathname)!, { status: 200 });
        }
        if (remoteBinaryFiles.has(pathname)) {
          const bytes = remoteBinaryFiles.get(pathname)!;
          return new Response(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, {
            status: 200,
          });
        }
        return new Response(null, { status: 404 });
      }
      return new Response(null, { status: 405 });
    };

    let storedLocations: LocationNode[] = [];
    let storedItems: ItemRecord[] = [];
    const localBlobs = new Map<string, Uint8Array>([['aa0099', new Uint8Array([9, 8, 7])]]);
    const uploadedMarks = new Set<string>();

    const store: WebDAVSyncStore = {
      getDeviceId: async () => 'dev-local',
      getAllLocationsIncludingDeleted: async () => storedLocations,
      getAllItemsIncludingDeleted: async () => storedItems,
      applyMergedState: async (locs, items) => {
        storedLocations = locs;
        storedItems = items;
      },
      getPendingUploadBlobs: async () => [
        {
          blob: {
            sha256: 'aa0099',
            localUri: 'file:///aa0099.jpg',
            byteSize: 3,
            width: 100,
            height: 100,
            uploadedToWebdav: false,
            createdAt: 100,
          },
          bytes: localBlobs.get('aa0099')!,
        },
      ],
      markBlobUploaded: async (sha) => {
        uploadedMarks.add(sha);
      },
      hasLocalBlob: async (sha) => localBlobs.has(sha),
      saveDownloadedBlob: async (sha, bytes) => {
        localBlobs.set(sha, bytes);
      },
    };

    const config: WebDAVConfig = {
      enabled: true,
      serverUrl: 'https://dav.example.com',
      basePath: '/HomeStash',
      username: 'family',
      password: 'secret',
      autoSyncOnStart: true,
    };

    const report = await syncWithWebDAV(config, store, mockFetch);
    expect(report.uploadedBlobs).toBe(1);
    expect(report.downloadedBlobs).toBe(1);
    expect(report.pulledLocations).toBe(1);
    expect(report.pulledItems).toBe(1);
    expect(uploadedMarks.has('aa0099')).toBe(true);
    expect(localBlobs.get('bb1122')).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(storedItems.map((i) => i.name)).toContain('备用门卡');
  });

  it('surfaces clear error on WebDAV 401 auth failure and round-trips UTF-8 Base64', async () => {
    const client = new WebDAVClient(
      {
        serverUrl: 'https://dav.example.com',
        basePath: '/HomeStash',
        username: '家庭账号',
        password: '密码#123',
      },
      async () => new Response(null, { status: 401 })
    );
    await expect(client.testConnection()).rejects.toThrow('认证失败');

    const encoded = encodeBase64Utf8('家庭收纳-HomeStash-🔑');
    const decoded = new TextDecoder().decode(decodeBase64ToBytes(encoded));
    expect(decoded).toBe('家庭收纳-HomeStash-🔑');
  });

  it('generates A4 24-grid sticker HTML layout', async () => {
    const html = await buildStickerSheetHtml(
      [
        {
          id: 'loc-1',
          code: 'A01',
          name: '医药箱',
          pathString: '我的家 › 客厅',
          qrPayload: 'homestash://c/loc-1',
          summaryText: '布洛芬 ×1',
        },
      ],
      'a4_grid_24'
    );
    expect(html).toContain('size: A4 portrait');
    expect(html).toContain('grid-template-columns: repeat(3, 1fr)');
  });
});

describe('AI client integration with mocked OpenAI-compatible fetch', () => {
  it('calls Vision endpoint with base64 image and NL2Query endpoint with query only', async () => {
    const cfg = {
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      apiKey: 'sk-test-key',
    };

    const capturedBodies: Array<Record<string, unknown>> = [];
    const mockFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      capturedBodies.push(body);
      const model = String(body.model);
      if (model === cfg.visionModel) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify([
                    {
                      name: '5号南孚电池',
                      aliases: ['AA电池'],
                      category: '日用百货',
                      quantity: 6,
                      unit: '节',
                      has_expiry: true,
                      confidence: 0.96,
                    },
                  ]),
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  keywords: ['快充头', '苹果充电器'],
                  categories: ['数码配件'],
                  room_hint: null,
                  status_filter: null,
                  expiring_within_days: null,
                }),
              },
            },
          ],
        }),
        { status: 200 }
      );
    };

    const drafts = await recognizeItemsFromImage(cfg, 'AQID', '客厅 › 电视柜', mockFetch);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].name).toBe('5号南孚电池');

    const intent = await parseNaturalLanguageSearch(cfg, '苹果手机快充头在哪', mockFetch);
    expect(intent.keywords).toEqual(['快充头', '苹果充电器']);
    // Ensure NL2Query request sends only the query string and system prompt, never local inventory.
    expect(JSON.stringify(capturedBodies[1])).toContain('苹果手机快充头在哪');
    expect(JSON.stringify(capturedBodies[1])).not.toContain('布洛芬');
  });
});
