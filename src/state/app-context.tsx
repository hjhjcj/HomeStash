import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { parseNaturalLanguageSearch } from '@/ai/client';
import { DEFAULT_AI_CONFIG } from '@/ai/presets';
import {
  adjustItemQuantity,
  bulkInsertItems,
  clearAllHouseholdData,
  getAllItems,
  getAllLocations,
  getDb,
  isFtsEnabled,
  moveLocationNode,
  resetToDemoHousehold,
  searchDatabaseItems,
  setItemStatus,
  softDeleteItem,
  softDeleteLocation,
  upsertItem,
  upsertLocation,
} from '@/db/database';
import { daysUntilExpiry } from '@/db/search-fallback';
import { buildLocationMap, buildLocationTree, getLocationPathString } from '@/db/tree';
import { buildContainerQrPayload, suggestNextContainerCode } from '@/qr/protocol';
import { createWebDAVSyncStore } from '@/storage/media';
import {
  getLastSyncTimestamp,
  loadAIConfig,
  loadWebDAVConfig,
  saveAIConfig,
  saveWebDAVConfig,
  setLastSyncTimestamp,
} from '@/storage/settings';
import { syncWithWebDAV } from '@/sync/webdav-client';
import type {
  AIConfig,
  ItemRecord,
  LocationNode,
  LocationNodeType,
  LocationTreeNode,
  NLQueryIntent,
  RecognizedItemDraft,
  SearchResultItem,
  SyncReport,
  WebDAVConfig,
} from '@/types/models';
import { createUuid } from '@/utils/id';

export interface SearchRunOutcome {
  results: SearchResultItem[];
  intent: NLQueryIntent | null;
  usedAI: boolean;
  aiError: string | null;
}

interface AppContextValue {
  ready: boolean;
  syncing: boolean;
  ftsEnabled: boolean;
  locations: LocationNode[];
  items: ItemRecord[];
  locationMap: Map<string, LocationNode>;
  tree: LocationTreeNode[];
  expiringCount: number;
  takenOutCount: number;
  webdavConfig: WebDAVConfig;
  aiConfig: AIConfig;
  lastSyncAt: number | null;
  lastSyncError: string | null;
  refreshAll: () => Promise<void>;
  getPathForLocation: (locationId: string) => string;
  createOrUpdateLocation: (input: {
    id?: string;
    parentId: string | null;
    name: string;
    nodeType: LocationNodeType;
    code?: string;
    coverPhotoHash?: string | null;
  }) => Promise<LocationNode>;
  moveLocation: (locationId: string, newParentId: string | null) => Promise<void>;
  deleteLocation: (locationId: string) => Promise<void>;
  saveItem: (input: {
    id?: string;
    locationId: string;
    name: string;
    aliases: string[];
    category: ItemRecord['category'];
    quantity: number;
    unit: string;
    expiryDate: string | null;
    status: ItemRecord['status'];
    note: string;
    photoHash?: string | null;
  }) => Promise<ItemRecord>;
  saveRecognizedBatch: (
    locationId: string,
    drafts: RecognizedItemDraft[],
    photoHash: string | null,
    setAsContainerCover: boolean
  ) => Promise<number>;
  adjustQty: (itemId: string, delta: number) => Promise<void>;
  changeStatus: (itemId: string, status: ItemRecord['status']) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
  runSearch: (query: string, useAI: boolean) => Promise<SearchRunOutcome>;
  updateWebDAVConfig: (config: WebDAVConfig) => Promise<void>;
  updateAIConfig: (config: AIConfig) => Promise<void>;
  triggerSync: () => Promise<SyncReport>;
  resetDemoData: () => Promise<void>;
  clearAllData: () => Promise<void>;
}

