import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { recognizeItemsFromImage } from '@/ai/client';
import { useAppPalette } from '@/constants/palette';
import { useApp } from '@/state/app-context';
import { compressAndStorePhoto } from '@/storage/media';
import type { RecognizedItemDraft } from '@/types/models';

interface AiScanModalProps {
  visible: boolean;
  locationId: string;
  locationPath: string;
  onClose: () => void;
  onOpenSettings: () => void;
}

export function AiScanModal({
  visible,
  locationId,
  locationPath,
  onClose,
  onOpenSettings,
}: AiScanModalProps) {
  const p = useAppPalette();
  const { aiConfig, saveRecognizedBatch, createOrUpdateLocation, locationMap } = useApp();
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoHash, setPhotoHash] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<RecognizedItemDraft[]>([]);
  const [setCover, setSetCover] = useState(true);

  const resetState = () => {
    setPhotoUri(null);
    setPhotoHash(null);
    setLoading(false);
    setErrorMsg(null);
    setDrafts([]);
    setSetCover(true);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const processAssetUri = async (rawUri: string) => {
    setLoading(true);
    setErrorMsg(null);
    setDrafts([]);
    try {
      const stored = await compressAndStorePhoto(rawUri);
      setPhotoUri(stored.localUri);
      setPhotoHash(stored.sha256);

      if (!aiConfig.enabled || !aiConfig.baseUrl.trim()) {
        setErrorMsg('未启用大模型 API：已压缩保存照片，可点击下方按钮设为容器封面图，或前往设置开启 AI 识物。');
        return;
      }

      const recognized = await recognizeItemsFromImage(aiConfig, stored.base64, locationPath);
      if (recognized.length === 0) {
        setErrorMsg('未能从这张照片识别出清晰物品，请尝试拉近光线拍摄或手动录入。');
      } else {
        setDrafts(recognized);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '图片处理或识别失败');
    } finally {
      setLoading(false);
    }
  };

  const pickPhoto = async (source: 'camera' | 'library') => {
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('需要权限', '请授予相机权限后拍照识物');
          return;
        }
        const res = await ImagePicker.launchCameraAsync({ quality: 0.9 });
        if (!res.canceled && res.assets?.[0]?.uri) {
          await processAssetUri(res.assets[0].uri);
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('需要权限', '请授予相册权限后选择照片');
          return;
        }
        const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
        if (!res.canceled && res.assets?.[0]?.uri) {
          await processAssetUri(res.assets[0].uri);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '打开相机或相册失败');
    }
  };

  const handleConfirmBatch = async () => {
    const count = await saveRecognizedBatch(locationId, drafts, photoHash, setCover);
    Alert.alert('入库完成', `已将 ${count} 项识别物品添加到当前位置`);
    handleClose();
  };

  const handleSaveCoverOnly = async () => {
    const loc = locationMap.get(locationId);
    if (!loc || !photoHash) return;
    await createOrUpdateLocation({
      id: loc.id,
      parentId: loc.parentId,
      name: loc.name,
      nodeType: loc.nodeType,
      code: loc.code,
      coverPhotoHash: photoHash,
    });
    Alert.alert('已更新', '容器封面实景图已保存');
    handleClose();
  };

  const toggleDraft = (tempId: string) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, selected: !d.selected } : d))
    );
  };

  const updateDraftName = (tempId: string, name: string) => {
    setDrafts((prev) => prev.map((d) => (d.tempId === tempId ? { ...d, name } : d)));
  };

  const updateDraftQty = (tempId: string, delta: number) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.tempId === tempId ? { ...d, quantity: Math.max(1, d.quantity + delta) } : d
      )
    );
  };

  const selectedCount = drafts.filter((d) => d.selected && d.name.trim()).length;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <View style={[styles.container, { backgroundColor: p.bg }]}>
        <View style={[styles.header, { borderBottomColor: p.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: p.text }]}>拍照 AI 识物入库</Text>
            <Text style={[styles.sub, { color: p.textMuted }]} numberOfLines={1}>
              目标位置：{locationPath}
            </Text>
          </View>
          <Pressable onPress={handleClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={p.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.pickerRow}>
            <Pressable
              onPress={() => pickPhoto('camera')}
              style={[styles.pickBtn, { backgroundColor: p.primary }]}>
              <Ionicons name="camera-outline" size={20} color="#FFFFFF" />
              <Text style={styles.pickBtnText}>拍照识物</Text>
            </Pressable>
            <Pressable
              onPress={() => pickPhoto('library')}
              style={[styles.pickBtn, { backgroundColor: p.card, borderColor: p.border, borderWidth: 1 }]}>
              <Ionicons name="images-outline" size={20} color={p.text} />
              <Text style={[styles.pickBtnText, { color: p.text }]}>从相册选图</Text>
            </Pressable>
          </View>

          {photoUri && (
            <Image source={{ uri: photoUri }} style={styles.previewImg} resizeMode="cover" />
          )}

          {loading && (
            <View style={[styles.statusCard, { backgroundColor: p.card, borderColor: p.border }]}>
              <ActivityIndicator color={p.primary} />
              <Text style={{ color: p.text, fontWeight: '600' }}>
                正在端侧压缩图片并请求视觉模型识别...
              </Text>
            </View>
          )}

          {errorMsg && (
            <View style={[styles.statusCard, { backgroundColor: p.amberSoft, borderColor: p.amber }]}>
              <Text style={{ color: p.amber, fontSize: 13, lineHeight: 19 }}>{errorMsg}</Text>
              {!aiConfig.enabled && (
                <Pressable
                  onPress={() => {
                    handleClose();
                    onOpenSettings();
                  }}
                  style={[styles.smallBtn, { backgroundColor: p.amber }]}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>
                    前往配置大模型 API
                  </Text>
                </Pressable>
              )}
              {photoHash && drafts.length === 0 && (
                <Pressable
                  onPress={handleSaveCoverOnly}
                  style={[styles.smallBtn, { backgroundColor: p.primary }]}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>
                    仅将该照片设为容器封面图
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {drafts.length > 0 && (
            <View style={{ gap: 10 }}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: p.text }]}>
                  识别结果（共 {drafts.length} 项，已选 {selectedCount} 项）
                </Text>
              </View>

              <View style={[styles.coverRow, { backgroundColor: p.card, borderColor: p.border }]}>
                <Text style={{ color: p.text, fontSize: 14, fontWeight: '600' }}>
                  同时将这张照片设为容器封面图
                </Text>
                <Switch value={setCover} onValueChange={setSetCover} />
              </View>

              {drafts.map((d) => (
                <View
                  key={d.tempId}
                  style={[
                    styles.draftCard,
                    {
                      backgroundColor: p.card,
                      borderColor: d.selected ? p.primary : p.border,
                      opacity: d.selected ? 1 : 0.6,
                    },
                  ]}>
                  <View style={styles.draftTop}>
                    <Pressable onPress={() => toggleDraft(d.tempId)} style={styles.checkBtn}>
                      <Ionicons
                        name={d.selected ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={d.selected ? p.primary : p.textMuted}
                      />
                    </Pressable>
                    <TextInput
                      value={d.name}
                      onChangeText={(txt) => updateDraftName(d.tempId, txt)}
                      style={[styles.draftNameInput, { color: p.text, borderColor: p.border }]}
                    />
                    <View style={styles.qtyBox}>
                      <Pressable
                        onPress={() => updateDraftQty(d.tempId, -1)}
                        style={[styles.qtyBtn, { backgroundColor: p.cardAlt }]}>
                        <Ionicons name="remove" size={14} color={p.text} />
                      </Pressable>
                      <Text style={{ color: p.text, fontWeight: '700', minWidth: 32, textAlign: 'center' }}>
                        {d.quantity}{d.unit}
                      </Text>
                      <Pressable
                        onPress={() => updateDraftQty(d.tempId, 1)}
                        style={[styles.qtyBtn, { backgroundColor: p.cardAlt }]}>
                        <Ionicons name="add" size={14} color={p.text} />
                      </Pressable>
                    </View>
                  </View>
                  <Text style={{ color: p.textMuted, fontSize: 12 }}>
                    分类：{d.category}
                    {d.aliases.length > 0 ? ` · 别名：${d.aliases.join('、')}` : ''}
                    {d.hasExpiry ? ' · 建议后续补充保质期' : ''}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </ScrollView>

        {drafts.length > 0 && (
          <View style={[styles.footer, { backgroundColor: p.card, borderTopColor: p.border }]}>
            <Pressable
              onPress={handleConfirmBatch}
              disabled={selectedCount === 0}
              style={[
                styles.confirmBtn,
                { backgroundColor: selectedCount > 0 ? p.primary : p.border },
              ]}>
              <Text style={styles.confirmBtnText}>确认入库 ({selectedCount})</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 54,
    paddingBottom: 14,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  closeBtn: { padding: 4 },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  pickerRow: { flexDirection: 'row', gap: 10 },
  pickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  pickBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  previewImg: { width: '100%', height: 210, borderRadius: 14 },
  statusCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
    alignItems: 'flex-start',
  },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  coverRow: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  draftCard: { borderWidth: 1.5, borderRadius: 12, padding: 12, gap: 6 },
  draftTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkBtn: { padding: 2 },
  draftNameInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    fontWeight: '600',
  },
  qtyBox: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  qtyBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { padding: 16, paddingBottom: 28, borderTopWidth: 1 },
  confirmBtn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  confirmBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
