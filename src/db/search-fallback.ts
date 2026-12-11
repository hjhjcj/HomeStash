import { buildLocationMap, getLocationAncestorIds, getLocationPathString } from '@/db/tree';
import type {
  ItemRecord,
  LocationNode,
  NLQueryIntent,
  SearchResultItem,
} from '@/types/models';

export interface LocalSearchOptions {
  query?: string;
  intent?: NLQueryIntent | null;
  includeConsumed?: boolean;
  limit?: number;
}

/**
 * Computes signed days remaining until `YYYY-MM-DD` expiry date.
 * Returns null if `expiryDate` is missing or invalid.
 */
export function daysUntilExpiry(expiryDate: string | null, now = new Date()): number | null {
  if (!expiryDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiryDate.trim());
  if (!match) return null;
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - todayUtc) / 86_400_000);
}

/**
 * Splits a search query into normalized tokens (handles spaces and Chinese punctuation).
 */
export function tokenizeQuery(raw: string): string[] {
  return raw
    .trim()
    .toLowerCase()
    .split(/[\s,，、；;。/|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

/**
 * Pure local multi-field weighted search & NLQueryIntent executor.
 * Used both as the deterministic scoring engine and as an offline fallback
 * when SQLite FTS5 is unavailable or the user is disconnected from LLM APIs.
 */
export function searchItemsLocally(
  items: ItemRecord[],
  locations: LocationNode[],
  options: LocalSearchOptions,
  now = new Date()
): SearchResultItem[] {
  const locationMap = buildLocationMap(locations);
  const queryTokens = tokenizeQuery(options.query ?? '');
  const intent = options.intent ?? null;
  const intentKeywords = (intent?.keywords ?? [])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  const allTerms = Array.from(new Set([...queryTokens, ...intentKeywords]));

  const hasFilters = Boolean(
    allTerms.length > 0 ||
      (intent?.categories.length ?? 0) > 0 ||
      intent?.roomHint ||
      intent?.statusFilter ||
      intent?.expiringWithinDays !== null
  );

  const results: SearchResultItem[] = [];

  for (const item of items) {
    if (item.deletedAt !== null) continue;
    if (!options.includeConsumed && item.status === 'consumed' && intent?.statusFilter !== 'consumed') {
      continue;
    }

    if (intent?.statusFilter && item.status !== intent.statusFilter) {
      continue;
    }

    if (intent?.expiringWithinDays !== null && intent?.expiringWithinDays !== undefined) {
      const days = daysUntilExpiry(item.expiryDate, now);
      if (days === null || days > intent.expiringWithinDays) {
        continue;
      }
    }

    const locationPath = getLocationPathString(item.locationId, locationMap);
    const locationIds = getLocationAncestorIds(item.locationId, locationMap);
    const pathLower = locationPath.toLowerCase();

    if (intent?.roomHint && !pathLower.includes(intent.roomHint.trim().toLowerCase())) {
      continue;
    }

    let score = 0;
    const matchedFields = new Set<string>();
    const nameLower = item.name.toLowerCase();
    const aliasesLower = item.aliases.map((a) => a.toLowerCase());
    const categoryLower = item.category.toLowerCase();
    const noteLower = item.note.toLowerCase();

    if (intent?.categories.length) {
      const catMatched = intent.categories.some(
        (c) => categoryLower.includes(c.toLowerCase()) || c.toLowerCase().includes(categoryLower)
      );
      if (catMatched) {
        score += 18;
        matchedFields.add('category');
      } else if (allTerms.length === 0) {
        continue;
      }
    }

    for (const term of allTerms) {
      let termScore = 0;
      if (nameLower === term) {
        termScore += 60;
        matchedFields.add('name');
      } else if (nameLower.includes(term)) {
        termScore += 40;
        matchedFields.add('name');
      }

      if (aliasesLower.some((a) => a === term)) {
        termScore += 45;
        matchedFields.add('aliases');
      } else if (aliasesLower.some((a) => a.includes(term))) {
        termScore += 28;
        matchedFields.add('aliases');
      }

      if (categoryLower.includes(term)) {
        termScore += 15;
        matchedFields.add('category');
      }

      if (pathLower.includes(term)) {
        termScore += 16;
        matchedFields.add('location');
      }

      if (noteLower.includes(term)) {
        termScore += 12;
        matchedFields.add('note');
      }

      score += termScore;
    }

    if (allTerms.length > 0 && score === 0) {
      continue;
    }

    if (!hasFilters) {
      score = item.updatedAt / 1_000_000_000;
    } else if (score === 0) {
      // Matched pure non-text filter (e.g. statusFilter or expiringWithinDays).
      score = 10;
    }

    results.push({
      item,
      locationPath,
      locationIds,
      score,
      matchedFields: Array.from(matchedFields),
    });
  }

  results.sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt);
  return options.limit ? results.slice(0, options.limit) : results;
}
