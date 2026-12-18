import type { Keyword, KeywordStatus } from '../types';

export const ACTIVE_KEYWORD_STATUSES: readonly KeywordStatus[] = ['pending', 'generating', 'published'];

/** Canonical comparison form: trim, collapse all whitespace, and lowercase. */
export function normalizeKeywordText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Preserve the author's casing while storing clean, single-spaced text. */
export function cleanKeywordText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Defaults for keywords written before autopilot fields were introduced. */
export function normalizeKeyword(keyword: Keyword): Keyword {
  return {
    ...keyword,
    attempts: keyword.attempts ?? 0,
    maxAttempts: keyword.maxAttempts ?? 3,
    updatedAt: keyword.updatedAt ?? keyword.createdAt,
  };
}

export function isKeywordDue(keyword: Keyword, nowIso: string): boolean {
  return keyword.status === 'pending'
    && (keyword.attempts ?? 0) < (keyword.maxAttempts ?? 3)
    && (!keyword.scheduledFor || keyword.scheduledFor <= nowIso);
}
