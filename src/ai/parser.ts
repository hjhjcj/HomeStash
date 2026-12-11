import { ITEM_CATEGORIES, type ItemCategory, type ItemStatus, type NLQueryIntent, type RecognizedItemDraft } from '@/types/models';

const CATEGORY_SET = new Set<string>(ITEM_CATEGORIES);

function normalizeCategory(raw: unknown): ItemCategory {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (CATEGORY_SET.has(trimmed)) {
      return trimmed as ItemCategory;
    }
    for (const cat of ITEM_CATEGORIES) {
      if (trimmed.includes(cat) || cat.includes(trimmed)) {
        return cat;
      }
    }
  }
  return '其他';
}

/**
 * Extracts a JSON object or array from model output that may contain
 * markdown fences (` ```json ... ``` `) or conversational padding.
 */
export function extractJsonBlock(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBracket = candidate.indexOf('[');
    const lastBracket = candidate.lastIndexOf(']');
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');

    if (firstBracket !== -1 && lastBracket > firstBracket && (firstBrace === -1 || firstBracket < firstBrace)) {
      return JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
    }
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('模型返回内容中未包含有效的 JSON 数据');
  }
}

export function parseRecognizedItemsResponse(rawText: string): RecognizedItemDraft[] {
  const parsed = extractJsonBlock(rawText);
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).items)
      ? ((parsed as Record<string, unknown>).items as unknown[])
      : null;

  if (!list) {
    throw new Error('识物结果格式不正确，期望返回 JSON 数组');
  }

  const drafts: RecognizedItemDraft[] = [];
  for (let idx = 0; idx < list.length; idx++) {
    const row = list[idx];
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    if (!name) continue;

    const aliases = Array.isArray(r.aliases)
      ? r.aliases
          .filter((a): a is string => typeof a === 'string')
          .map((a) => a.trim())
          .filter((a) => a && a !== name)
          .slice(0, 5)
      : [];

    const rawQty = Number(r.quantity);
    const quantity = Number.isFinite(rawQty) && rawQty > 0 ? Math.round(rawQty) : 1;
    const unit = typeof r.unit === 'string' && r.unit.trim() ? r.unit.trim() : '个';
    const rawConf = Number(r.confidence);
    const confidence =
      Number.isFinite(rawConf) && rawConf >= 0 && rawConf <= 1 ? rawConf : 0.85;

    drafts.push({
      tempId: `draft-${idx}-${Date.now()}`,
      name,
      aliases,
      category: normalizeCategory(r.category),
      quantity,
      unit,
      hasExpiry: Boolean(r.has_expiry ?? r.hasExpiry),
      confidence,
      selected: true,
      expiryDate: null,
    });
  }

  return drafts;
}

const VALID_STATUSES = new Set<ItemStatus>(['stored', 'taken_out', 'consumed']);

export function parseNLQueryIntentResponse(rawText: string, fallbackQuery: string): NLQueryIntent {
  const parsed = extractJsonBlock(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('语义检索结果格式不正确，期望返回 JSON 对象');
  }

  const obj = parsed as Record<string, unknown>;
  const keywords = Array.isArray(obj.keywords)
    ? obj.keywords
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];

  if (keywords.length === 0 && fallbackQuery.trim()) {
    keywords.push(fallbackQuery.trim());
  }

  const categories = Array.isArray(obj.categories)
    ? obj.categories
        .filter((c): c is string => typeof c === 'string')
        .map((c) => normalizeCategory(c))
        .filter((c, i, arr) => arr.indexOf(c) === i)
    : [];

  const roomHint =
    typeof obj.room_hint === 'string' && obj.room_hint.trim() ? obj.room_hint.trim() : null;

  const rawStatus = typeof obj.status_filter === 'string' ? obj.status_filter.trim() : '';
  const statusFilter = VALID_STATUSES.has(rawStatus as ItemStatus)
    ? (rawStatus as ItemStatus)
    : null;

  const rawDays = obj.expiring_within_days;
  const expiringWithinDays =
    typeof rawDays === 'number' && Number.isFinite(rawDays) && rawDays >= 0
      ? Math.round(rawDays)
      : null;

  return {
    keywords,
    categories,
    roomHint,
    statusFilter,
    expiringWithinDays,
  };
}
