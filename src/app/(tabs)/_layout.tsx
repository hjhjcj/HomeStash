import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';

import { useAppPalette } from '@/constants/palette';

export default function TabsLayout() {
  const p = useAppPalette();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.primary,
        tabBarInactiveTintColor: p.textMuted,
        tabBarStyle: {
          backgroundColor: p.card,
          borderTopColor: p.border,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: '找物',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="search-outline" size={size} color={focused ? p.primary : p.textMuted} />
          ),
        }}
      />
      <Tabs.Screen
        name="spaces"
        options={{
          title: '空间',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="albums-outline" size={size} color={focused ? p.primary : p.textMuted} />
          ),
        }}
      />
      <Tabs.Screen
        name="stickers"
        options={{
          title: '贴纸',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="qr-code-outline" size={size} color={focused ? p.primary : p.textMuted} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: '设置',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons name="settings-outline" size={size} color={focused ? p.primary : p.textMuted} />
          ),
        }}
      />
    </Tabs>
  );
}
