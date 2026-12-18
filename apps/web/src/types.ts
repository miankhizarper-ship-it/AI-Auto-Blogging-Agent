import type { EditorialDefaults, EditorialMeta } from '@ai-blog/shared';

export type { EditorialDefaults, EditorialMeta } from '@ai-blog/shared';

export const TONES = ['Professional', 'Conversational', 'Technical', 'Beginner-Friendly'] as const;
export const LANGUAGES = ['English', 'Roman Urdu', 'Urdu'] as const;

export type Tone = (typeof TONES)[number];
export type Language = (typeof LANGUAGES)[number];
export type SitePlatform = 'webhook' | 'wordpress' | 'github';
export type KeywordStatus = 'pending' | 'generating' | 'published' | 'failed';
export type ArticleStatus = 'draft' | 'published';
export type AutomationTrigger = 'cron' | 'manual';
export type AutomationResultStatus = 'published' | 'drafted' | 'failed';
export type ImageProvider = 'none' | 'pexels' | 'unsplash';
export type FeaturedImageProvider = Exclude<ImageProvider, 'none'>;

/** Safe site DTO returned by the API. authSecret is always masked or null. */
export interface Site {
  id: string;
  name: string;
  platform: SitePlatform;
  apiUrl: string;
  authSecret: string | null;
  hasSecret: boolean;
  defaultTone: Tone;
  language: string;
  defaultStatus: ArticleStatus;
  createdAt: string;
}

export interface Keyword {
  id: string;
  /** Undefined means autopilot creates a local draft only. */
  siteId?: string;
  keyword: string;
  status: KeywordStatus;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  scheduledFor?: string;
  articleId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface FeaturedImage {
  url: string;
  alt: string;
  creditName?: string;
  creditUrl?: string;
  provider: FeaturedImageProvider;
}

export interface Article {
  id: string;
  /** Undefined for a local draft without a publishing target. */
  siteId?: string;
  keywordId: string;
  title: string;
  slug: string;
  metaDescription: string;
  contentHtml: string;
  faq: FaqItem[];
  tags: string[];
  status: ArticleStatus;
  featuredImage?: FeaturedImage;
  editorialMeta?: EditorialMeta;
  createdAt: string;
  publishedUrl?: string;
  externalPostId?: string;
  publishedAt?: string;
  publishError?: string;
}

export interface AutomationRunDetail {
  keywordId: string;
  keyword: string;
  status: AutomationResultStatus;
  articleId?: string;
  error?: string;
}

export interface AutomationRun {
  id: string;
  trigger: AutomationTrigger;
  startedAt: string;
  finishedAt?: string;
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  details: AutomationRunDetail[];
}

export interface SystemCapabilities {
  activeProvider: string;
  model: string;
  imageProvider: ImageProvider;
  imagesActive: boolean;
  storageDriver: 'memory' | 'mongodb';
  autopilotEnabled: boolean;
  jsonMode: boolean;
}

export interface PublicSettings {
  wordpress: {
    siteUrl: string;
    username: string;
    defaultStatus: ArticleStatus;
    applicationPassword: string | null;
    hasApplicationPassword: boolean;
  };
  webhook: {
    apiUrl: string;
    authSecret: string | null;
    hasSecret: boolean;
  } | null;
  editorial: EditorialDefaults;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface UpdateSettingsRequest {
  wordpress?: {
    siteUrl?: string;
    username?: string;
    applicationPassword?: string | null;
    defaultStatus?: ArticleStatus;
  };
  webhook?: {
    apiUrl?: string;
    authSecret?: string | null;
  } | null;
  editorial?: Partial<EditorialDefaults>;
}

export interface GenerateArticleRequest {
  keyword: string;
  tone: Tone;
  language: Language;
  wordCount: number;
  siteId?: string;
}

export interface CreateKeywordRequest {
  keyword: string;
  siteId?: string;
  scheduledFor?: string;
  maxAttempts?: number;
}

export interface AutomationRunRequest {
  batchSize?: number;
}

export interface CreateSiteRequest {
  name: string;
  platform: SitePlatform;
  apiUrl: string;
  authSecret?: string;
  defaultTone: Tone;
  language: Language;
  defaultStatus: ArticleStatus;
}

export type UpdateSiteRequest = Partial<Omit<CreateSiteRequest, 'authSecret' | 'language'>> & {
  language?: string;
  /** Omit/empty preserves the secret; null removes it. */
  authSecret?: string | null;
};

export interface PublishArticleRequest {
  siteId: string;
  status?: ArticleStatus;
}

export interface PublishArticleResponse {
  ok: boolean;
  message: string;
  article: Article;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export type ApiStatus = 'checking' | 'online' | 'offline';
export type View = 'generator' | 'keywords' | 'articles' | 'sites' | 'automation' | 'settings';
