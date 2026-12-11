import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AiScanModal } from '@/components/AiScanModal';
import { ItemCard } from '@/components/ItemCard';
import { ItemFormModal } from '@/components/ItemFormModal';
import { LocationFormModal } from '@/components/LocationFormModal';
import { QrCodePreview } from '@/components/QrCodePreview';
import { useAppPalette } from '@/constants/palette';
import { buildStickerSheetHtml } from '@/qr/sticker-pdf';
import { useApp } from '@/state/app-context';
import { readPhotoUriForHash } from '@/storage/media';
import type { ItemRecord } from '@/types/models';

export default function LocationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const p = useAppPalette();
  const {
    locations,
    items,
    locationMap,
    getPathForLocation,
    adjustQty,
    changeStatus,
    deleteLocation,
  } = useApp();

  const location = id ? locationMap.get(id) : undefined;
  const pathString = id ? getPathForLocation(id) : '';

  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItemRecord | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const uri = await readPhotoUriForHash(location?.coverPhotoHash ?? null);
      if (active) setCoverUri(uri);
    })();
    return () => {
      active = false;
    };
  }, [location?.coverPhotoHash]);

  const childLocations = useMemo(
    () => locations.filter((l) => l.parentId === id),
    [locations, id]
  );

  const directItems = useMemo(
    () => items.filter((i) => i.locationId === id),
    [items, id]
  );

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.textMuted, fontSize: 15 }}>未找到该位置或容器</Text>
      </View>
    );
  }

  const handlePrintSingleSticker = async () => {
    try {
      const summaryText =
        directItems
          .filter((i) => i.status !== 'consumed')
          .slice(0, 3)
          .map((i) => `${i.name}×${i.quantity}`)
          .join('、') || '扫码查看箱内物品';
      const html = await buildStickerSheetHtml(
        [
          {
            id: location.id,
            code: location.code || 'BOX',
            name: location.name,
            pathString,
            qrPayload: location.qrPayload,
            summaryText,
          },
        ],
        'thermal_40x30'
      );
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
        });
      } else {
        await Print.printAsync({ html });
      }
    } catch (err) {
      Alert.alert('导出失败', err instanceof Error ? err.message : '生成贴纸失败');
    }
  };

  const handleDeleteLocation = () => {
    Alert.alert(
      '删除位置',
      `确定删除“${location.name}”及其所有子容器和内部物品吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            await deleteLocation(location.id);
            router.back();
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: p.bg }]}>
      <Stack.Screen options={{ title: location.name }} />

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.heroCard, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.titleRow}>
                {location.code ? (
                  <View style={[styles.codeBadge, { backgroundColor: p.primary }]}>
                    <Text style={styles.codeBadgeText}>{location.code}</Text>
                  </View>
                ) : null}
                <Text style={[styles.locName, { color: p.text }]}>{location.name}</Text>
              </View>
              <Text style={[styles.pathText, { color: p.textMuted }]}>{pathString}</Text>
            </View>
            <Pressable onPress={() => setQrModalOpen(true)}>
              <QrCodePreview value={location.qrPayload} size={64} />
            </Pressable>
          </View>

          {coverUri && (
            <Image source={{ uri: coverUri }} style={styles.coverImg} resizeMode="cover" />
          )}

          <View style={styles.actionGrid}>
            <Pressable
              onPress={() => {
                setEditingItem(null);
                setItemModalOpen(true);
              }}
              style={[styles.actionBtn, { backgroundColor: p.primary }]}>
              <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
              <Text style={styles.actionBtnWhiteText}>添加物品</Text>
            </Pressable>
            <Pressable
              onPress={() => setAiModalOpen(true)}
              style={[styles.actionBtn, { backgroundColor: p.primarySoft }]}>
              <Ionicons name="camera-outline" size={16} color={p.primary} />
              <Text style={[styles.actionBtnText, { color: p.primary }]}>拍照 AI 识物</Text>
            </Pressable>
            <Pressable
              onPress={() => setLocModalOpen(true)}
              style={[styles.actionBtn, { backgroundColor: p.cardAlt }]}>
              <Ionicons name="create-outline" size={16} color={p.text} />
              <Text style={[styles.actionBtnText, { color: p.text }]}>编辑/移动</Text>
            </Pressable>
            <Pressable
              onPress={handleDeleteLocation}
              style={[styles.actionBtn, { backgroundColor: p.dangerSoft }]}>
              <Ionicons name="trash-outline" size={16} color={p.danger} />
              <Text style={[styles.actionBtnText, { color: p.danger }]}>删除</Text>
            </Pressable>
          </View>
        </View>

        {childLocations.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: p.text }]}>
              下级空间 / 容器 ({childLocations.length})
            </Text>
            {childLocations.map((child) => (
              <Pressable
                key={child.id}
                onPress={() => router.push({ pathname: '/location/[id]', params: { id: child.id } })}
                style={[styles.childCard, { backgroundColor: p.card, borderColor: p.border }]}>
                <Ionicons name="cube-outline" size={18} color={p.primary} />
                <Text style={[styles.childName, { color: p.text }]}>
                  {child.code ? `[${child.code}] ` : ''}
                  {child.name}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={p.textMuted} />
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: p.text }]}>
            当前存放物品 ({directItems.length})
          </Text>
          {directItems.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: p.card, borderColor: p.border }]}>
              <Text style={{ color: p.textMuted, fontSize: 14 }}>
                这里暂时还没有登记物品，试试“添加物品”或“拍照 AI 识物”
              </Text>
            </View>
          ) : (
            directItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                locationPath={pathString}
                onAdjustQty={(delta) => adjustQty(item.id, delta)}
                onToggleTakenOut={() =>
                  changeStatus(
                    item.id,
                    item.status === 'taken_out' ? 'stored' : 'taken_out'
                  )
                }
                onEdit={() => {
                  setEditingItem(item);
                  setItemModalOpen(true);
                }}
              />
            ))
          )}
        </View>
      </ScrollView>

      {/* 二维码贴纸放大弹窗 */}
      <Modal visible={qrModalOpen} transparent animationType="fade" onRequestClose={() => setQrModalOpen(false)}>
        <View style={styles.qrOverlay}>
          <View style={[styles.qrDialog, { backgroundColor: p.card }]}>
            <Text style={[styles.qrTitle, { color: p.text }]}>
              {location.code ? `[${location.code}] ` : ''}
              {location.name}
            </Text>
            <Text style={[styles.qrPath, { color: p.textMuted }]}>{pathString}</Text>
            <QrCodePreview value={location.qrPayload} size={200} />
            <Text style={{ color: p.textMuted, fontSize: 11 }}>{location.qrPayload}</Text>
            <View style={styles.qrActions}>
              <Pressable
                onPress={() => setQrModalOpen(false)}
                style={[styles.qrBtn, { backgroundColor: p.cardAlt }]}>
                <Text style={{ color: p.text, fontWeight: '700' }}>关闭</Text>
              </Pressable>
              <Pressable
                onPress={handlePrintSingleSticker}
                style={[styles.qrBtn, { backgroundColor: p.primary, flex: 1 }]}>
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>导出贴纸 PDF</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <AiScanModal
        visible={aiModalOpen}
        locationId={location.id}
        locationPath={pathString}
        onClose={() => setAiModalOpen(false)}
        onOpenSettings={() => router.push('/(tabs)/settings')}
      />

      <ItemFormModal
        visible={itemModalOpen}
        initialItem={editingItem}
        defaultLocationId={location.id}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
        }}
      />

      <LocationFormModal
        visible={locModalOpen}
        initialLocation={location}
        onClose={() => setLocModalOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  heroCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  codeBadge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  codeBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  locName: { fontSize: 20, fontWeight: '800' },
  pathText: { fontSize: 12 },
  coverImg: { width: '100%', height: 180, borderRadius: 12 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
  },
  actionBtnWhiteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  actionBtnText: { fontSize: 13, fontWeight: '700' },
  section: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  childCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  childName: { flex: 1, fontSize: 14, fontWeight: '700' },
  emptyBox: { borderWidth: 1, borderRadius: 14, padding: 24, alignItems: 'center' },
  qrOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  qrDialog: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  qrTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  qrPath: { fontSize: 12, textAlign: 'center' },
  qrActions: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 8 },
  qrBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: 'center' },
});
