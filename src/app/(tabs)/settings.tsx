import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { testAIConnection } from '@/ai/client';
import { AI_PROVIDER_PRESETS } from '@/ai/presets';
import { useAppPalette } from '@/constants/palette';
import { useApp } from '@/state/app-context';
import {
  exportBackupArchiveToFiles,
  importBackupArchiveFromFiles,
} from '@/sync/backup-archive';
import { WebDAVClient } from '@/sync/webdav-client';
import type { AIConfig, AIProviderPreset, WebDAVConfig } from '@/types/models';

export default function SettingsScreen() {
  const p = useAppPalette();
  const {
    webdavConfig,
    aiConfig,
    lastSyncAt,
    lastSyncError,
    syncing,
    updateWebDAVConfig,
    updateAIConfig,
    triggerSync,
    refreshAll,
    resetDemoData,
    clearAllData,
  } = useApp();

  const [wd, setWd] = useState<WebDAVConfig>(webdavConfig);
  const [ai, setAi] = useState<AIConfig>(aiConfig);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    setWd(webdavConfig);
  }, [webdavConfig]);

  useEffect(() => {
    setAi(aiConfig);
  }, [aiConfig]);

  const applyPreset = (presetId: AIProviderPreset) => {
    const meta = AI_PROVIDER_PRESETS.find((x) => x.id === presetId);
    if (!meta) return;
    setAi((prev) => ({
      ...prev,
      preset: presetId,
      baseUrl: meta.defaultBaseUrl,
      visionModel: meta.defaultVisionModel,
      textModel: meta.defaultTextModel,
    }));
  };

  const handleSaveWebDAV = async () => {
    await updateWebDAVConfig(wd);
    Alert.alert('已保存', 'WebDAV 配置已安全保存（密码存于系统加密区）');
  };

  const handleTestWebDAV = async () => {
    setBusyAction('wd-test');
    try {
      await updateWebDAVConfig(wd);
      const client = new WebDAVClient(wd);
      await client.testConnection();
      Alert.alert('连接成功', 'WebDAV 服务器连通且认证通过');
    } catch (err) {
      Alert.alert('连接失败', err instanceof Error ? err.message : '请检查服务器地址和账号密码');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncNow = async () => {
    setBusyAction('wd-sync');
    try {
      await updateWebDAVConfig(wd);
      const report = await triggerSync();
      Alert.alert(
        '双向同步完成',
        `拉取位置 ${report.pulledLocations} 条、物品 ${report.pulledItems} 条；上传图片 ${report.uploadedBlobs} 张、下载图片 ${report.downloadedBlobs} 张`
      );
    } catch (err) {
      Alert.alert('同步失败', err instanceof Error ? err.message : '同步过程中发生错误');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportBackup = async () => {
    setBusyAction('backup-export');
    try {
      await exportBackupArchiveToFiles();
    } catch (err) {
      Alert.alert('导出失败', err instanceof Error ? err.message : '备份归档失败');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportBackup = async () => {
    setBusyAction('backup-import');
    try {
      const report = await importBackupArchiveFromFiles();
      if (!report) return;
      await refreshAll();
      Alert.alert(
        '恢复合并完成',
        `已合并位置 ${report.importedLocations} 条、物品 ${report.importedItems} 条、图片 ${report.restoredBlobs} 张`
      );
    } catch (err) {
      Alert.alert('导入失败', err instanceof Error ? err.message : '请确认选择了有效的 .homestash.json 文件');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAI = async () => {
    await updateAIConfig(ai);
    Alert.alert('已保存', '大模型 API 配置已保存（Key 存于系统加密区）');
  };

  const handleTestAI = async () => {
    setBusyAction('ai-test');
    try {
      await updateAIConfig(ai);
      const reply = await testAIConnection(ai);
      Alert.alert('模型连通成功', `模型回复：${reply}`);
    } catch (err) {
      Alert.alert('测试失败', err instanceof Error ? err.message : '请检查 Base URL、Key 与模型名');
    } finally {
      setBusyAction(null);
    }
  };

  const currentPresetHint =
    AI_PROVIDER_PRESETS.find((x) => x.id === ai.preset)?.hint ?? '';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: p.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.pageTitle, { color: p.text }]}>同步、备份与 AI 设置</Text>

        {/* WebDAV 跨平台主同步 */}
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.cardHeader}>
            <Ionicons name="cloud-outline" size={20} color={p.primary} />
            <Text style={[styles.cardTitle, { color: p.text }]}>WebDAV 跨平台同步（iOS / Android 互通）</Text>
          </View>
          <Text style={[styles.hint, { color: p.textMuted }]}>
            支持坚果云、群晖/威联通 NAS、Nextcloud、AList。按设备增量合并，图片按哈希去重。
          </Text>

          <View style={styles.switchRow}>
            <Text style={{ color: p.text, fontWeight: '600' }}>启用 WebDAV 同步</Text>
            <Switch value={wd.enabled} onValueChange={(v) => setWd({ ...wd, enabled: v })} />
          </View>

          <TextInput
            value={wd.serverUrl}
            onChangeText={(v) => setWd({ ...wd, serverUrl: v })}
            autoCapitalize="none"
            placeholder="服务器地址，如 https://dav.jianguoyun.com/dav/"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />
          <TextInput
            value={wd.basePath}
            onChangeText={(v) => setWd({ ...wd, basePath: v })}
            autoCapitalize="none"
            placeholder="远端同步目录，默认 /HomeStash"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />
          <TextInput
            value={wd.username}
            onChangeText={(v) => setWd({ ...wd, username: v })}
            autoCapitalize="none"
            placeholder="用户名 / 邮箱"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />
          <TextInput
            value={wd.password}
            onChangeText={(v) => setWd({ ...wd, password: v })}
            secureTextEntry
            placeholder="密码或应用专用密码"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />

          <View style={styles.switchRow}>
            <Text style={{ color: p.text, fontSize: 13 }}>打开 App 时自动后台同步</Text>
            <Switch
              value={wd.autoSyncOnStart}
              onValueChange={(v) => setWd({ ...wd, autoSyncOnStart: v })}
            />
          </View>

          {lastSyncAt && (
            <Text style={{ color: p.textMuted, fontSize: 12 }}>
              上次同步：{new Date(lastSyncAt).toLocaleString()}
            </Text>
          )}
          {lastSyncError && (
            <Text style={{ color: p.danger, fontSize: 12 }}>上次错误：{lastSyncError}</Text>
          )}

          <View style={styles.btnRow}>
            <Pressable
              onPress={handleSaveWebDAV}
              style={[styles.secBtn, { backgroundColor: p.cardAlt }]}>
              <Text style={{ color: p.text, fontWeight: '700', fontSize: 13 }}>保存</Text>
            </Pressable>
            <Pressable
              onPress={handleTestWebDAV}
              disabled={busyAction !== null}
              style={[styles.secBtn, { backgroundColor: p.cardAlt }]}>
              <Text style={{ color: p.text, fontWeight: '700', fontSize: 13 }}>测试连接</Text>
            </Pressable>
            <Pressable
              onPress={handleSyncNow}
              disabled={syncing || busyAction !== null}
              style={[styles.priBtn, { backgroundColor: p.primary, flex: 1 }]}>
              {syncing || busyAction === 'wd-sync' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>立即同步</Text>
              )}
            </Pressable>
          </View>
        </View>

        {/* iCloud Drive / 本地文件归档备份 */}
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.cardHeader}>
            <Ionicons name="archive-outline" size={20} color={p.primary} />
            <Text style={[styles.cardTitle, { color: p.text }]}>
              {Platform.OS === 'ios' ? 'iCloud Drive / 系统文件归档备份' : '本地文件归档备份'}
            </Text>
          </View>
          <Text style={[styles.hint, { color: p.textMuted }]}>
            一键打包全部位置、物品与照片为 `.homestash.json`；iOS 可直接选择“存储到文件 → iCloud 云盘”，恢复时自动合并新旧数据。
          </Text>
          <View style={styles.btnRow}>
            <Pressable
              onPress={handleExportBackup}
              disabled={busyAction !== null}
              style={[styles.priBtn, { backgroundColor: p.primary, flex: 1 }]}>
              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>导出备份归档</Text>
            </Pressable>
            <Pressable
              onPress={handleImportBackup}
              disabled={busyAction !== null}
              style={[styles.secBtn, { backgroundColor: p.cardAlt, flex: 1 }]}>
              <Text style={{ color: p.text, fontWeight: '700', fontSize: 13 }}>从文件 / iCloud 恢复</Text>
            </Pressable>
          </View>
        </View>

        {/* 大模型 API 配置 */}
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.cardHeader}>
            <Ionicons name="sparkles-outline" size={20} color={p.primary} />
            <Text style={[styles.cardTitle, { color: p.text }]}>大模型 API（拍照识物 + AI 找物）</Text>
          </View>

          <View style={styles.switchRow}>
            <Text style={{ color: p.text, fontWeight: '600' }}>启用 AI 能力（BYOK 自带 Key）</Text>
            <Switch value={ai.enabled} onValueChange={(v) => setAi({ ...ai, enabled: v })} />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {AI_PROVIDER_PRESETS.map((preset) => {
                const active = ai.preset === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => applyPreset(preset.id)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: active ? p.primarySoft : p.bg,
                        borderColor: active ? p.primary : p.border,
                      },
                    ]}>
                    <Text style={{ color: active ? p.primary : p.text, fontSize: 12, fontWeight: '700' }}>
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {currentPresetHint ? (
            <Text style={{ color: p.textMuted, fontSize: 12 }}>{currentPresetHint}</Text>
          ) : null}

          <TextInput
            value={ai.baseUrl}
            onChangeText={(v) => setAi({ ...ai, baseUrl: v })}
            autoCapitalize="none"
            placeholder="API Base URL（如 https://dashscope.aliyuncs.com/compatible-mode/v1）"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />
          <TextInput
            value={ai.apiKey}
            onChangeText={(v) => setAi({ ...ai, apiKey: v })}
            secureTextEntry
            placeholder="API Key（仅保存在手机加密区）"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />
          <TextInput
            value={ai.visionModel}
            onChangeText={(v) => setAi({ ...ai, visionModel: v })}
            autoCapitalize="none"
            placeholder="视觉模型名称（如 qwen-vl-plus / gpt-4o-mini / gemini-2.5-flash）"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />
          <TextInput
            value={ai.textModel}
            onChangeText={(v) => setAi({ ...ai, textModel: v })}
            autoCapitalize="none"
            placeholder="搜物解析模型（如 qwen-plus / gpt-4o-mini）"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, backgroundColor: p.bg, borderColor: p.border }]}
          />

          <View style={styles.btnRow}>
            <Pressable
              onPress={handleSaveAI}
              style={[styles.secBtn, { backgroundColor: p.cardAlt, flex: 1 }]}>
              <Text style={{ color: p.text, fontWeight: '700', fontSize: 13 }}>保存配置</Text>
            </Pressable>
            <Pressable
              onPress={handleTestAI}
              disabled={busyAction !== null}
              style={[styles.priBtn, { backgroundColor: p.primary, flex: 1 }]}>
              {busyAction === 'ai-test' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>测试文本模型</Text>
              )}
            </Pressable>
          </View>
        </View>

        {/* 数据管理 */}
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <Text style={[styles.cardTitle, { color: p.text }]}>示例与重置</Text>
          <View style={styles.btnRow}>
            <Pressable
              onPress={() =>
                Alert.alert('重置示例数据', '这会用预设的三口之家示例数据替换当前本地记录，确定继续吗？', [
                  { text: '取消', style: 'cancel' },
                  { text: '确定重置', onPress: resetDemoData },
                ])
              }
              style={[styles.secBtn, { backgroundColor: p.cardAlt, flex: 1 }]}>
              <Text style={{ color: p.text, fontWeight: '700', fontSize: 13 }}>恢复示例家庭数据</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                Alert.alert('清空所有数据', '将把本地全部空间和物品标记为删除，确定继续吗？', [
                  { text: '取消', style: 'cancel' },
                  { text: '清空', style: 'destructive', onPress: clearAllData },
                ])
              }
              style={[styles.secBtn, { backgroundColor: p.dangerSoft, flex: 1 }]}>
              <Text style={{ color: p.danger, fontWeight: '700', fontSize: 13 }}>清空本地数据</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  pageTitle: { fontSize: 21, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', flex: 1 },
  hint: { fontSize: 12, lineHeight: 17 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  presetChip: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  priBtn: { borderRadius: 10, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  secBtn: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
