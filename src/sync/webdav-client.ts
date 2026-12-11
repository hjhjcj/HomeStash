import { mergeDeviceEnvelopes } from '@/sync/merge';
import type {
  DeviceSyncEnvelope,
  ItemRecord,
  LocationNode,
  MediaBlobRecord,
  SyncReport,
  WebDAVConfig,
} from '@/types/models';
import { encodeBase64Bytes, encodeBase64Utf8 } from '@/utils/id';

export type FetchLike = typeof fetch;

export interface WebDAVSyncStore {
  getDeviceId(): Promise<string>;
  getAllLocationsIncludingDeleted(): Promise<LocationNode[]>;
  getAllItemsIncludingDeleted(): Promise<ItemRecord[]>;
  applyMergedState(locations: LocationNode[], items: ItemRecord[]): Promise<void>;
  getPendingUploadBlobs(): Promise<Array<{ blob: MediaBlobRecord; bytes: Uint8Array }>>;
  markBlobUploaded(sha256: string): Promise<void>;
  hasLocalBlob(sha256: string): Promise<boolean>;
  saveDownloadedBlob(sha256: string, bytes: Uint8Array): Promise<void>;
}

export function normalizeWebDAVRoot(serverUrl: string, basePath: string): string {
  const cleanServer = serverUrl.trim().replace(/\/+$/, '');
  const cleanBase = basePath.trim().replace(/^\/+|\/+$/g, '');
  return cleanBase ? `${cleanServer}/${cleanBase}` : cleanServer;
}

/**
 * Extracts file/folder names from WebDAV PROPFIND multistatus XML across varied server prefixes.
 */
export function parsePropfindHrefs(xmlText: string): string[] {
  const hrefs: string[] = [];
  const regex = /<(?:[a-zA-Z0-9_-]+:)?href[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?href>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xmlText)) !== null) {
    try {
      hrefs.push(decodeURIComponent(match[1].trim()));
    } catch {
      hrefs.push(match[1].trim());
    }
  }
  return hrefs;
}

export class WebDAVClient {
  private readonly rootUrl: string;
  private readonly authHeader: string;
  private readonly fetchFn: FetchLike;

  constructor(config: Pick<WebDAVConfig, 'serverUrl' | 'basePath' | 'username' | 'password'>, fetchFn: FetchLike = fetch) {
    if (!config.serverUrl.trim()) {
      throw new Error('WebDAV 服务器地址不能为空');
    }
    this.rootUrl = normalizeWebDAVRoot(config.serverUrl, config.basePath);
    this.authHeader = `Basic ${encodeBase64Utf8(`${config.username}:${config.password}`)}`;
    this.fetchFn = fetchFn;
  }

  private urlFor(relativePath: string): string {
    const clean = relativePath.replace(/^\/+/, '');
    return clean ? `${this.rootUrl}/${clean}` : this.rootUrl;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return {
      Authorization: this.authHeader,
      ...extra,
    };
  }

  async testConnection(): Promise<void> {
    const res = await this.fetchFn(this.rootUrl, {
      method: 'PROPFIND',
      headers: this.headers({
        Depth: '0',
        'Content-Type': 'application/xml; charset=utf-8',
      }),
      body: '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>',
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error('WebDAV 认证失败，请检查用户名或应用密码');
    }
    if (!res.ok && res.status !== 207 && res.status !== 404) {
      throw new Error(`WebDAV 连接异常（HTTP ${res.status}）`);
    }
  }

  async ensureDirectory(relativeDir: string): Promise<void> {
    const parts = relativeDir.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const res = await this.fetchFn(this.urlFor(current), {
        method: 'MKCOL',
        headers: this.headers(),
      });
      // 201 Created, 405 Already Exists, 301/409/200 are acceptable on diverse servers
      if (!res.ok && res.status !== 405 && res.status !== 301 && res.status !== 409) {
        throw new Error(`创建远端目录 ${current} 失败（HTTP ${res.status}）`);
      }
    }
  }

  async listFiles(relativeDir: string): Promise<string[]> {
    const cleanDir = relativeDir.replace(/^\/+|\/+$/g, '');
    const res = await this.fetchFn(`${this.urlFor(cleanDir)}/`, {
      method: 'PROPFIND',
      headers: this.headers({
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      }),
      body: '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:displayname/></D:prop></D:propfind>',
    });

    if (res.status === 404) return [];
    if (!res.ok && res.status !== 207) {
      throw new Error(`列出目录 ${cleanDir} 失败（HTTP ${res.status}）`);
    }

    const xml = await res.text();
    const hrefs = parsePropfindHrefs(xml);
    const names = new Set<string>();
    for (const href of hrefs) {
      if (href.endsWith('/')) continue;
      const segments = href.split('/').filter(Boolean);
      const fileName = segments[segments.length - 1];
      if (fileName && fileName !== cleanDir.split('/').pop()) {
        names.add(fileName);
      }
    }
    return Array.from(names);
  }

  async exists(relativePath: string): Promise<boolean> {
    const res = await this.fetchFn(this.urlFor(relativePath), {
      method: 'HEAD',
      headers: this.headers(),
    });
    return res.ok;
  }

