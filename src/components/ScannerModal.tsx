import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAppPalette } from '@/constants/palette';
import { parseContainerQrPayload } from '@/qr/protocol';
import { useApp } from '@/state/app-context';

interface ScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenLocation: (locationId: string) => void;
}

export function ScannerModal({ visible, onClose, onOpenLocation }: ScannerModalProps) {
  const p = useAppPalette();
  const { locations, getPathForLocation, createOrUpdateLocation } = useApp();
  const [permission, requestPermission] = useCameraPermissions();
  const [scannedRaw, setScannedRaw] = useState<string | null>(null);
  const [unboundContainerId, setUnboundContainerId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setScannedRaw(null);
      setUnboundContainerId(null);
      setNewName('');
      const firstRoomOrFurn =
        locations.find((l) => l.nodeType === 'furniture') ??
        locations.find((l) => l.nodeType === 'room') ??
        locations[0] ??
        null;
      setSelectedParentId(firstRoomOrFurn?.id ?? null);
    }
  }, [visible, locations]);

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (scannedRaw) return;
    const raw = result.data ?? '';
    setScannedRaw(raw);

    const parsed = parseContainerQrPayload(raw);
    if (parsed.kind === 'container') {
      const matched = locations.find(
        (l) => l.id === parsed.containerId || l.qrPayload === raw
      );
      if (matched) {
        onClose();
        onOpenLocation(matched.id);
        return;
      }
      setUnboundContainerId(parsed.containerId);
      return;
    }

    const matchedByRaw = locations.find((l) => l.qrPayload === raw || l.code === raw.trim());
    if (matchedByRaw) {
      onClose();
      onOpenLocation(matchedByRaw.id);
      return;
    }

    setUnboundContainerId(raw.slice(0, 48));
  };

  const handleCreateAndBind = async () => {
    if (!unboundContainerId || !newName.trim() || busy) return;
    setBusy(true);
    try {
      const created = await createOrUpdateLocation({
        id: unboundContainerId,
        parentId: selectedParentId,
        name: newName.trim(),
        nodeType: 'container',
      });
      onClose();
      onOpenLocation(created.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: '#000000' }]}>
        <View style={styles.topBar}>
          <Text style={styles.topTitle}>扫箱码直达容器</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>

        {!permission ? (
          <View style={styles.centerBox}>
            <Text style={styles.hintText}>正在检查相机权限...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.centerBox}>
            <Ionicons name="camera-outline" size={48} color="#FFFFFF" />
            <Text style={styles.hintText}>需要相机权限才能扫描收纳箱二维码贴纸</Text>
            <Pressable
              onPress={requestPermission}
              style={[styles.primaryBtn, { backgroundColor: p.primary }]}>
              <Text style={styles.primaryBtnText}>授予相机权限</Text>
            </Pressable>
          </View>
        ) : unboundContainerId ? (
          <View style={[styles.bindSheet, { backgroundColor: p.bg }]}>
            <Text style={[styles.bindTitle, { color: p.text }]}>发现未绑定的贴纸码</Text>
            <Text style={[styles.bindSub, { color: p.textMuted }]} numberOfLines={2}>
              码值：{scannedRaw}
            </Text>
            <Text style={[styles.label, { color: p.text }]}>新建容器并绑定该贴纸</Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="例如：换季毛衣收纳箱 3 号"
              placeholderTextColor={p.textMuted}
              style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }]}
            />
            <Text style={[styles.label, { color: p.text }]}>放到哪个空间下</Text>
            <ScrollView style={styles.parentList}>
              {locations
                .filter((l) => l.nodeType !== 'container')
                .map((loc) => {
                  const active = selectedParentId === loc.id;
                  return (
                    <Pressable
                      key={loc.id}
                      onPress={() => setSelectedParentId(loc.id)}
                      style={[
                        styles.parentOption,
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
            <View style={styles.bindActions}>
              <Pressable
                onPress={() => {
                  setScannedRaw(null);
                  setUnboundContainerId(null);
                }}
                style={[styles.secondaryBtn, { backgroundColor: p.cardAlt }]}>
                <Text style={{ color: p.text, fontWeight: '600' }}>重新扫码</Text>
              </Pressable>
              <Pressable
                onPress={handleCreateAndBind}
                disabled={!newName.trim() || busy}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: newName.trim() ? p.primary : p.border, flex: 1 },
                ]}>
                <Text style={styles.primaryBtnText}>{busy ? '绑定中...' : '创建并进入'}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcodeScanned}
            />
            <View style={styles.overlay}>
              <View style={styles.frame} />
              <Text style={styles.scanTip}>将收纳箱上的二维码放入框内，离线也能秒开</Text>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    paddingTop: 56,
    paddingBottom: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  topTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  closeBtn: { padding: 4 },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 16,
  },
  hintText: { color: '#FFFFFF', fontSize: 15, textAlign: 'center', lineHeight: 22 },
  cameraWrap: { flex: 1 },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  frame: {
    width: 230,
    height: 230,
    borderWidth: 2.5,
    borderColor: '#3AA695',
    borderRadius: 20,
    backgroundColor: 'transparent',
  },
  scanTip: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  primaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bindSheet: { flex: 1, padding: 20, gap: 12 },
  bindTitle: { fontSize: 20, fontWeight: '700' },
  bindSub: { fontSize: 12 },
  label: { fontSize: 14, fontWeight: '600', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  parentList: { maxHeight: 240 },
  parentOption: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  bindActions: { flexDirection: 'row', gap: 10, marginTop: 'auto', paddingBottom: 20 },
});
