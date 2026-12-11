import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAppPalette } from '@/constants/palette';
import { useApp } from '@/state/app-context';
import { ITEM_CATEGORIES, type ItemRecord, type ItemStatus } from '@/types/models';

interface ItemFormModalProps {
  visible: boolean;
  initialItem?: ItemRecord | null;
  defaultLocationId?: string;
  onClose: () => void;
}

function quickExpiryOffset(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function ItemFormModal({
  visible,
  initialItem,
  defaultLocationId,
  onClose,
}: ItemFormModalProps) {
  const p = useAppPalette();
  const { locations, getPathForLocation, saveItem, deleteItem } = useApp();

  const [locationId, setLocationId] = useState('');
  const [name, setName] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [category, setCategory] = useState<string>('日用百货');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('个');
  const [expiryDate, setExpiryDate] = useState('');
  const [status, setStatus] = useState<ItemStatus>('stored');
  const [note, setNote] = useState('');
  const [continuousMode, setContinuousMode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (initialItem) {
      setLocationId(initialItem.locationId);
      setName(initialItem.name);
      setAliasesText(initialItem.aliases.join('、'));
      setCategory(initialItem.category);
      setQuantity(String(initialItem.quantity));
      setUnit(initialItem.unit);
      setExpiryDate(initialItem.expiryDate ?? '');
      setStatus(initialItem.status);
      setNote(initialItem.note);
      setContinuousMode(false);
    } else {
      const fallbackLoc =
        defaultLocationId ??
        locations.find((l) => l.nodeType === 'container')?.id ??
        locations[0]?.id ??
        '';
      setLocationId(fallbackLoc);
      setName('');
      setAliasesText('');
      setCategory('日用百货');
      setQuantity('1');
      setUnit('个');
      setExpiryDate('');
      setStatus('stored');
      setNote('');
    }
  }, [visible, initialItem, defaultLocationId, locations]);

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('提示', '请填写物品名称');
      return;
    }
    if (!locationId) {
      Alert.alert('提示', '请先创建并选择一个存放位置');
      return;
    }
    if (expiryDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) {
      Alert.alert('日期格式提示', '保质期请按 YYYY-MM-DD 格式填写，如 2027-06-30');
      return;
    }

    setSaving(true);
    try {
      const aliases = aliasesText
        .split(/[,，、\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      await saveItem({
        id: initialItem?.id,
        locationId,
        name: name.trim(),
        aliases,
        category,
        quantity: Number(quantity) || 1,
        unit: unit.trim() || '个',
        expiryDate: expiryDate.trim() || null,
        status,
        note: note.trim(),
      });

      if (continuousMode && !initialItem) {
        setName('');
        setAliasesText('');
        setQuantity('1');
        setExpiryDate('');
        setNote('');
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!initialItem) return;
    Alert.alert('删除物品', `确定删除“${initialItem.name}”吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          await deleteItem(initialItem.id);
          onClose();
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: p.bg }]}>
        <View style={[styles.header, { borderBottomColor: p.border }]}>
          <Text style={[styles.title, { color: p.text }]}>
            {initialItem ? '编辑物品' : '快速登记物品'}
          </Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={p.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.label, { color: p.text }]}>物品名称 *</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="例如：65W 氮化镓充电头"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
          />

          <Text style={[styles.label, { color: p.text }]}>别名 / 同义词（便于搜到）</Text>
          <TextInput
            value={aliasesText}
            onChangeText={setAliasesText}
            placeholder="用逗号或顿号隔开，例如：PD充电器、苹果快充"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
          />

          <Text style={[styles.label, { color: p.text }]}>存放位置</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
            {locations.map((loc) => {
              const active = loc.id === locationId;
              return (
                <Pressable
                  key={loc.id}
                  onPress={() => setLocationId(loc.id)}
                  style={[
                    styles.locChip,
                    {
                      backgroundColor: active ? p.primary : p.card,
                      borderColor: active ? p.primary : p.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: active ? '#FFFFFF' : p.text,
                      fontSize: 12,
                      fontWeight: '600',
                    }}>
                    {getPathForLocation(loc.id)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={[styles.label, { color: p.text }]}>分类</Text>
          <View style={styles.wrapRow}>
            {ITEM_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => setCategory(cat)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? p.primarySoft : p.card,
                      borderColor: active ? p.primary : p.border,
                    },
                  ]}>
                  <Text style={{ color: active ? p.primary : p.text, fontSize: 12, fontWeight: '600' }}>
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.row2}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[styles.label, { color: p.text }]}>数量</Text>
              <TextInput
                value={quantity}
                onChangeText={setQuantity}
                keyboardType="numeric"
                style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
              />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[styles.label, { color: p.text }]}>单位</Text>
              <TextInput
                value={unit}
                onChangeText={setUnit}
                placeholder="个/盒/根/瓶"
                placeholderTextColor={p.textMuted}
                style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
              />
            </View>
          </View>

          <Text style={[styles.label, { color: p.text }]}>保质期 / 到期日（可选）</Text>
          <TextInput
            value={expiryDate}
            onChangeText={setExpiryDate}
            placeholder="YYYY-MM-DD（例如 2027-08-15）"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
          />
          <View style={styles.wrapRow}>
            {[
              { label: '+3个月', m: 3 },
              { label: '+6个月', m: 6 },
              { label: '+1年', m: 12 },
              { label: '+2年', m: 24 },
            ].map((opt) => (
              <Pressable
                key={opt.label}
                onPress={() => setExpiryDate(quickExpiryOffset(opt.m))}
                style={[styles.chip, { backgroundColor: p.cardAlt, borderColor: p.border }]}>
                <Text style={{ color: p.textMuted, fontSize: 12, fontWeight: '600' }}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
            {expiryDate ? (
              <Pressable
                onPress={() => setExpiryDate('')}
                style={[styles.chip, { backgroundColor: p.dangerSoft, borderColor: p.danger }]}>
                <Text style={{ color: p.danger, fontSize: 12, fontWeight: '600' }}>清除</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={[styles.label, { color: p.text }]}>当前状态</Text>
          <View style={styles.wrapRow}>
            {(
              [
                { id: 'stored', label: '在库存放' },
                { id: 'taken_out', label: '临时取出' },
                { id: 'consumed', label: '已用完' },
              ] as const
            ).map((s) => {
              const active = status === s.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => setStatus(s.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? p.primarySoft : p.card,
                      borderColor: active ? p.primary : p.border,
                    },
                  ]}>
                  <Text style={{ color: active ? p.primary : p.text, fontSize: 13, fontWeight: '600' }}>
                    {s.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: p.text }]}>备注（如借给谁 / 规格）</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="例如：借给爸爸修车用了 / 双Type-C口"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
          />

          {!initialItem && (
            <View style={[styles.switchRow, { backgroundColor: p.card, borderColor: p.border }]}>
              <Text style={{ color: p.text, fontSize: 14, fontWeight: '600' }}>
                连续录入模式（保存后留在本页继续添加）
              </Text>
              <Switch value={continuousMode} onValueChange={setContinuousMode} />
            </View>
          )}

          {initialItem && (
            <Pressable
              onPress={handleDelete}
              style={[styles.deleteBtn, { backgroundColor: p.dangerSoft }]}>
              <Ionicons name="trash-outline" size={18} color={p.danger} />
              <Text style={{ color: p.danger, fontWeight: '700' }}>删除这件物品</Text>
            </Pressable>
          )}
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: p.card, borderTopColor: p.border }]}>
          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={[styles.saveBtn, { backgroundColor: p.primary }]}>
            <Text style={styles.saveBtnText}>
              {saving ? '保存中...' : continuousMode && !initialItem ? '保存并继续录入' : '保存'}
            </Text>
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
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  chipsScroll: { flexGrow: 0 },
  locChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
  },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 7 },
  row2: { flexDirection: 'row', gap: 12 },
  switchRow: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 10,
  },
  footer: { padding: 16, paddingBottom: 28, borderTopWidth: 1 },
  saveBtn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
