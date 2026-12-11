import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAppPalette } from '@/constants/palette';
import { canMoveLocation } from '@/db/tree';
import { suggestNextContainerCode } from '@/qr/protocol';
import { useApp } from '@/state/app-context';
import type { LocationNode, LocationNodeType } from '@/types/models';

interface LocationFormModalProps {
  visible: boolean;
  initialLocation?: LocationNode | null;
  defaultParentId?: string | null;
  defaultNodeType?: LocationNodeType;
  onClose: () => void;
}

const NODE_TYPE_OPTIONS: Array<{ type: LocationNodeType; label: string }> = [
  { type: 'home', label: '房屋/住宅' },
  { type: 'room', label: '房间/区域' },
  { type: 'furniture', label: '柜子/架子' },
  { type: 'container', label: '收纳箱/抽屉' },
];

export function LocationFormModal({
  visible,
  initialLocation,
  defaultParentId = null,
  defaultNodeType = 'container',
  onClose,
}: LocationFormModalProps) {
  const p = useAppPalette();
  const { locations, getPathForLocation, createOrUpdateLocation } = useApp();

  const [name, setName] = useState('');
  const [nodeType, setNodeType] = useState<LocationNodeType>(defaultNodeType);
  const [parentId, setParentId] = useState<string | null>(defaultParentId);
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (initialLocation) {
      setName(initialLocation.name);
      setNodeType(initialLocation.nodeType);
      setParentId(initialLocation.parentId);
      setCode(initialLocation.code);
    } else {
      setName('');
      setNodeType(defaultNodeType);
      setParentId(defaultParentId);
      setCode(suggestNextContainerCode(locations.map((l) => l.code)));
    }
  }, [visible, initialLocation, defaultParentId, defaultNodeType, locations]);

  const validParents = useMemo(() => {
    if (!initialLocation) return locations;
    return locations.filter((l) => canMoveLocation(initialLocation.id, l.id, locations));
  }, [initialLocation, locations]);

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('提示', '请填写空间或容器名称');
      return;
    }
    setSaving(true);
    try {
      await createOrUpdateLocation({
        id: initialLocation?.id,
        parentId,
        name: name.trim(),
        nodeType,
        code: code.trim(),
      });
      onClose();
    } catch (err) {
      Alert.alert('保存失败', err instanceof Error ? err.message : '请检查输入');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: p.bg }]}>
        <View style={[styles.header, { borderBottomColor: p.border }]}>
          <Text style={[styles.title, { color: p.text }]}>
            {initialLocation ? '编辑空间 / 容器' : '新建空间 / 容器'}
          </Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={p.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.label, { color: p.text }]}>类型</Text>
          <View style={styles.wrapRow}>
            {NODE_TYPE_OPTIONS.map((opt) => {
              const active = nodeType === opt.type;
              return (
                <Pressable
                  key={opt.type}
                  onPress={() => setNodeType(opt.type)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? p.primarySoft : p.card,
                      borderColor: active ? p.primary : p.border,
                    },
                  ]}>
                  <Text style={{ color: active ? p.primary : p.text, fontWeight: '600', fontSize: 13 }}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: p.text }]}>名称 *</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="例如：次卧衣柜 / 透明收纳箱 2 号"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
          />

          <Text style={[styles.label, { color: p.text }]}>贴纸短编号（印在二维码旁）</Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="例如：A03"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
          />

          <Text style={[styles.label, { color: p.text }]}>上级空间</Text>
          <Pressable
            onPress={() => setParentId(null)}
            style={[
              styles.parentRow,
              {
                backgroundColor: parentId === null ? p.primarySoft : p.card,
                borderColor: parentId === null ? p.primary : p.border,
              },
            ]}>
            <Text style={{ color: parentId === null ? p.primary : p.text, fontWeight: '600' }}>
              （作为顶级根节点）
            </Text>
          </Pressable>

          {validParents.map((loc) => {
            const active = parentId === loc.id;
            return (
              <Pressable
                key={loc.id}
                onPress={() => setParentId(loc.id)}
                style={[
                  styles.parentRow,
                  {
                    backgroundColor: active ? p.primarySoft : p.card,
                    borderColor: active ? p.primary : p.border,
                  },
                ]}>
                <Text style={{ color: active ? p.primary : p.text, fontWeight: '600' }}>
                  {getPathForLocation(loc.id)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: p.card, borderTopColor: p.border }]}>
          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={[styles.saveBtn, { backgroundColor: p.primary }]}>
            <Text style={styles.saveBtnText}>{saving ? '保存中...' : '保存'}</Text>
          </Pressable>
        </View>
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
    justifyContent: 'space-between',
  },
  title: { fontSize: 18, fontWeight: '700' },
  closeBtn: { padding: 4 },
  body: { padding: 16, gap: 10, paddingBottom: 40 },
  label: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  parentRow: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  footer: { padding: 16, paddingBottom: 28, borderTopWidth: 1 },
  saveBtn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
