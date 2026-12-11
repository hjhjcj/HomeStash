import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppPalette } from '@/constants/palette';
import { daysUntilExpiry } from '@/db/search-fallback';
import type { ItemRecord } from '@/types/models';

interface ItemCardProps {
  item: ItemRecord;
  locationPath: string;
  onPressLocation?: () => void;
  onEdit?: () => void;
  onAdjustQty?: (delta: number) => void;
  onToggleTakenOut?: () => void;
}

export function ItemCard({
  item,
  locationPath,
  onPressLocation,
  onEdit,
  onAdjustQty,
  onToggleTakenOut,
}: ItemCardProps) {
  const p = useAppPalette();
  const daysLeft = daysUntilExpiry(item.expiryDate);
  const isExpired = daysLeft !== null && daysLeft < 0;
  const isExpiringSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;
  const isTakenOut = item.status === 'taken_out';

  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={[styles.name, { color: p.text }]} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={styles.badgeRow}>
            <View style={[styles.badge, { backgroundColor: p.cardAlt }]}>
              <Text style={[styles.badgeText, { color: p.textMuted }]}>{item.category}</Text>
            </View>
            {isTakenOut && (
              <View style={[styles.badge, { backgroundColor: p.amberSoft }]}>
                <Text style={[styles.badgeText, { color: p.amber }]}>已取出未放回</Text>
              </View>
            )}
            {item.status === 'consumed' && (
              <View style={[styles.badge, { backgroundColor: p.cardAlt }]}>
                <Text style={[styles.badgeText, { color: p.textMuted }]}>已用完</Text>
              </View>
            )}
            {isExpired && (
              <View style={[styles.badge, { backgroundColor: p.dangerSoft }]}>
                <Text style={[styles.badgeText, { color: p.danger }]}>
                  已过期 {Math.abs(daysLeft!)} 天
                </Text>
              </View>
            )}
            {isExpiringSoon && (
              <View style={[styles.badge, { backgroundColor: p.amberSoft }]}>
                <Text style={[styles.badgeText, { color: p.amber }]}>
                  {daysLeft === 0 ? '今天到期' : `${daysLeft} 天后到期`}
                </Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.qtyGroup}>
          {onAdjustQty && (
            <Pressable
              onPress={() => onAdjustQty(-1)}
              style={[styles.qtyBtn, { backgroundColor: p.cardAlt }]}>
              <Ionicons name="remove" size={16} color={p.text} />
            </Pressable>
          )}
          <Text style={[styles.qtyText, { color: p.text }]}>
            {item.quantity} {item.unit}
          </Text>
          {onAdjustQty && (
            <Pressable
              onPress={() => onAdjustQty(1)}
              style={[styles.qtyBtn, { backgroundColor: p.cardAlt }]}>
              <Ionicons name="add" size={16} color={p.text} />
            </Pressable>
          )}
        </View>
      </View>

      <Pressable
        onPress={onPressLocation}
        disabled={!onPressLocation}
        style={styles.pathRow}>
        <Ionicons name="location-outline" size={14} color={p.primary} />
        <Text style={[styles.pathText, { color: p.primary }]} numberOfLines={1}>
          {locationPath}
        </Text>
      </Pressable>

      {(item.aliases.length > 0 || item.note) && (
        <Text style={[styles.noteText, { color: p.textMuted }]} numberOfLines={2}>
          {[
            item.aliases.length > 0 ? `别名：${item.aliases.join('、')}` : '',
            item.note,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      )}

      {(onToggleTakenOut || onEdit) && (
        <View style={styles.actionsRow}>
          {onToggleTakenOut && (
            <Pressable
              onPress={onToggleTakenOut}
              style={[
                styles.actionPill,
                { backgroundColor: isTakenOut ? p.successSoft : p.cardAlt },
              ]}>
              <Ionicons
                name={isTakenOut ? 'return-down-back' : 'hand-left-outline'}
                size={14}
                color={isTakenOut ? p.success : p.textMuted}
              />
              <Text
                style={[
                  styles.actionText,
                  { color: isTakenOut ? p.success : p.textMuted },
                ]}>
                {isTakenOut ? '放回原位' : '临时取出'}
              </Text>
            </Pressable>
          )}
          {onEdit && (
            <Pressable
              onPress={onEdit}
              style={[styles.actionPill, { backgroundColor: p.cardAlt }]}>
              <Ionicons name="create-outline" size={14} color={p.textMuted} />
              <Text style={[styles.actionText, { color: p.textMuted }]}>编辑</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    gap: 5,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  badge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  qtyGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    fontSize: 14,
    fontWeight: '700',
    minWidth: 38,
    textAlign: 'center',
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pathText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  noteText: {
    fontSize: 12,
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
