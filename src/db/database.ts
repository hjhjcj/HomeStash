import * as SQLite from 'expo-sqlite';

import { searchItemsLocally, type LocalSearchOptions } from '@/db/search-fallback';
import {
  buildLocationMap,
  canMoveLocation,
  collectSubtreeLocationIds,
  getLocationPathString,
} from '@/db/tree';
import { createDemoSeedDataset } from '@/seed/demo-data';
import type {
  ItemRecord,
  LocationNode,
  MediaBlobRecord,
  SearchResultItem,
} from '@/types/models';
import { createUuid } from '@/utils/id';

const DB_NAME = 'homestash.db';

interface LocationRow {
  id: string;
  parent_id: string | null;
  name: string;
  node_type: LocationNode['nodeType'];
  code: string;
  qr_payload: string;
  cover_photo_hash: string | null;
  sort_order: number;
  updated_at: number;
  updated_by: string;
  deleted_at: number | null;
}

interface ItemRow {
  id: string;
  location_id: string;
  name: string;
  aliases_json: string;
  category: string;
  quantity: number;
  unit: string;
  expiry_date: string | null;
  status: ItemRecord['status'];
  note: string;
  photo_hash: string | null;
  updated_at: number;
  updated_by: string;
  deleted_at: number | null;
}

interface MediaBlobRow {
  sha256: string;
  local_uri: string;
  byte_size: number;
  width: number;
  height: number;
  uploaded_to_webdav: number;
  created_at: number;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let ftsAvailable = false;

function mapLocationRow(row: LocationRow): LocationNode {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    nodeType: row.node_type,
    code: row.code,
    qrPayload: row.qr_payload,
    coverPhotoHash: row.cover_photo_hash,
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
    deletedAt: row.deleted_at,
  };
}

function mapItemRow(row: ItemRow): ItemRecord {
  let aliases: string[] = [];
  try {
    const parsed = JSON.parse(row.aliases_json);
    if (Array.isArray(parsed)) {
      aliases = parsed.filter((a): a is string => typeof a === 'string');
    }
  } catch {
    aliases = [];
  }
  return {
    id: row.id,
    locationId: row.location_id,
    name: row.name,
    aliases,
    category: row.category,
    quantity: row.quantity,
    unit: row.unit,
    expiryDate: row.expiry_date,
    status: row.status,
    note: row.note,
    photoHash: row.photo_hash,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
    deletedAt: row.deleted_at,
  };
}

function mapBlobRow(row: MediaBlobRow): MediaBlobRecord {
  return {
    sha256: row.sha256,
    localUri: row.local_uri,
    byteSize: row.byte_size,
    width: row.width,
    height: row.height,
    uploadedToWebdav: row.uploaded_to_webdav === 1,
    createdAt: row.created_at,
  };
}

async function openAndMigrate(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = OFF;

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY NOT NULL,
      parent_id TEXT,
      name TEXT NOT NULL,
      node_type TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      qr_payload TEXT NOT NULL,
      cover_photo_hash TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      updated_by TEXT NOT NULL,
      deleted_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_locations_parent ON locations(parent_id);

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY NOT NULL,
      location_id TEXT NOT NULL,
      name TEXT NOT NULL,
      aliases_json TEXT NOT NULL DEFAULT '[]',
      category TEXT NOT NULL DEFAULT '其他',
      quantity INTEGER NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT '个',
      expiry_date TEXT,
      status TEXT NOT NULL DEFAULT 'stored',
      note TEXT NOT NULL DEFAULT '',
      photo_hash TEXT,
      updated_at INTEGER NOT NULL,
      updated_by TEXT NOT NULL,
      deleted_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_items_location ON items(location_id);
    CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
    CREATE INDEX IF NOT EXISTS idx_items_expiry ON items(expiry_date);

    CREATE TABLE IF NOT EXISTS media_blobs (
      sha256 TEXT PRIMARY KEY NOT NULL,
      local_uri TEXT NOT NULL,
      byte_size INTEGER NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      uploaded_to_webdav INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_kv (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  try {
    await db.execAsync(`
      CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
        item_id UNINDEXED,
        search_text
      );
    `);
    ftsAvailable = true;
  } catch {
    ftsAvailable = false;
  }

  // Ensure device_id exists.
  const devRow = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_kv WHERE key = ?',
    ['device_id']
  );
  if (!devRow) {
    await db.runAsync('INSERT OR REPLACE INTO app_kv (key, value) VALUES (?, ?)', [
      'device_id',
      `dev-${createUuid().slice(0, 8)}`,
    ]);
  }

  // Seed sample household once on brand-new install.
  const seededRow = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_kv WHERE key = ?',
    ['initial_seed_done']
  );
  if (!seededRow) {
    const existingCount = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM locations'
    );
    if ((existingCount?.cnt ?? 0) === 0) {
      const deviceId = await getDeviceIdFromDb(db);
      const demo = createDemoSeedDataset(deviceId);
      await replaceDatabaseRecords(db, demo.locations, demo.items);
    }
    await db.runAsync('INSERT OR REPLACE INTO app_kv (key, value) VALUES (?, ?)', [
      'initial_seed_done',
      '1',
    ]);
  }

  return db;
}