  async getText(relativePath: string): Promise<string | null> {
    const res = await this.fetchFn(this.urlFor(relativePath), {
      method: 'GET',
      headers: this.headers(),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`下载 ${relativePath} 失败（HTTP ${res.status}）`);
    }
    return res.text();
  }

  async putText(relativePath: string, content: string, contentType = 'application/json; charset=utf-8'): Promise<void> {
    const res = await this.fetchFn(this.urlFor(relativePath), {
      method: 'PUT',
      headers: this.headers({ 'Content-Type': contentType }),
      body: content,
    });
    if (!res.ok) {
      throw new Error(`上传 ${relativePath} 失败（HTTP ${res.status}）`);
    }
  }

  async getBytes(relativePath: string): Promise<Uint8Array | null> {
    const res = await this.fetchFn(this.urlFor(relativePath), {
      method: 'GET',
      headers: this.headers(),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`下载图片 ${relativePath} 失败（HTTP ${res.status}）`);
    }
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  }

  async putBytes(relativePath: string, bytes: Uint8Array, contentType = 'image/jpeg'): Promise<void> {
    // Pass base64 or Uint8Array directly; React Native fetch accepts Uint8Array/ArrayBufferView.
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const res = await this.fetchFn(this.urlFor(relativePath), {
      method: 'PUT',
      headers: this.headers({ 'Content-Type': contentType }),
      body,
    });
    if (!res.ok) {
      throw new Error(`上传图片 ${relativePath} 失败（HTTP ${res.status}）`);
    }
  }
}

export async function syncWithWebDAV(
  config: WebDAVConfig,
  store: WebDAVSyncStore,
  fetchFn: FetchLike = fetch
): Promise<SyncReport> {
  const client = new WebDAVClient(config, fetchFn);
  await client.ensureDirectory('changes');
  await client.ensureDirectory('blobs');

  const deviceId = await store.getDeviceId();
  const localLocations = await store.getAllLocationsIncludingDeleted();
  const localItems = await store.getAllItemsIncludingDeleted();

  // 1. Upload un-synced content-addressed media blobs (deduplicated by SHA-256).
  let uploadedBlobs = 0;
  const pendingBlobs = await store.getPendingUploadBlobs();
  for (const { blob, bytes } of pendingBlobs) {
    const prefix = blob.sha256.slice(0, 2);
    const remoteBlobPath = `blobs/${prefix}/${blob.sha256}.jpg`;
    const alreadyExists = await client.exists(remoteBlobPath);
    if (!alreadyExists) {
      await client.ensureDirectory(`blobs/${prefix}`);
      await client.putBytes(remoteBlobPath, bytes, 'image/jpeg');
      uploadedBlobs += 1;
    }
    await store.markBlobUploaded(blob.sha256);
  }

  // 2. Push this device's envelope.
  const myEnvelope: DeviceSyncEnvelope = {
    schemaVersion: 1,
    deviceId,
    exportedAt: Date.now(),
    locations: localLocations,
    items: localItems,
  };
  await client.putText(`changes/${deviceId}.json`, JSON.stringify(myEnvelope));

  // 3. Pull and deterministically merge all peer device envelopes.
  const changeFiles = await client.listFiles('changes');
  const remoteEnvelopes: DeviceSyncEnvelope[] = [];
  for (const fileName of changeFiles) {
    if (!fileName.endsWith('.json') || fileName === `${deviceId}.json`) continue;
    const raw = await client.getText(`changes/${fileName}`);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as DeviceSyncEnvelope;
      if (parsed && Array.isArray(parsed.locations) && Array.isArray(parsed.items)) {
        remoteEnvelopes.push(parsed);
      }
    } catch {
      // Skip malformed remote file rather than aborting other devices.
    }
  }

  const merged = mergeDeviceEnvelopes(localLocations, localItems, remoteEnvelopes);
  await store.applyMergedState(merged.locations, merged.items);

  // 4. Download missing image blobs referenced by merged active records.
  const neededHashes = new Set<string>();
  for (const loc of merged.locations) {
    if (loc.deletedAt === null && loc.coverPhotoHash) {
      neededHashes.add(loc.coverPhotoHash);
    }
  }
  for (const item of merged.items) {
    if (item.deletedAt === null && item.photoHash) {
      neededHashes.add(item.photoHash);
    }
  }

  let downloadedBlobs = 0;
  for (const sha256 of neededHashes) {
    if (await store.hasLocalBlob(sha256)) continue;
    const prefix = sha256.slice(0, 2);
    const bytes = await client.getBytes(`blobs/${prefix}/${sha256}.jpg`);
    if (bytes && bytes.length > 0) {
      await store.saveDownloadedBlob(sha256, bytes);
      downloadedBlobs += 1;
    }
  }

  // Keep reference to encodeBase64Bytes for external callers if needed.
  void encodeBase64Bytes;

  return {
    pushedLocations: localLocations.length,
    pushedItems: localItems.length,
    pulledLocations: merged.pulledLocations,
    pulledItems: merged.pulledItems,
    uploadedBlobs,
    downloadedBlobs,
    repairedCycles: merged.repairedCycles,
    syncedAt: Date.now(),
  };
}
