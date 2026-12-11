import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ItemCard } from '@/components/ItemCard';
import { ItemFormModal } from '@/components/ItemFormModal';
import { ScannerModal } from '@/components/ScannerModal';
import { useAppPalette } from '@/constants/palette';
import { daysUntilExpiry, searchItemsLocally } from '@/db/search-fallback';
import { useApp, type SearchRunOutcome } from '@/state/app-context';
import type { ItemRecord } from '@/types/models';

type QuickFilter = 'all' | 'expiring' | 'taken_out';

export default function SearchHomeScreen() {
  const p = useAppPalette();
  const router = useRouter();
  const {
    ready,
    items,
    locations,
    tree,
    expiringCount,
    takenOutCount,
    aiConfig,
    ftsEnabled,
    syncing,
    lastSyncAt,
    getPathForLocation,
    runSearch,
    adjustQty,
    changeStatus,
  } = useApp();

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<QuickFilter>('all');
  const [useAI, setUseAI] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchOutcome, setSearchOutcome] = useState<SearchRunOutcome | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItemRecord | null>(null);

  const openLocation = useCallback(
    (id: string) => {
      router.push({ pathname: '/location/[id]', params: { id } });
    },
    [router]
  );

  // Instant local search whenever query changes in offline mode.
  useEffect(() => {
    if (!ready) return;
    if (useAI && query.trim().length > 0) return;

    let cancelled = false;
    (async () => {
      const outcome = await runSearch(query, false);
      if (!cancelled) {
        setSearchOutcome(outcome);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, query, useAI, items, locations, runSearch]);

  const handleTriggerAISearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const outcome = await runSearch(query, true);
      setSearchOutcome(outcome);
    } finally {
      setSearching(false);
    }
  };

  const displayedResults = useMemo(() => {
    if (filterMode === 'expiring') {
      const now = new Date();
      return searchItemsLocally(items, locations, { query }, now).filter((r) => {
        if (!r.item.expiryDate || r.item.status === 'consumed') return false;
        const days = daysUntilExpiry(r.item.expiryDate, now);
        return days !== null && days <= 30;
      });
    }
    if (filterMode === 'taken_out') {
      return searchItemsLocally(items, locations, {
        query,
        intent: {
          keywords: [],
          categories: [],
          roomHint: null,
          statusFilter: 'taken_out',
          expiringWithinDays: null,
        },
      });
    }
    return searchOutcome?.results ?? [];
  }, [filterMode, items, locations, query, searchOutcome]);

  const rooms = useMemo(
    () => locations.filter((l) => l.nodeType === 'room'),
    [locations]
  );

  const countForSubtree = useCallback(
    (locId: string) => {
      const findInTree = (nodes: typeof tree): number | null => {
        for (const n of nodes) {
          if (n.id === locId) return n.totalItemCount;
          const nested = findInTree(n.children);
          if (nested !== null) return nested;
        }
        return null;
      };
      return findInTree(tree) ?? 0;
    },
    [tree]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: p.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.brandTitle, { color: p.text }]}>寻物记 HomeStash</Text>
            <Text style={[styles.brandSub, { color: p.textMuted }]}>
              {items.length} 件物品 · {locations.length} 个空间位置 ·{' '}
              {ftsEnabled ? 'FTS5 离线检索' : '本地索引'}
              {syncing ? ' · 同步中...' : lastSyncAt ? ' · 已同步' : ''}
            </Text>
          </View>
          <Pressable
            onPress={() => setScannerOpen(true)}
            style={[styles.scanHeaderBtn, { backgroundColor: p.primary }]}>
            <Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />
            <Text style={styles.scanHeaderText}>扫箱码</Text>
          </Pressable>
        </View>

        <View style={[styles.searchBox, { backgroundColor: p.card, borderColor: p.border }]}>
          <Ionicons name="search" size={18} color={p.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (useAI) handleTriggerAISearch();
            }}
            returnKeyType="search"
            placeholder={
              useAI
                ? '试试问：给苹果手机用的快充头放哪了？'
                : '搜物品名称、别名（如 退烧药 / 数据线 / 护照）'
            }
            placeholderTextColor={p.textMuted}
            style={[styles.searchInput, { color: p.text }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={p.textMuted} />
            </Pressable>
          )}
        </View>

        <View style={styles.toolbarRow}>
          <Pressable
            onPress={() => setUseAI((v) => !v)}
            style={[
              styles.toolChip,
              {
                backgroundColor: useAI ? p.primarySoft : p.card,
                borderColor: useAI ? p.primary : p.border,
              },
            ]}>
            <Ionicons name="sparkles-outline" size={15} color={useAI ? p.primary : p.textMuted} />
            <Text style={{ color: useAI ? p.primary : p.textMuted, fontSize: 12, fontWeight: '700' }}>
              AI 语义搜{!aiConfig.enabled ? ' (未开启)' : ''}
            </Text>
          </Pressable>

          {useAI && query.trim().length > 0 && (
            <Pressable
              onPress={handleTriggerAISearch}
              disabled={searching}
              style={[styles.aiRunBtn, { backgroundColor: p.primary }]}>
              {searching ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>立即 AI 查找</Text>
              )}
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              setEditingItem(null);
              setItemModalOpen(true);
            }}
            style={[styles.quickAddChip, { backgroundColor: p.card, borderColor: p.border }]}>
            <Ionicons name="add-circle-outline" size={16} color={p.primary} />
            <Text style={{ color: p.primary, fontSize: 12, fontWeight: '700' }}>快速登记</Text>
          </Pressable>
        </View>

        {searchOutcome?.usedAI && searchOutcome.intent && (
          <View style={[styles.infoBanner, { backgroundColor: p.primarySoft, borderColor: p.primary }]}>
            <Text style={{ color: p.primary, fontSize: 12, fontWeight: '600' }}>
              AI 已解析扩展词：{searchOutcome.intent.keywords.join('、')}
              {searchOutcome.intent.roomHint ? ` · 房间：${searchOutcome.intent.roomHint}` : ''}
            </Text>
          </View>
        )}

        {searchOutcome?.aiError && (
          <View style={[styles.infoBanner, { backgroundColor: p.amberSoft, borderColor: p.amber }]}>
            <Text style={{ color: p.amber, fontSize: 12 }}>{searchOutcome.aiError}</Text>
          </View>
        )}

        <View style={styles.filterRow}>
          <Pressable
            onPress={() => setFilterMode('all')}
            style={[
              styles.filterPill,
              {
                backgroundColor: filterMode === 'all' ? p.text : p.card,
                borderColor: p.border,
              },
            ]}>
            <Text style={{ color: filterMode === 'all' ? p.bg : p.text, fontSize: 12, fontWeight: '700' }}>
              全部物品
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setFilterMode('expiring')}
            style={[
              styles.filterPill,
              {
                backgroundColor: filterMode === 'expiring' ? p.amber : p.card,
                borderColor: expiringCount > 0 ? p.amber : p.border,
              },
            ]}>
            <Text
              style={{
                color: filterMode === 'expiring' ? '#FFFFFF' : p.amber,
                fontSize: 12,
                fontWeight: '700',
              }}>
              临期/过期 ({expiringCount})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setFilterMode('taken_out')}
            style={[
              styles.filterPill,
              {
                backgroundColor: filterMode === 'taken_out' ? p.primary : p.card,
                borderColor: takenOutCount > 0 ? p.primary : p.border,
              },
            ]}>
            <Text
              style={{
                color: filterMode === 'taken_out' ? '#FFFFFF' : p.primary,
                fontSize: 12,
                fontWeight: '700',
              }}>
              已取出未放回 ({takenOutCount})
            </Text>
          </Pressable>
        </View>

        {query.trim() === '' && filterMode === 'all' && rooms.length > 0 && (
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: p.text }]}>房间速览</Text>
            <View style={styles.roomGrid}>
              {rooms.map((room) => (
                <Pressable
                  key={room.id}
                  onPress={() => openLocation(room.id)}
                  style={[styles.roomCard, { backgroundColor: p.card, borderColor: p.border }]}>
                  <Text style={[styles.roomName, { color: p.text }]} numberOfLines={1}>
                    {room.name}
                  </Text>
                  <Text style={[styles.roomCount, { color: p.textMuted }]}>
                    {countForSubtree(room.id)} 件物品
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionTitle, { color: p.text }]}>
            {query.trim()
              ? `找到 ${displayedResults.length} 条结果`
              : filterMode === 'expiring'
                ? '30 天内到期或已过期'
                : filterMode === 'taken_out'
                  ? '暂未放回的物品'
                  : '最近登记与常用物品'}
          </Text>
          {displayedResults.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: p.card, borderColor: p.border }]}>
              <Ionicons name="cube-outline" size={32} color={p.textMuted} />
              <Text style={{ color: p.textMuted, fontSize: 14 }}>
                没有匹配到物品，试试换个关键词或点击“快速登记”
              </Text>
            </View>
          ) : (
            displayedResults.map((res) => (
              <ItemCard
                key={res.item.id}
                item={res.item}
                locationPath={res.locationPath}
                onPressLocation={() => openLocation(res.item.locationId)}
                onAdjustQty={(delta) => adjustQty(res.item.id, delta)}
                onToggleTakenOut={() =>
                  changeStatus(
                    res.item.id,
                    res.item.status === 'taken_out' ? 'stored' : 'taken_out'
                  )
                }
                onEdit={() => {
                  setEditingItem(res.item);
                  setItemModalOpen(true);
                }}
              />
            ))
          )}
        </View>
      </ScrollView>

      <ScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onOpenLocation={openLocation}
      />

      <ItemFormModal
        visible={itemModalOpen}
        initialItem={editingItem}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandTitle: { fontSize: 22, fontWeight: '800' },
  brandSub: { fontSize: 12, marginTop: 2 },
  scanHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 11,
  },
  scanHeaderText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  searchBox: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 2 },
  toolbarRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  toolChip: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  aiRunBtn: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 7 },
  quickAddChip: {
    marginLeft: 'auto',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  infoBanner: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterPill: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  sectionBlock: { gap: 10, marginTop: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  roomGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  roomCard: {
    width: '48%',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  roomName: { fontSize: 15, fontWeight: '700' },
  roomCount: { fontSize: 12 },
  emptyBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
});