async function getDeviceIdFromDb(db: SQLite.SQLiteDatabase): Promise<string> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_kv WHERE key = ?',
    ['device_id']
  );
  return row?.value ?? 'dev-local';
}

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = openAndMigrate();
  }
  return dbPromise;
}

async function rebuildFtsIndex(db: SQLite.SQLiteDatabase): Promise<void> {
  if (!ftsAvailable) return;
  const locRows = await db.getAllAsync<LocationRow>(
    'SELECT * FROM locations WHERE deleted_at IS NULL'
  );
  const itemRows = await db.getAllAsync<ItemRow>(
    'SELECT * FROM items WHERE deleted_at IS NULL'
  );
  const locMap = buildLocationMap(locRows.map(mapLocationRow));

  await db.execAsync('DELETE FROM items_fts;');
  for (const row of itemRows) {
    const item = mapItemRow(row);
    const pathText = getLocationPathString(item.locationId, locMap, ' ');
    const searchText = [item.name, ...item.aliases, item.category, item.note, pathText]
      .filter(Boolean)
      .join(' ');
    await db.runAsync('INSERT INTO items_fts (item_id, search_text) VALUES (?, ?)', [
      item.id,
      searchText,
    ]);
  }
}

async function replaceDatabaseRecords(
  db: SQLite.SQLiteDatabase,
  locations: LocationNode[],
  items: ItemRecord[]
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync('DELETE FROM locations; DELETE FROM items;');
    for (const loc of locations) {
      await txn.runAsync(
        `INSERT INTO locations (
          id, parent_id, name, node_type, code, qr_payload, cover_photo_hash,
          sort_order, updated_at, updated_by, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          loc.id,
          loc.parentId,
          loc.name,
          loc.nodeType,
          loc.code,
          loc.qrPayload,
          loc.coverPhotoHash,
          loc.sortOrder,
          loc.updatedAt,
          loc.updatedBy,
          loc.deletedAt,
        ]
      );
    }
    for (const item of items) {
      await txn.runAsync(
        `INSERT INTO items (
          id, location_id, name, aliases_json, category, quantity, unit,
          expiry_date, status, note, photo_hash, updated_at, updated_by, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.locationId,
          item.name,
          JSON.stringify(item.aliases),
          item.category,
          item.quantity,
          item.unit,
          item.expiryDate,
          item.status,
          item.note,
          item.photoHash,
          item.updatedAt,
          item.updatedBy,
          item.deletedAt,
        ]
      );
    }
  });
  await rebuildFtsIndex(db);
}

export async function getDeviceId(): Promise<string> {
  const db = await getDb();
  return getDeviceIdFromDb(db);
}

export async function getKv(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_kv WHERE key = ?',
    [key]
  );
  return row?.value ?? null;
}

export async function setKv(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT OR REPLACE INTO app_kv (key, value) VALUES (?, ?)', [key, value]);
}

export async function getAllLocations(includeDeleted = false): Promise<LocationNode[]> {
  const db = await getDb();
  const sql = includeDeleted
    ? 'SELECT * FROM locations ORDER BY sort_order ASC, name ASC'
    : 'SELECT * FROM locations WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC';
  const rows = await db.getAllAsync<LocationRow>(sql);
  return rows.map(mapLocationRow);
}

