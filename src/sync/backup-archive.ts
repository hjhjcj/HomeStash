import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import {
  applyMergedState,
  getAllItems,
  getAllLocations,
  getAllMediaBlobs,
  getDeviceId,
} from '@/db/database';
import { readPhotoBase64ForHash, saveRawBlobBytes } from '@/storage/media';
import { mergeDeviceEnvelopes } from '@/sync/merge';
import type { BackupArchivePayload, DeviceSyncEnvelope } from '@/types/models';
import { decodeBase64ToBytes } from '@/utils/id';

export interface RestoreBackupReport {
  importedLocations: number;
  importedItems: number;
  restoredBlobs: number;
  repairedCycles: number;
}

/**
 * Exports all household data + deduplicated images into a portable `.homestash.json`
 * archive and opens the OS share sheet (on iOS, users can choose "Save to Files -> iCloud Drive").
 */
export async function exportBackupArchiveToFiles(): Promise<string> {
  const [deviceId, locations, items, blobs] = await Promise.all([
    getDeviceId(),
    getAllLocations(true),
    getAllItems(true),
    getAllMediaBlobs(),
  ]);

  const blobsBase64: Record<string, string> = {};
  for (const blob of blobs) {
    const b64 = await readPhotoBase64ForHash(blob.sha256);
    if (b64) {
      blobsBase64[blob.sha256] = b64;
    }
  }

  const payload: BackupArchivePayload = {
    format: 'homestash-backup',
    schemaVersion: 1,
    exportedAt: Date.now(),
    deviceId,
    locations,
    items,
    blobsBase64,
  };

  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const outFile = new File(Paths.cache, `HomeStash-${stamp}.homestash.json`);
  outFile.create({ intermediates: true, overwrite: true });
  await outFile.write(JSON.stringify(payload));

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(outFile.uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: '导出寻物记备份（可保存至 iCloud Drive）',
    });
  }

  return outFile.uri;
}

/**
 * Lets the user pick a `.homestash.json` file from iCloud Drive / local Files
 * and safely merges its contents into the local SQLite database.
 */
export async function importBackupArchiveFromFiles(): Promise<RestoreBackupReport | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets?.[0]) {
    return null;
  }

  const file = new File(picked.assets[0].uri);
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<BackupArchivePayload>;

  if (
    parsed.format !== 'homestash-backup' ||
    !Array.isArray(parsed.locations) ||
    !Array.isArray(parsed.items)
  ) {
    throw new Error('所选文件不是有效的寻物记备份归档');
  }

  let restoredBlobs = 0;
  if (parsed.blobsBase64 && typeof parsed.blobsBase64 === 'object') {
    for (const [sha256, b64] of Object.entries(parsed.blobsBase64)) {
      if (typeof b64 === 'string' && b64.length > 0) {
        const bytes = decodeBase64ToBytes(b64);
        await saveRawBlobBytes(sha256, bytes);
        restoredBlobs += 1;
      }
    }
  }

  const [localLocations, localItems] = await Promise.all([
    getAllLocations(true),
    getAllItems(true),
  ]);

  const incomingEnvelope: DeviceSyncEnvelope = {
    schemaVersion: 1,
    deviceId: parsed.deviceId || 'backup-archive',
    exportedAt: parsed.exportedAt || Date.now(),
    locations: parsed.locations,
    items: parsed.items,
  };

  const merged = mergeDeviceEnvelopes(localLocations, localItems, [incomingEnvelope]);
  await applyMergedState(merged.locations, merged.items);

  return {
    importedLocations: merged.pulledLocations,
    importedItems: merged.pulledItems,
    restoredBlobs,
    repairedCycles: merged.repairedCycles,
  };
}
