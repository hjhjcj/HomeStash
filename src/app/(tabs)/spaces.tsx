import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LocationFormModal } from '@/components/LocationFormModal';
import { useAppPalette } from '@/constants/palette';
import { useApp } from '@/state/app-context';
import type { LocationNode, LocationNodeType, LocationTreeNode } from '@/types/models';

const NODE_ICON: Record<LocationNodeType, keyof typeof Ionicons.glyphMap> = {
  home: 'home-outline',
  room: 'bed-outline',
  furniture: 'file-tray-stacked-outline',
  container: 'cube-outline',
};

const NODE_LABEL: Record<LocationNodeType, string> = {
  home: '房屋',
  room: '房间',
  furniture: '家具',
  container: '容器',
};

function nextChildType(parentType: LocationNodeType): LocationNodeType {
  if (parentType === 'home') return 'room';
  if (parentType === 'room') return 'furniture';
  return 'container';
}

export default function SpacesScreen() {
  const p = useAppPalette();
  const router = useRouter();
  const { tree } = useApp();

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<LocationNode | null>(null);
  const [defaultParentId, setDefaultParentId] = useState<string | null>(null);
  const [defaultType, setDefaultType] = useState<LocationNodeType>('room');

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openAddChild = (parent: LocationTreeNode | null) => {
    setEditingLoc(null);
    setDefaultParentId(parent?.id ?? null);
    setDefaultType(parent ? nextChildType(parent.nodeType) : 'home');
    setModalOpen(true);
  };

  const renderNode = (node: LocationTreeNode, depth: number) => {
    const isCollapsed = Boolean(collapsed[node.id]);
    const hasChildren = node.children.length > 0;

    return (
      <View key={node.id} style={{ gap: 6 }}>
        <Pressable
          onPress={() => router.push({ pathname: '/location/[id]', params: { id: node.id } })}
          style={[
            styles.nodeCard,
            {
              marginLeft: Math.min(depth * 14, 42),
              backgroundColor: p.card,
              borderColor: node.nodeType === 'container' ? p.primary : p.border,
            },
          ]}>
          <Pressable
            onPress={() => hasChildren && toggleCollapse(node.id)}
            hitSlop={8}
            style={styles.expandBtn}>
            {hasChildren ? (
              <Ionicons
                name={isCollapsed ? 'chevron-forward' : 'chevron-down'}
                size={16}
                color={p.textMuted}
              />
            ) : (
              <View style={{ width: 16 }} />
            )}
          </Pressable>

          <Ionicons name={NODE_ICON[node.nodeType]} size={18} color={p.primary} />

          <View style={styles.nodeInfo}>
            <View style={styles.titleRow}>
              {node.code ? (
                <View style={[styles.codeTag, { backgroundColor: p.cardAlt }]}>
                  <Text style={[styles.codeText, { color: p.text }]}>{node.code}</Text>
                </View>
              ) : null}
              <Text style={[styles.nodeName, { color: p.text }]} numberOfLines={1}>
                {node.name}
              </Text>
            </View>
            <Text style={[styles.nodeMeta, { color: p.textMuted }]}>
              {NODE_LABEL[node.nodeType]} · 共 {node.totalItemCount} 件物品
            </Text>
          </View>

          <Pressable
            onPress={() => openAddChild(node)}
            hitSlop={8}
            style={[styles.addChildBtn, { backgroundColor: p.primarySoft }]}>
            <Ionicons name="add" size={16} color={p.primary} />
          </Pressable>
        </Pressable>

        {!isCollapsed && node.children.map((child) => renderNode(child, depth + 1))}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: p.bg }]} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: p.text }]}>家庭空间目录</Text>
          <Text style={[styles.sub, { color: p.textMuted }]}>
            点击任意空间或箱子进入管理，点右侧 + 添加下级位置
          </Text>
        </View>
        <Pressable
          onPress={() => openAddChild(null)}
          style={[styles.newRootBtn, { backgroundColor: p.primary }]}>
          <Ionicons name="add" size={18} color="#FFFFFF" />
          <Text style={styles.newRootText}>新建空间</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {tree.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: p.card, borderColor: p.border }]}>
            <Text style={{ color: p.textMuted, fontSize: 14 }}>
              暂无空间目录，点击右上角“新建空间”开始搭建你的家
            </Text>
          </View>
        ) : (
          tree.map((root) => renderNode(root, 0))
        )}
      </ScrollView>

      <LocationFormModal
        visible={modalOpen}
        initialLocation={editingLoc}
        defaultParentId={defaultParentId}
        defaultNodeType={defaultType}
        onClose={() => {
          setModalOpen(false);
          setEditingLoc(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { fontSize: 21, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  newRootBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newRootText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  list: { padding: 16, gap: 8, paddingBottom: 32 },
  nodeCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  expandBtn: { padding: 2 },
  nodeInfo: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  codeTag: { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 },
  codeText: { fontSize: 11, fontWeight: '700' },
  nodeName: { fontSize: 15, fontWeight: '700', flex: 1 },
  nodeMeta: { fontSize: 12 },
  addChildBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: { borderWidth: 1, borderRadius: 14, padding: 28, alignItems: 'center' },
});