export async function getAllItems(includeDeleted = false): Promise<ItemRecord[]> {
  const db = await getDb();
  const sql = includeDeleted
    ? 'SELECT * FROM items ORDER BY updated_at DESC'
    : 'SELECT * FROM items WHERE deleted_at IS NULL ORDER BY updated_at DESC';
  const rows = await db.getAllAsync<ItemRow>(sql);
  return rows.map(mapItemRow);
}

export async function upsertLocation(
  input: Omit<LocationNode, 'updatedAt' | 'updatedBy' | 'deletedAt'>
): Promise<LocationNode> {
  const db = await getDb();
  const deviceId = await getDeviceIdFromDb(db);
  const now = Date.now();
  const existingLocations = await getAllLocations(false);

  if (input.parentId && !canMoveLocation(input.id, input.parentId, existingLocations)) {
    throw new Error('不能将空间节点移动到自己或子空间下');
  }

  const record: LocationNode = {
    ...input,
    updatedAt: now,
    updatedBy: deviceId,
    deletedAt: null,
  };

  await db.runAsync(
    `INSERT OR REPLACE INTO locations (
      id, parent_id, name, node_type, code, qr_payload, cover_photo_hash,
      sort_order, updated_at, updated_by, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.parentId,
      record.name,
      record.nodeType,
      record.code,
      record.qrPayload,
      record.coverPhotoHash,
      record.sortOrder,
      record.updatedAt,
      record.updatedBy,
      record.deletedAt,
    ]
  );

  await rebuildFtsIndex(db);
  return record;
}

export async function moveLocationNode(
  locationId: string,
  newParentId: string | null
): Promise<void> {
  const all = await getAllLocations(false);
  const target = all.find((l) => l.id === locationId);
  if (!target) throw new Error('空间节点不存在');
  if (!canMoveLocation(locationId, newParentId, all)) {
    throw new Error('目标位置不能是当前空间或其子空间');
  }
  await upsertLocation({
    ...target,
    parentId: newParentId,
  });
}

export async function softDeleteLocation(locationId: string): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceIdFromDb(db);
  const now = Date.now();
  const allLocations = await getAllLocations(false);
  const subtreeIds = collectSubtreeLocationIds(locationId, allLocations);
  if (subtreeIds.length === 0) return;

  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const id of subtreeIds) {
      await txn.runAsync(
        'UPDATE locations SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE id = ?',
        [now, now, deviceId, id]
      );
      await txn.runAsync(
        'UPDATE items SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE location_id = ? AND deleted_at IS NULL',
        [now, now, deviceId, id]
      );
    }
  });
  await rebuildFtsIndex(db);
}

export async function upsertItem(
  input: Omit<ItemRecord, 'updatedAt' | 'updatedBy' | 'deletedAt'>
): Promise<ItemRecord> {
  const db = await getDb();
  const deviceId = await getDeviceIdFromDb(db);
  const now = Date.now();
  const record: ItemRecord = {
    ...input,
    quantity: Math.max(0, Math.round(input.quantity)),
    updatedAt: now,
    updatedBy: deviceId,
    deletedAt: null,
  };

  await db.runAsync(
    `INSERT OR REPLACE INTO items (
      id, location_id, name, aliases_json, category, quantity, unit,
      expiry_date, status, note, photo_hash, updated_at, updated_by, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.locationId,
      record.name,
      JSON.stringify(record.aliases),
      record.category,
      record.quantity,
      record.unit,
      record.expiryDate,
      record.status,
      record.note,
      record.photoHash,
      record.updatedAt,
      record.updatedBy,
      record.deletedAt,
    ]
  );
  await rebuildFtsIndex(db);
  return record;
}

export async function bulkInsertItems(
  inputs: Array<Omit<ItemRecord, 'updatedAt' | 'updatedBy' | 'deletedAt'>>
): Promise<void> {
  if (inputs.length === 0) return;
  const db = await getDb();
  const deviceId = await getDeviceIdFromDb(db);
  const now = Date.now();

  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const input of inputs) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO items (
          id, location_id, name, aliases_json, category, quantity, unit,
          expiry_date, status, note, photo_hash, updated_at, updated_by, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id,
          input.locationId,
          input.name,
          JSON.stringify(input.aliases),
          input.category,
          Math.max(0, Math.round(input.quantity)),
          input.unit,
          input.expiryDate,
          input.status,
          input.note,
          input.photoHash,
          now,
          deviceId,
          null,
        ]
      );
    }
  });
  await rebuildFtsIndex(db);
}

