/**
 * Generates a RFC-4122 style UUID v4 that works identically in Hermes, Web, and Node.
 */
export function createUuid(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (typeof g.crypto?.randomUUID === 'function') {
    return g.crypto.randomUUID();
  }
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-';
    } else if (i === 14) {
      out += '4';
    } else if (i === 19) {
      out += hex[(Math.random() * 4) | 8];
    } else {
      out += hex[(Math.random() * 16) | 0];
    }
  }
  return out;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Pure JS UTF-8 safe Base64 encoder (avoids Node Buffer dependency in Hermes).
 */
export function encodeBase64Bytes(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (a << 16) | (b << 8) | c;
    result += BASE64_CHARS[(triplet >> 18) & 0x3f];
    result += BASE64_CHARS[(triplet >> 12) & 0x3f];
    result += i + 1 < bytes.length ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    result += i + 2 < bytes.length ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return result;
}

export function encodeBase64Utf8(text: string): string {
  const encoder = new TextEncoder();
  return encodeBase64Bytes(encoder.encode(text));
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outputLength = Math.floor((clean.length * 3) / 4) - padding;
  const out = new Uint8Array(outputLength);
  let outIndex = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const n1 = BASE64_CHARS.indexOf(clean[i]);
    const n2 = BASE64_CHARS.indexOf(clean[i + 1]);
    const n3 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const n4 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
    const triplet = (n1 << 18) | (n2 << 12) | (n3 << 6) | n4;

    if (outIndex < outputLength) out[outIndex++] = (triplet >> 16) & 0xff;
    if (outIndex < outputLength) out[outIndex++] = (triplet >> 8) & 0xff;
    if (outIndex < outputLength) out[outIndex++] = triplet & 0xff;
  }

  return out;
}
