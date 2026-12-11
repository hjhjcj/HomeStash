import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { DEFAULT_AI_CONFIG } from '@/ai/presets';
import { getKv, setKv } from '@/db/database';
import type { AIConfig, WebDAVConfig } from '@/types/models';

const KEY_WEBDAV_PUBLIC = 'cfg_webdav_public';
const KEY_AI_PUBLIC = 'cfg_ai_public';
const KEY_LAST_SYNC_AT = 'cfg_last_sync_at';

const SECURE_WEBDAV_PASS = 'homestash_webdav_password';
const SECURE_AI_API_KEY = 'homestash_ai_api_key';

const DEFAULT_WEBDAV_PUBLIC: Omit<WebDAVConfig, 'password'> = {
  enabled: false,
  serverUrl: '',
  username: '',
  basePath: '/HomeStash',
  autoSyncOnStart: false,
};

async function getSecret(key: string): Promise<string> {
  if (Platform.OS === 'web') {
    return (await getKv(`secret_web_${key}`)) ?? '';
  }
  try {
    return (await SecureStore.getItemAsync(key)) ?? '';
  } catch {
    return '';
  }
}

async function setSecret(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    await setKv(`secret_web_${key}`, value);
    return;
  }
  if (!value) {
    await SecureStore.deleteItemAsync(key).catch(() => {});
  } else {
    await SecureStore.setItemAsync(key, value);
  }
}

export async function loadWebDAVConfig(): Promise<WebDAVConfig> {
  const raw = await getKv(KEY_WEBDAV_PUBLIC);
  let pub = DEFAULT_WEBDAV_PUBLIC;
  if (raw) {
    try {
      pub = { ...DEFAULT_WEBDAV_PUBLIC, ...JSON.parse(raw) };
    } catch {
      pub = DEFAULT_WEBDAV_PUBLIC;
    }
  }
  const password = await getSecret(SECURE_WEBDAV_PASS);
  return { ...pub, password };
}

export async function saveWebDAVConfig(config: WebDAVConfig): Promise<void> {
  const { password, ...pub } = config;
  await setKv(KEY_WEBDAV_PUBLIC, JSON.stringify(pub));
  await setSecret(SECURE_WEBDAV_PASS, password);
}

export async function loadAIConfig(): Promise<AIConfig> {
  const raw = await getKv(KEY_AI_PUBLIC);
  let pub: Omit<AIConfig, 'apiKey'> = {
    enabled: DEFAULT_AI_CONFIG.enabled,
    preset: DEFAULT_AI_CONFIG.preset,
    baseUrl: DEFAULT_AI_CONFIG.baseUrl,
    visionModel: DEFAULT_AI_CONFIG.visionModel,
    textModel: DEFAULT_AI_CONFIG.textModel,
  };
  if (raw) {
    try {
      pub = { ...pub, ...JSON.parse(raw) };
    } catch {
      // keep default
    }
  }
  const apiKey = await getSecret(SECURE_AI_API_KEY);
  return { ...pub, apiKey };
}

export async function saveAIConfig(config: AIConfig): Promise<void> {
  const { apiKey, ...pub } = config;
  await setKv(KEY_AI_PUBLIC, JSON.stringify(pub));
  await setSecret(SECURE_AI_API_KEY, apiKey);
}

export async function getLastSyncTimestamp(): Promise<number | null> {
  const raw = await getKv(KEY_LAST_SYNC_AT);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function setLastSyncTimestamp(ts: number): Promise<void> {
  await setKv(KEY_LAST_SYNC_AT, String(ts));
}
