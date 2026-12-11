import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import {
  applyMergedState,
  getAllItems,
  getAllLocations,
  getAllMediaBlobs,
  getDeviceId,
  getMediaBlob,
  markMediaBlobUploaded,
  upsertMediaBlob,
} from '@/db/database';
import type { WebDAVSyncStore } from '@/sync/webdav-client';
import type { MediaBlobRecord } from '@/types/models';

const BLOBS_FOLDER_NAME = 'homestash_blobs';

function getBlobsDirectory(): Directory {
  const dir = new Directory(Paths.document, BLOBS_FOLDER_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface StoredPhotoResult {
  sha256: string;
  localUri: string;
  base64: string;
  width: number;
  height: number;
  byteSize: number;
}

/**
 * Downscales a picked/captured image to <= 1280px, encodes as JPEG,
 * computes its SHA-256 content hash, and deduplicates it inside app storage.
 */
export async function compressAndStorePhoto(sourceUri: string): Promise<StoredPhotoResult> {
  const context = ImageManipulator.manipulate(sourceUri, {
    maxWidth: 1280,
    maxHeight: 1280,
  });
  const imageRef = await context.renderAsync();
  const saved = await imageRef.saveAsync({
    compress: 0.78,
    format: SaveFormat.JPEG,
    base64: true,
  });

  const tempFile = new File(saved.uri);
  const bytes = await tempFile.bytes();
  const digestBuf = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
  const sha256 = bytesToHex(new Uint8Array(digestBuf));

  const blobsDir = getBlobsDirectory();
  const targetFile = new File(blobsDir, `${sha256}.jpg`);
  if (!targetFile.exists) {
    targetFile.create({ intermediates: true, overwrite: true });
    await targetFile.write(bytes);
  }

  const record: MediaBlobRecord = {
    sha256,
    localUri: targetFile.uri,
    byteSize: bytes.byteLength,
    width: saved.width,
    height: saved.height,
    uploadedToWebdav: false,
    createdAt: Date.now(),
  };

  const existing = await getMediaBlob(sha256);
  if (!existing) {
    await upsertMediaBlob(record);
  }

  return {
    sha256,
    localUri: targetFile.uri,
    base64: saved.base64 ?? '',
    width: saved.width,
    height: saved.height,
    byteSize: bytes.byteLength,
  };
}

export async function readPhotoUriForHash(sha256: string | null): Promise<string | null> {
  if (!sha256) return null;
  const row = await getMediaBlob(sha256);
  if (row) {
    const f = new File(row.localUri);
    if (f.exists) return row.localUri;
  }
  const fallback = new File(getBlobsDirectory(), `${sha256}.jpg`);
  return fallback.exists ? fallback.uri : null;
}

export async function readPhotoBase64ForHash(sha256: string): Promise<string | null> {
  const uri = await readPhotoUriForHash(sha256);
  if (!uri) return null;
  const f = new File(uri);
  return f.base64();
}

export async function saveRawBlobBytes(sha256: string, bytes: Uint8Array): Promise<string> {
  const blobsDir = getBlobsDirectory();
  const targetFile = new File(blobsDir, `${sha256}.jpg`);
  if (!targetFile.exists) {
    targetFile.create({ intermediates: true, overwrite: true });
    await targetFile.write(bytes);
  }
  await upsertMediaBlob({
    sha256,
    localUri: targetFile.uri,
    byteSize: bytes.byteLength,
    width: 0,
    height: 0,
    uploadedToWebdav: true,
    createdAt: Date.now(),
  });
  return targetFile.uri;
}

/**
 * Adapter connecting the pure WebDAV sync orchestrator to local SQLite + Expo FileSystem.
 */
export function createWebDAVSyncStore(): WebDAVSyncStore {
  return {
    getDeviceId,
    getAllLocationsIncludingDeleted: () => getAllLocations(true),
    getAllItemsIncludingDeleted: () => getAllItems(true),
    applyMergedState,
    async getPendingUploadBlobs() {
      const blobs = await getAllMediaBlobs();
      const pending: Array<{ blob: MediaBlobRecord; bytes: Uint8Array }> = [];
      for (const blob of blobs) {
        if (blob.uploadedToWebdav) continue;
        const f = new File(blob.localUri);
        if (!f.exists) continue;
        const bytes = await f.bytes();
        pending.push({ blob, bytes });
      }
      return pending;
    },
    markBlobUploaded: markMediaBlobUploaded,
    async hasLocalBlob(sha256: string) {
      return (await readPhotoUriForHash(sha256)) !== null;
    },
    async saveDownloadedBlob(sha256: string, bytes: Uint8Array) {
      await saveRawBlobBytes(sha256, bytes);
    },
  };
}