export async function adjustItemQuantity(itemId: string, delta: number): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<ItemRow>('SELECT * FROM items WHERE id = ?', [itemId]);
  if (!row) return;
  const item = mapItemRow(row);
  const nextQty = Math.max(0, item.quantity + delta);
  await upsertItem({
    ...item,
    quantity: nextQty,
    status: nextQty === 0 ? 'consumed' : item.status === 'consumed' ? 'stored' : item.status,
  });
}

export async function setItemStatus(
  itemId: string,
  status: ItemRecord['status']
): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<ItemRow>('SELECT * FROM items WHERE id = ?', [itemId]);
  if (!row) return;
  const item = mapItemRow(row);
  await upsertItem({ ...item, status });
}

export async function softDeleteItem(itemId: string): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceIdFromDb(db);
  const now = Date.now();
  await db.runAsync(
    'UPDATE items SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE id = ?',
    [now, now, deviceId, itemId]
  );
  await rebuildFtsIndex(db);
}

export async function applyMergedState(
  locations: LocationNode[],
  items: ItemRecord[]
): Promise<void> {
  const db = await getDb();
  await replaceDatabaseRecords(db, locations, items);
}

export async function searchDatabaseItems(
  options: LocalSearchOptions
): Promise<SearchResultItem[]> {
  const [locations, items] = await Promise.all([
    getAllLocations(false),
    getAllItems(false),
  ]);

  if (ftsAvailable && options.query && options.query.trim().length > 0 && !options.intent) {
    const db = await getDb();
    const cleanTokens = options.query
      .trim()
      .replace(/["'*():^]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (cleanTokens.length > 0) {
      try {
        const ftsMatchExpr = cleanTokens.map((t) => `${t}*`).join(' OR ');
        const matchedIds = await db.getAllAsync<{ item_id: string }>(
          'SELECT item_id FROM items_fts WHERE items_fts MATCH ? LIMIT 80',
          [ftsMatchExpr]
        );
        if (matchedIds.length > 0) {
          const idSet = new Set(matchedIds.map((r) => r.item_id));
          const subset = items.filter((i) => idSet.has(i.id));
          const ftsRanked = searchItemsLocally(subset, locations, options);
          if (ftsRanked.length > 0) {
            return ftsRanked;
          }
        }
      } catch {
        // Fall through cleanly to substring/pinyin-free full local scoring.
      }
    }
  }

  return searchItemsLocally(items, locations, options);
}

export async function upsertMediaBlob(blob: MediaBlobRecord): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO media_blobs (
      sha256, local_uri, byte_size, width, height, uploaded_to_webdav, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      blob.sha256,
      blob.localUri,
      blob.byteSize,
      blob.width,
      blob.height,
      blob.uploadedToWebdav ? 1 : 0,
      blob.createdAt,
    ]
  );
}

export async function getMediaBlob(sha256: string): Promise<MediaBlobRecord | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<MediaBlobRow>(
    'SELECT * FROM media_blobs WHERE sha256 = ?',
    [sha256]
  );
  return row ? mapBlobRow(row) : null;
}

export async function getAllMediaBlobs(): Promise<MediaBlobRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<MediaBlobRow>('SELECT * FROM media_blobs');
  return rows.map(mapBlobRow);
}

export async function markMediaBlobUploaded(sha256: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE media_blobs SET uploaded_to_webdav = 1 WHERE sha256 = ?', [
    sha256,
  ]);
}

export async function resetToDemoHousehold(): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceIdFromDb(db);
  const demo = createDemoSeedDataset(deviceId);
  await replaceDatabaseRecords(db, demo.locations, demo.items);
}

export async function clearAllHouseholdData(): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceIdFromDb(db);
  const now = Date.now();
  const [locs, items] = await Promise.all([getAllLocations(true), getAllItems(true)]);
  const tombstonedLocs = locs.map((l) => ({
    ...l,
    deletedAt: l.deletedAt ?? now,
    updatedAt: now,
    updatedBy: deviceId,
  }));
  const tombstonedItems = items.map((i) => ({
    ...i,
    deletedAt: i.deletedAt ?? now,
    updatedAt: now,
    updatedBy: deviceId,
  }));
  await replaceDatabaseRecords(db, tombstonedLocs, tombstonedItems);
}

export function isFtsEnabled(): boolean {
  return ftsAvailable;
}