const DEFAULT_WEBDAV_STATE: WebDAVConfig = {
  enabled: false,
  serverUrl: '',
  username: '',
  password: '',
  basePath: '/HomeStash',
  autoSyncOnStart: false,
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [ftsEnabled, setFtsEnabled] = useState(false);
  const [locations, setLocations] = useState<LocationNode[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [webdavConfig, setWebdavConfig] = useState<WebDAVConfig>(DEFAULT_WEBDAV_STATE);
  const [aiConfig, setAiConfig] = useState<AIConfig>(DEFAULT_AI_CONFIG);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    await getDb();
    const [locs, allItems, wdCfg, aiCfg, syncTs] = await Promise.all([
      getAllLocations(false),
      getAllItems(false),
      loadWebDAVConfig(),
      loadAIConfig(),
      getLastSyncTimestamp(),
    ]);
    setLocations(locs);
    setItems(allItems);
    setWebdavConfig(wdCfg);
    setAiConfig(aiCfg);
    setLastSyncAt(syncTs);
    setFtsEnabled(isFtsEnabled());
  }, []);

  const triggerSyncWithConfig = useCallback(
    async (cfg: WebDAVConfig): Promise<SyncReport> => {
      if (!cfg.serverUrl.trim()) {
        throw new Error('请先配置 WebDAV 服务器地址');
      }
      setSyncing(true);
      setLastSyncError(null);
      try {
        const store = createWebDAVSyncStore();
        const report = await syncWithWebDAV(cfg, store);
        await setLastSyncTimestamp(report.syncedAt);
        setLastSyncAt(report.syncedAt);
        await refreshAll();
        return report;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '同步失败';
        setLastSyncError(msg);
        throw err;
      } finally {
        setSyncing(false);
      }
    },
    [refreshAll]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await refreshAll();
        const wd = await loadWebDAVConfig();
        if (mounted) {
          setReady(true);
        }
        if (wd.enabled && wd.autoSyncOnStart && wd.serverUrl.trim()) {
          triggerSyncWithConfig(wd).catch(() => {
            // Keep offline startup resilient; error is surfaced in lastSyncError.
          });
        }
      } catch {
        if (mounted) {
          setReady(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshAll, triggerSyncWithConfig]);

  const locationMap = useMemo(() => buildLocationMap(locations), [locations]);
  const tree = useMemo(() => buildLocationTree(locations, items), [locations, items]);

  const expiringCount = useMemo(() => {
    const now = new Date();
    return items.filter((item) => {
      if (item.status === 'consumed' || !item.expiryDate) return false;
      const days = daysUntilExpiry(item.expiryDate, now);
      return days !== null && days <= 30;
    }).length;
  }, [items]);

  const takenOutCount = useMemo(
    () => items.filter((item) => item.status === 'taken_out').length,
    [items]
  );

  const getPathForLocation = useCallback(
    (locationId: string) => getLocationPathString(locationId, locationMap),
    [locationMap]
  );

  const createOrUpdateLocation = useCallback<AppContextValue['createOrUpdateLocation']>(
    async (input) => {
      const id = input.id ?? createUuid();
      const existing = locations.find((l) => l.id === id);
      const code =
        input.code?.trim() ||
        existing?.code ||
        suggestNextContainerCode(locations.map((l) => l.code));

      const saved = await upsertLocation({
        id,
        parentId: input.parentId,
        name: input.name.trim(),
        nodeType: input.nodeType,
        code,
        qrPayload: existing?.qrPayload ?? buildContainerQrPayload(id),
        coverPhotoHash:
          input.coverPhotoHash !== undefined
            ? input.coverPhotoHash
            : (existing?.coverPhotoHash ?? null),
        sortOrder: existing?.sortOrder ?? locations.length + 1,
      });
      await refreshAll();
      return saved;
    },
    [locations, refreshAll]
  );

  const moveLocation = useCallback<AppContextValue['moveLocation']>(
    async (locationId, newParentId) => {
      await moveLocationNode(locationId, newParentId);
      await refreshAll();
    },
    [refreshAll]
  );

  const deleteLocation = useCallback<AppContextValue['deleteLocation']>(
    async (locationId) => {
      await softDeleteLocation(locationId);
      await refreshAll();
    },
    [refreshAll]
  );

  const saveItem = useCallback<AppContextValue['saveItem']>(
    async (input) => {
      const id = input.id ?? createUuid();
      const existing = items.find((i) => i.id === id);
      const saved = await upsertItem({
        id,
        locationId: input.locationId,
        name: input.name.trim(),
        aliases: input.aliases,
        category: input.category,
        quantity: input.quantity,
        unit: input.unit.trim() || '个',
        expiryDate: input.expiryDate?.trim() || null,
        status: input.status,
        note: input.note.trim(),
        photoHash:
          input.photoHash !== undefined ? input.photoHash : (existing?.photoHash ?? null),
      });
      await refreshAll();
      return saved;
    },
    [items, refreshAll]
  );

  const saveRecognizedBatch = useCallback<AppContextValue['saveRecognizedBatch']>(
    async (locationId, drafts, photoHash, setAsContainerCover) => {
      const selected = drafts.filter((d) => d.selected && d.name.trim());
      if (selected.length === 0) return 0;

      await bulkInsertItems(
        selected.map((d) => ({
          id: createUuid(),
          locationId,
          name: d.name.trim(),
          aliases: d.aliases,
          category: d.category,
          quantity: d.quantity,
          unit: d.unit || '个',
          expiryDate: d.expiryDate,
          status: 'stored',
          note: 'AI 拍照识物录入',
          photoHash,
        }))
      );

      if (setAsContainerCover && photoHash) {
        const loc = locations.find((l) => l.id === locationId);
        if (loc) {
          await upsertLocation({
            ...loc,
            coverPhotoHash: photoHash,
          });
        }
      }

      await refreshAll();
      return selected.length;
    },
    [locations, refreshAll]
  );

  const adjustQty = useCallback<AppContextValue['adjustQty']>(
    async (itemId, delta) => {
      await adjustItemQuantity(itemId, delta);
      await refreshAll();
    },
    [refreshAll]
  );

  const changeStatus = useCallback<AppContextValue['changeStatus']>(
    async (itemId, status) => {
      await setItemStatus(itemId, status);
      await refreshAll();
    },
    [refreshAll]
  );

  const deleteItem = useCallback<AppContextValue['deleteItem']>(
    async (itemId) => {
      await softDeleteItem(itemId);
      await refreshAll();
    },
    [refreshAll]
  );

  const runSearch = useCallback<AppContextValue['runSearch']>(
    async (query, useAI) => {
      const trimmed = query.trim();
      if (!trimmed) {
        const recent = await searchDatabaseItems({ query: '', limit: 30 });
        return { results: recent, intent: null, usedAI: false, aiError: null };
      }

      if (useAI && aiConfig.enabled && aiConfig.baseUrl.trim()) {
        try {
          const intent = await parseNaturalLanguageSearch(aiConfig, trimmed);
          const results = await searchDatabaseItems({ query: trimmed, intent, limit: 60 });
          return { results, intent, usedAI: true, aiError: null };
        } catch (err) {
          const fallbackResults = await searchDatabaseItems({ query: trimmed, limit: 60 });
          return {
            results: fallbackResults,
            intent: null,
            usedAI: false,
            aiError: err instanceof Error ? err.message : 'AI 解析失败，已自动切换为本地离线检索',
          };
        }
      }

      const results = await searchDatabaseItems({ query: trimmed, limit: 60 });
      return { results, intent: null, usedAI: false, aiError: null };
    },
    [aiConfig]
  );

  const updateWebDAVConfig = useCallback(async (config: WebDAVConfig) => {
    await saveWebDAVConfig(config);
    setWebdavConfig(config);
  }, []);

  const updateAIConfig = useCallback(async (config: AIConfig) => {
    await saveAIConfig(config);
    setAiConfig(config);
  }, []);

  const triggerSync = useCallback(
    () => triggerSyncWithConfig(webdavConfig),
    [triggerSyncWithConfig, webdavConfig]
  );

  const resetDemoData = useCallback(async () => {
    await resetToDemoHousehold();
    await refreshAll();
  }, [refreshAll]);

  const clearAllData = useCallback(async () => {
    await clearAllHouseholdData();
    await refreshAll();
  }, [refreshAll]);

  const value: AppContextValue = {
    ready,
    syncing,
    ftsEnabled,
    locations,
    items,
    locationMap,
    tree,
    expiringCount,
    takenOutCount,
    webdavConfig,
    aiConfig,
    lastSyncAt,
    lastSyncError,
    refreshAll,
    getPathForLocation,
    createOrUpdateLocation,
    moveLocation,
    deleteLocation,
    saveItem,
    saveRecognizedBatch,
    adjustQty,
    changeStatus,
    deleteItem,
    runSearch,
    updateWebDAVConfig,
    updateAIConfig,
    triggerSync,
    resetDemoData,
    clearAllData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
