import type { EditorialDefaults, EditorialMeta, EditorialRetrieval } from '@ai-blog/shared';

export type { EditorialDefaults, EditorialMeta } from '@ai-blog/shared';

export const SITE_PLATFORMS = ['webhook', 'wordpress', 'github'] as const;
export const KEYWORD_STATUSES = ['pending', 'generating', 'published', 'failed'] as const;
export const ARTICLE_STATUSES = ['draft', 'published'] as const;
export const TONES = ['Professional', 'Conversational', 'Technical', 'Beginner-Friendly'] as const;
export const IMAGE_PROVIDERS = ['none', 'pexels', 'unsplash'] as const;

export type SitePlatform = (typeof SITE_PLATFORMS)[number];
export type KeywordStatus = (typeof KEYWORD_STATUSES)[number];
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];
export type Tone = (typeof TONES)[number];
export type StorageDriver = 'memory' | 'mongodb';
export type AutomationTrigger = 'cron' | 'manual';
export type ImageProvider = (typeof IMAGE_PROVIDERS)[number];
export type FeaturedImageProvider = Exclude<ImageProvider, 'none'>;

/** Internal persistence entity. Never return this object directly from a route. */
export interface Site {
  id: string;
  name: string;
  platform: SitePlatform;
  apiUrl: string;
  authSecret?: string;
  defaultTone: Tone;
  language: string;
  defaultStatus: ArticleStatus;
  createdAt: string;
}

/** Safe API representation. authSecret is always a fixed mask or null. */
export interface PublicSite extends Omit<Site, 'authSecret'> {
  authSecret: string | null;
  hasSecret: boolean;
}

export interface Keyword {
  id: string;
  /** Optional auto-publishing target. Undefined means local draft only. */
  siteId?: string;
  keyword: string;
  status: KeywordStatus;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  scheduledFor?: string;
  /** Set after autopilot completes a draft/publish; prevents duplicate claims. */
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
  /** Undefined for a local draft created without a publishing target. */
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
  status: 'published' | 'drafted' | 'failed';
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
  /** Pending keywords deferred by a future schedule at the start of the run. */
  skipped: number;
  details: AutomationRunDetail[];
}

export interface AutomationConfig {
  enabled: boolean;
  batchSize: number;
}

/** Read-only, non-secret runtime configuration for health and dashboard badges. */
export interface SystemCapabilities {
  activeProvider: string;
  model: string;
  imageProvider: ImageProvider;
  imagesActive: boolean;
  storageDriver: StorageDriver;
  autopilotEnabled: boolean;
  jsonMode: boolean;
}

export interface EncryptedSecret {
  version: 1;
  algorithm: 'AES-GCM';
  /** Base64-encoded 96-bit initialization vector. */
  iv: string;
  /** Base64-encoded ciphertext with the AES-GCM authentication tag. */
  ciphertext: string;
}

export interface WordPressSettings {
  siteUrl: string;
  username: string;
  applicationPassword?: EncryptedSecret;
  defaultStatus: ArticleStatus;
}

export interface WebhookSettings {
  apiUrl: string;
  authSecret?: EncryptedSecret;
}

/** Internal settings entity. Routes must use PublicSettings instead. */
export interface Settings {
  id: string;
  wordpress: WordPressSettings;
  webhook?: WebhookSettings;
  editorial: EditorialDefaults;
  createdAt: string;
  updatedAt: string;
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

export interface UpdateSettingsInput {
  wordpress?: {
    siteUrl?: string;
    username?: string;
    /** Empty/omitted preserves the secret; null removes it. */
    applicationPassword?: string | null;
    defaultStatus?: ArticleStatus;
  };
  /** Null removes the optional webhook configuration. */
  webhook?: {
    apiUrl?: string;
    authSecret?: string | null;
  } | null;
  editorial?: Partial<EditorialDefaults>;
}

export interface CreateSiteInput {
  name: string;
  platform: SitePlatform;
  apiUrl: string;
  authSecret?: string;
  defaultTone: Tone;
  language: string;
  defaultStatus?: ArticleStatus;
}

export type UpdateSiteInput = Partial<Omit<CreateSiteInput, 'authSecret'>> & {
  authSecret?: string | null;
};

export interface CreateKeywordInput {
  keyword: string;
  siteId?: string;
  scheduledFor?: string;
  maxAttempts?: number;
}

export interface UpdateKeywordInput {
  siteId?: string | null;
  status?: KeywordStatus;
  attempts?: number;
  maxAttempts?: number;
  lastError?: string | null;
  scheduledFor?: string | null;
  articleId?: string | null;
}

export interface GenerateArticleInput {
  keyword: string;
  tone: Tone;
  language: string;
  wordCount: number;
  siteId?: string;
  /** Retrieved editorial guidance; never part of the public generation request schema. */
  editorial?: EditorialRetrieval;
}

export interface GeneratedArticleContent {
  title: string;
  slug: string;
  metaDescription: string;
  contentHtml: string;
  tags: string[];
  faq: FaqItem[];
  editorialMeta?: EditorialMeta;
}

export type CreateArticleInput = Omit<Article, 'id' | 'createdAt'>;

export interface UpdateArticleInput {
  siteId?: string | null;
  status?: ArticleStatus;
  publishedUrl?: string | null;
  externalPostId?: string | null;
  publishedAt?: string | null;
  publishError?: string | null;
}

export interface PublishArticleInput {
  siteId: string;
  status?: ArticleStatus;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export interface Env {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  AI_PROVIDER?: 'groq';
  /** Base64-encoded 32-byte key (or 64 hex characters) for settings AES-GCM. */
  ENCRYPTION_KEY?: string;
  ALLOWED_ORIGINS?: string;
  STORAGE_DRIVER?: StorageDriver;
  MONGODB_URI?: string;
  MONGODB_DATA_API_URL?: string;
  MONGODB_DATA_API_KEY?: string;
  MONGODB_DATABASE?: string;
  MONGODB_DATA_SOURCE?: string;
  AUTOPILOT_ENABLED?: 'true' | 'false';
  AUTOPILOT_BATCH_SIZE?: string;
  CRON_SECRET?: string;
  IMAGE_PROVIDER?: ImageProvider;
  PEXELS_API_KEY?: string;
  UNSPLASH_ACCESS_KEY?: string;
  HYPERDRIVE?: {
    connectionString: string;
  };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}
