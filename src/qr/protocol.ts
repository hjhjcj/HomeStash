export const QR_SCHEME_PREFIX = 'homestash://c/';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTAINER_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;

export type ParsedQRPayload =
  | { kind: 'container'; containerId: string; raw: string }
  | { kind: 'unknown'; raw: string };

/**
 * Generates the canonical QR code payload stored on stickers.
 */
export function buildContainerQrPayload(containerId: string): string {
  return `${QR_SCHEME_PREFIX}${containerId.trim()}`;
}

/**
 * Parses a scanned QR string into a container target when valid.
 * Supports canonical `homestash://c/<id>` links as well as bare UUIDs
 * from pre-printed external stickers.
 */
export function parseContainerQrPayload(raw: string): ParsedQRPayload {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: 'unknown', raw };
  }

  if (trimmed.toLowerCase().startsWith(QR_SCHEME_PREFIX)) {
    const id = trimmed.slice(QR_SCHEME_PREFIX.length).split(/[?#]/)[0].trim();
    if (UUID_REGEX.test(id) || CONTAINER_ID_REGEX.test(id)) {
      return { kind: 'container', containerId: id, raw: trimmed };
    }
    return { kind: 'unknown', raw: trimmed };
  }

  if (UUID_REGEX.test(trimmed)) {
    return { kind: 'container', containerId: trimmed, raw: trimmed };
  }

  return { kind: 'unknown', raw: trimmed };
}

/**
 * Generates a compact human-readable sticker code such as `A01` or `C12`.
 */
export function suggestNextContainerCode(existingCodes: string[]): string {
  const used = new Set(existingCodes.map((c) => c.trim().toUpperCase()).filter(Boolean));
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let li = 0; li < letters.length; li++) {
    for (let n = 1; n <= 99; n++) {
      const candidate = `${letters[li]}${String(n).padStart(2, '0')}`;
      if (!used.has(candidate)) {
        return candidate;
      }
    }
  }
  return `X${Date.now().toString(36).slice(-4).toUpperCase()}`;
}
