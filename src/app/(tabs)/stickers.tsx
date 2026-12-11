import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { QrCodePreview } from '@/components/QrCodePreview';
import { ScannerModal } from '@/components/ScannerModal';
import { useAppPalette } from '@/constants/palette';
import { buildContainerQrPayload, suggestNextContainerCode } from '@/qr/protocol';
import {
  buildStickerSheetHtml,
  type StickerLayoutPreset,
  type StickerPrintEntry,
} from '@/qr/sticker-pdf';
import { useApp } from '@/state/app-context';
import { createUuid } from '@/utils/id';

const LAYOUT_OPTIONS: Array<{ id: StickerLayoutPreset; label: string; desc: string }> = [
  { id: 'thermal_40x30', label: '热敏 40×30mm', desc: '小号热敏贴纸，一页一码' },
  { id: 'thermal_50x30', label: '热敏 50×30mm', desc: '标准热敏贴纸，字号更大' },
  { id: 'a4_grid_24', label: 'A4 网格 24 枚', desc: '普通打印机裁剪粘贴' },
];

export default function StickersScreen() {
  const p = useAppPalette();
  const router = useRouter();
  const { locations, items, getPathForLocation } = useApp();

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [preset, setPreset] = useState<StickerLayoutPreset>('thermal_40x30');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const printableNodes = useMemo(
    () =>
      locations.filter(
        (l) => l.nodeType === 'container' || l.nodeType === 'furniture'
      ),
    [locations]
  );

  const itemSummaryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of printableNodes) {
      const inside = items
        .filter((i) => i.locationId === loc.id && i.status !== 'consumed')
        .slice(0, 3)
        .map((i) => `${i.name}×${i.quantity}`);
      map.set(loc.id, inside.join('、') || '空容器 / 扫码录入');
    }
    return map;
  }, [printableNodes, items]);

  const selectedEntries: StickerPrintEntry[] = useMemo(() => {
    return printableNodes
      .filter((loc) => selectedIds[loc.id])
      .map((loc) => ({
        id: loc.id,
        code: loc.code || 'BOX',
        name: loc.name,
        pathString: getPathForLocation(loc.id),
        qrPayload: loc.qrPayload,
        summaryText: itemSummaryMap.get(loc.id) ?? '',
      }));
  }, [printableNodes, selectedIds, getPathForLocation, itemSummaryMap]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectAll = () => {
    const next: Record<string, boolean> = {};
    for (const loc of printableNodes) next[loc.id] = true;
    setSelectedIds(next);
  };

  const exportEntriesToPdf = async (entries: StickerPrintEntry[]) => {
    setExporting(true);
    try {
      const html = await buildStickerSheetHtml(entries, preset);
      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: '打印或分享贴纸 PDF',
        });
      } else {
        await Print.printAsync({ html });
      }
    } catch (err) {
      Alert.alert('导出失败', err instanceof Error ? err.message : '生成贴纸 PDF 失败');
    } finally {
      setExporting(false);
    }
  };

  const handleExportBlankStickers = async () => {
    const existingCodes = locations.map((l) => l.code);
    const entries: StickerPrintEntry[] = [];
    for (let i = 0; i < 6; i++) {
      const id = createUuid();
      const code = suggestNextContainerCode([...existingCodes, ...entries.map((e) => e.code)]);
      entries.push({
        id,
        code,
        name: '空白预印贴纸',
        pathString: '贴上箱子后扫码绑定容器',
        qrPayload: buildContainerQrPayload(id),
        summaryText: '支持离线扫码建箱',
      });
    }
    await exportEntriesToPdf(entries);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: p.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => setScannerOpen(true)}
          style={[styles.scanHero, { backgroundColor: p.primary }]}>
          <Ionicons name="scan-outline" size={28} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>扫箱码直达容器</Text>
            <Text style={styles.heroSub}>
              贴纸一扫即开；扫到空白预印码时可直接绑定新收纳箱
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#FFFFFF" />
        </Pressable>

        <View style={[styles.sectionCard, { backgroundColor: p.card, borderColor: p.border }]}>
          <Text style={[styles.sectionTitle, { color: p.text }]}>1. 选择贴纸纸张规格</Text>
          <View style={styles.layoutList}>
            {LAYOUT_OPTIONS.map((opt) => {
              const active = preset === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setPreset(opt.id)}
                  style={[
                    styles.layoutOption,
                    {
                      backgroundColor: active ? p.primarySoft : p.bg,
                      borderColor: active ? p.primary : p.border,
                    },
                  ]}>
                  <Text style={{ color: active ? p.primary : p.text, fontWeight: '700', fontSize: 13 }}>
                    {opt.label}
                  </Text>
                  <Text style={{ color: p.textMuted, fontSize: 11, marginTop: 2 }}>{opt.desc}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={[styles.sectionCard, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.selectHeader}>
            <Text style={[styles.sectionTitle, { color: p.text }]}>
              2. 勾选要打印的容器 ({selectedEntries.length}/{printableNodes.length})
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={selectAll}>
                <Text style={{ color: p.primary, fontSize: 13, fontWeight: '700' }}>全选</Text>
              </Pressable>
              <Pressable onPress={() => setSelectedIds({})}>
                <Text style={{ color: p.textMuted, fontSize: 13, fontWeight: '600' }}>清空</Text>
              </Pressable>
            </View>
          </View>

          {printableNodes.map((loc) => {
            const checked = Boolean(selectedIds[loc.id]);
            return (
              <Pressable
                key={loc.id}
                onPress={() => toggleSelect(loc.id)}
                style={[
                  styles.stickerRow,
                  {
                    backgroundColor: checked ? p.primarySoft : p.bg,
                    borderColor: checked ? p.primary : p.border,
                  },
                ]}>
                <Ionicons
                  name={checked ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={checked ? p.primary : p.textMuted}
                />
                <QrCodePreview value={loc.qrPayload} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: p.text, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
                    [{loc.code || 'BOX'}] {loc.name}
                  </Text>
                  <Text style={{ color: p.textMuted, fontSize: 11 }} numberOfLines={1}>
                    {getPathForLocation(loc.id)}
                  </Text>
                  <Text style={{ color: p.textMuted, fontSize: 11 }} numberOfLines={1}>
                    {itemSummaryMap.get(loc.id)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={handleExportBlankStickers}
          disabled={exporting}
          style={[styles.blankBtn, { backgroundColor: p.card, borderColor: p.border }]}>
          <Ionicons name="copy-outline" size={18} color={p.primary} />
          <Text style={{ color: p.primary, fontWeight: '700', fontSize: 14 }}>
            生成 6 枚“空白预印贴纸” PDF（先贴码后建箱）
          </Text>
        </Pressable>
      </ScrollView>

      {selectedEntries.length > 0 && (
        <View style={[styles.footer, { backgroundColor: p.card, borderTopColor: p.border }]}>
          <Pressable
            onPress={() => exportEntriesToPdf(selectedEntries)}
            disabled={exporting}
            style={[styles.exportBtn, { backgroundColor: p.primary }]}>
            {exporting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="print-outline" size={18} color="#FFFFFF" />
                <Text style={styles.exportText}>
                  导出打印 PDF ({selectedEntries.length} 枚)
                </Text>
              </>
            )}
          </Pressable>
        </View>
      )}

      <ScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onOpenLocation={(id) => router.push({ pathname: '/location/[id]', params: { id } })}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 100 },
  scanHero: {
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  heroSub: { color: 'rgba(255,255,255,0.88)', fontSize: 12, marginTop: 2 },
  sectionCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  layoutList: { gap: 8 },
  layoutOption: { borderWidth: 1, borderRadius: 10, padding: 10 },
  selectHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stickerRow: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  blankBtn: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  footer: { padding: 14, borderTopWidth: 1 },
  exportBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  exportText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
