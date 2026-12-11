export type LocationNodeType = 'home' | 'room' | 'furniture' | 'container';

export type ItemStatus = 'stored' | 'taken_out' | 'consumed';

export const ITEM_CATEGORIES = [
  '数码配件',
  '医药健康',
  '五金工具',
  '日用百货',
  '衣物织品',
  '证件票据',
  '食品囤货',
  '厨卫清洁',
  '户外出行',
  '其他',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number] | (string & {});

export interface LocationNode {
  id: string;
  parentId: string | null;
  name: string;
  nodeType: LocationNodeType;
  code: string;
  qrPayload: string;
  coverPhotoHash: string | null;
  sortOrder: number;
  updatedAt: number;
  updatedBy: string;
  deletedAt: number | null;
}

export interface ItemRecord {
  id: string;
  locationId: string;
  name: string;
  aliases: string[];
  category: ItemCategory;
  quantity: number;
  unit: string;
  expiryDate: string | null;
  status: ItemStatus;
  note: string;
  photoHash: string | null;
  updatedAt: number;
  updatedBy: string;
  deletedAt: number | null;
}

export interface MediaBlobRecord {
  sha256: string;
  localUri: string;
  byteSize: number;
  width: number;
  height: number;
  uploadedToWebdav: boolean;
  createdAt: number;
}

export interface LocationTreeNode extends LocationNode {
  children: LocationTreeNode[];
  directItemCount: number;
  totalItemCount: number;
  pathNames: string[];
  pathString: string;
}

export interface SearchResultItem {
  item: ItemRecord;
  locationPath: string;
  locationIds: string[];
  score: number;
  matchedFields: string[];
}

export interface WebDAVConfig {
  enabled: boolean;
  serverUrl: string;
  username: string;
  password: string;
  basePath: string;
  autoSyncOnStart: boolean;
}

export type AIProviderPreset = 'openai' | 'gemini' | 'qwen' | 'deepseek' | 'custom';

export interface AIConfig {
  enabled: boolean;
  preset: AIProviderPreset;
  baseUrl: string;
  apiKey: string;
  visionModel: string;
  textModel: string;
}

export interface RecognizedItemDraft {
  tempId: string;
  name: string;
  aliases: string[];
  category: ItemCategory;
  quantity: number;
  unit: string;
  hasExpiry: boolean;
  confidence: number;
  selected: boolean;
  expiryDate: string | null;
}

export interface NLQueryIntent {
  keywords: string[];
  categories: string[];
  roomHint: string | null;
  statusFilter: ItemStatus | null;
  expiringWithinDays: number | null;
}

export interface DeviceSyncEnvelope {
  schemaVersion: 1;
  deviceId: string;
  exportedAt: number;
  locations: LocationNode[];
  items: ItemRecord[];
}

export interface BackupArchivePayload {
  format: 'homestash-backup';
  schemaVersion: 1;
  exportedAt: number;
  deviceId: string;
  locations: LocationNode[];
  items: ItemRecord[];
  /** Base64 encoded JPEG image data keyed by sha256 */
  blobsBase64: Record<string, string>;
}

export interface SyncReport {
  pushedLocations: number;
  pushedItems: number;
  pulledLocations: number;
  pulledItems: number;
  uploadedBlobs: number;
  downloadedBlobs: number;
  repairedCycles: number;
  syncedAt: number;
}
