import { AppError } from '../lib/errors';
import type {
  Article,
  AutomationRun,
  CreateArticleInput,
  CreateKeywordInput,
  CreateSiteInput,
  Keyword,
  KeywordStatus,
  Settings,
  Site,
  UpdateArticleInput,
  UpdateKeywordInput,
  UpdateSiteInput,
} from '../types';
import { DEFAULT_MONGODB_DATABASE, DEFAULT_SITE_ID, SETTINGS_ID } from './constants';
import { DataApiCollection } from './mongo/DataApiCollection';
import { MongoDriverConnection } from './mongo/DriverCollection';
import type { MongoClientFactory } from './mongo/DriverCollection';
import type { MongoCollection, MongoDocument } from './mongo/MongoCollection';
import {
  ACTIVE_KEYWORD_STATUSES,
  cleanKeywordText,
  normalizeKeyword,
  normalizeKeywordText,
} from './keyword';
import type { Repository } from './Repository';

export interface MongoRepositoryOptions {
  uri?: string;
  dataApiUrl?: string;
  dataApiKey?: string;
  dataSource?: string;
  database?: string;
  /** Injectable for tests; defaults to the Worker/Node global fetch. */
  fetch?: typeof fetch;
  /** Internal deadline controls; production defaults are 5s connect/8s operation. */
  connectTimeoutMs?: number;
  operationTimeoutMs?: number;
  /** Injectable official-driver client for connection timeout tests. */
  driverClientFactory?: MongoClientFactory;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Match legacy casing and whitespace without storing a second normalized field. */
function keywordTextFilter(value: string): MongoDocument {
  const words = normalizeKeywordText(value).split(' ').map(escapeRegExp);
  return {
    $regex: `^\\s*${words.join('\\s+')}\\s*$`,
    $options: 'i',
  };
}

/** MongoDB persistence shared by the Atlas Data API and official driver. */
export class MongoRepository implements Repository {
  private readonly sites: MongoCollection<Site>;
  private readonly keywords: MongoCollection<Keyword>;
  private readonly articles: MongoCollection<Article>;
  private readonly automationRuns: MongoCollection<AutomationRun>;
  private readonly settings: MongoCollection<Settings>;

  constructor(options: MongoRepositoryOptions) {
    const dataApiUrl = options.dataApiUrl?.trim();
    const dataApiKey = options.dataApiKey?.trim();
    const uri = options.uri?.trim();
    const database = options.database?.trim() || DEFAULT_MONGODB_DATABASE;
    const hasPartialDataApiConfig = Boolean(dataApiUrl || dataApiKey) && !(dataApiUrl && dataApiKey);

    if (hasPartialDataApiConfig) {
      throw new AppError(
        503,
        'MONGODB_DATA_API_NOT_CONFIGURED',
        'Both MONGODB_DATA_API_URL and MONGODB_DATA_API_KEY are required for Data API storage.',
      );
    }

    let collectionOptions: ConstructorParameters<typeof DataApiCollection>[1] | undefined;
    let connection: MongoDriverConnection | undefined;
    if (dataApiUrl && dataApiKey) {
      collectionOptions = {
        baseUrl: dataApiUrl,
        apiKey: dataApiKey,
        dataSource: options.dataSource?.trim() || 'Cluster0',
        database,
        fetch: options.fetch ?? fetch,
        timeoutMs: options.operationTimeoutMs,
      };
    } else if (uri) {
      connection = new MongoDriverConnection(uri, database, {
        connectTimeoutMs: options.connectTimeoutMs,
        operationTimeoutMs: options.operationTimeoutMs,
        clientFactory: options.driverClientFactory,
      });
    } else {
      throw new AppError(
        503,
        'MONGODB_NOT_CONFIGURED',
        'STORAGE_DRIVER=mongodb requires MONGODB_URI, a Hyperdrive binding, or both MONGODB_DATA_API_URL and MONGODB_DATA_API_KEY.',
      );
    }

    this.sites = collectionOptions
      ? new DataApiCollection<Site>('sites', collectionOptions)
      : connection!.collection<Site>('sites');
    this.keywords = collectionOptions
      ? new DataApiCollection<Keyword>('keywords', collectionOptions)
      : connection!.collection<Keyword>('keywords');
    this.articles = collectionOptions
      ? new DataApiCollection<Article>('articles', collectionOptions)
      : connection!.collection<Article>('articles');
    this.automationRuns = collectionOptions
      ? new DataApiCollection<AutomationRun>('automationRuns', collectionOptions)
      : connection!.collection<AutomationRun>('automationRuns');
    this.settings = collectionOptions
      ? new DataApiCollection<Settings>('settings', collectionOptions)
      : connection!.collection<Settings>('settings');
  }

  listSites(): Promise<Site[]> {
    return this.sites.find();
  }

  findSite(id: string): Promise<Site | undefined> {
    return this.sites.findOne({ id });
  }

  async createSite(input: CreateSiteInput): Promise<Site> {
    const site: Site = {
      id: crypto.randomUUID(),
      name: input.name,
      platform: input.platform,
      apiUrl: input.apiUrl,
      ...(input.authSecret ? { authSecret: input.authSecret } : {}),
      defaultTone: input.defaultTone,
      language: input.language,
      defaultStatus: input.defaultStatus ?? 'draft',
      createdAt: new Date().toISOString(),
    };
    return this.sites.insert(site);
  }

  updateSite(id: string, input: UpdateSiteInput): Promise<Site | undefined> {
    const set: MongoDocument = {};
    const unset: string[] = [];
    if (input.name !== undefined) set.name = input.name;
    if (input.platform !== undefined) set.platform = input.platform;
    if (input.apiUrl !== undefined) set.apiUrl = input.apiUrl;
    if (input.defaultTone !== undefined) set.defaultTone = input.defaultTone;
    if (input.language !== undefined) set.language = input.language;
    if (input.defaultStatus !== undefined) set.defaultStatus = input.defaultStatus;
    if (input.authSecret === null) unset.push('authSecret');
    else if (input.authSecret) set.authSecret = input.authSecret;
    return this.sites.update(id, set, unset);
  }

  deleteSite(id: string): Promise<boolean> {
    return this.sites.delete(id);
  }

  async getOrCreateDefaultSite(): Promise<Site> {
    const existing = await this.findSite(DEFAULT_SITE_ID);
    if (existing) return existing;
    const site: Site = {
      id: DEFAULT_SITE_ID,
      name: 'Default Site',
      platform: 'wordpress',
      apiUrl: 'https://example.com',
      defaultTone: 'Professional',
      language: 'English',
      defaultStatus: 'draft',
      createdAt: new Date().toISOString(),
    };
    try {
      return await this.sites.insert(site);
    } catch {
      const concurrent = await this.findSite(DEFAULT_SITE_ID);
      if (concurrent) return concurrent;
      throw new AppError(503, 'MONGODB_WRITE_FAILED', 'Could not create the default site. Please try again.');
    }
  }

  async listKeywords(): Promise<Keyword[]> {
    return (await this.keywords.find()).map(normalizeKeyword);
  }

  async findKeyword(id: string): Promise<Keyword | undefined> {
    const keyword = await this.keywords.findOne({ id });
    return keyword ? normalizeKeyword(keyword) : undefined;
  }

  async findKeywordByText(siteId: string | undefined, keyword: string): Promise<Keyword | undefined> {
    const found = await this.keywords.findOne({
      // null also matches legacy documents with an explicit null target.
      ...(siteId ? { siteId } : { siteId: null }),
      keyword: keywordTextFilter(keyword),
    });
    return found ? normalizeKeyword(found) : undefined;
  }

  async findActiveKeywordByText(siteId: string | undefined, keyword: string): Promise<Keyword | undefined> {
    const found = await this.keywords.findOne({
      ...(siteId ? { siteId } : { siteId: null }),
      status: { $in: [...ACTIVE_KEYWORD_STATUSES] },
      keyword: keywordTextFilter(keyword),
    });
    return found ? normalizeKeyword(found) : undefined;
  }

  async createKeyword(input: CreateKeywordInput): Promise<Keyword> {
    const createdAt = new Date().toISOString();
    const keyword: Keyword = {
      id: crypto.randomUUID(),
      ...(input.siteId ? { siteId: input.siteId } : {}),
      keyword: cleanKeywordText(input.keyword),
      status: 'pending',
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 3,
      ...(input.scheduledFor ? { scheduledFor: input.scheduledFor } : {}),
      createdAt,
      updatedAt: createdAt,
    };
    return this.keywords.insert(keyword);
  }

  updateKeyword(id: string, input: UpdateKeywordInput): Promise<Keyword | undefined> {
    const set: MongoDocument = { updatedAt: new Date().toISOString() };
    const unset: string[] = [];
    if (input.siteId !== undefined) this.applyOptionalField(set, unset, 'siteId', input.siteId);
    if (input.status !== undefined) set.status = input.status;
    if (input.attempts !== undefined) set.attempts = input.attempts;
    if (input.maxAttempts !== undefined) set.maxAttempts = input.maxAttempts;
    if (input.scheduledFor !== undefined) this.applyOptionalField(set, unset, 'scheduledFor', input.scheduledFor);
    if (input.lastError !== undefined) this.applyOptionalField(set, unset, 'lastError', input.lastError);
    if (input.articleId !== undefined) this.applyOptionalField(set, unset, 'articleId', input.articleId);
    return this.keywords.update(id, set, unset).then((keyword) => keyword ? normalizeKeyword(keyword) : undefined);
  }

  async updateKeywordStatus(id: string, status: KeywordStatus): Promise<Keyword> {
    const keyword = await this.updateKeyword(id, { status });
    if (!keyword) throw new Error(`Keyword not found: ${id}`);
    return keyword;
  }

  async claimNextPendingKeyword(nowIso: string, excludeIds: string[] = []): Promise<Keyword | undefined> {
    // A single findOneAndUpdate is the compare-and-set operation. The attempt
    // predicate and due-date predicate are evaluated by MongoDB itself, so two
    // Workers cannot claim the same pending document.
    const claimed = await this.keywords.findOneAndUpdate({
      status: 'pending',
      articleId: null,
      ...(excludeIds.length ? { id: { $nin: excludeIds } } : {}),
      $expr: { $lt: [{ $ifNull: ['$attempts', 0] }, { $ifNull: ['$maxAttempts', 3] }] },
      $or: [
        { scheduledFor: { $exists: false } },
        { scheduledFor: null },
        { scheduledFor: { $lte: nowIso } },
      ],
    }, {
      $set: { status: 'generating', updatedAt: nowIso },
      $inc: { attempts: 1 },
    }, { sort: { createdAt: 1 } });
    return claimed ? normalizeKeyword(claimed) : undefined;
  }

  async retryKeyword(id: string): Promise<Keyword | undefined> {
    const keyword = await this.keywords.findOneAndUpdate({ id, status: 'failed' }, {
      $set: { status: 'pending', attempts: 0, updatedAt: new Date().toISOString() },
      $unset: { lastError: '', scheduledFor: '', articleId: '' },
    });
    return keyword ? normalizeKeyword(keyword) : undefined;
  }

  deleteKeyword(id: string): Promise<boolean> {
    return this.keywords.delete(id);
  }

  listArticles(): Promise<Article[]> {
    return this.articles.find();
  }

  findArticle(id: string): Promise<Article | undefined> {
    return this.articles.findOne({ id });
  }

  async findArticleByKeywordId(keywordId: string): Promise<Article | undefined> {
    return (await this.articles.find({ keywordId }, { sort: { createdAt: -1 }, limit: 1 }))[0];
  }

  async createArticle(input: CreateArticleInput): Promise<Article> {
    const article: Article = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    return this.articles.insert(article);
  }

  updateArticle(id: string, input: UpdateArticleInput): Promise<Article | undefined> {
    const set: MongoDocument = {};
    const unset: string[] = [];
    if (input.siteId !== undefined) this.applyOptionalField(set, unset, 'siteId', input.siteId);
    if (input.status !== undefined) set.status = input.status;
    this.applyOptionalField(set, unset, 'publishedUrl', input.publishedUrl);
    this.applyOptionalField(set, unset, 'externalPostId', input.externalPostId);
    this.applyOptionalField(set, unset, 'publishedAt', input.publishedAt);
    this.applyOptionalField(set, unset, 'publishError', input.publishError);
    return this.articles.update(id, set, unset);
  }

  async saveAutomationRun(run: AutomationRun): Promise<AutomationRun> {
    await this.automationRuns.insert(run);
    return run;
  }

  async listAutomationRuns(limit = 20): Promise<AutomationRun[]> {
    const safeLimit = Math.max(0, Math.min(100, Math.floor(limit)));
    if (safeLimit === 0) return [];
    return this.automationRuns.find({}, { sort: { startedAt: -1 }, limit: safeLimit });
  }

  getSettings(): Promise<Settings | undefined> {
    return this.settings.findOne({ id: SETTINGS_ID });
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    const saved = await this.settings.findOneAndUpdate(
      { id: SETTINGS_ID },
      { $set: { ...settings, id: SETTINGS_ID } },
      { upsert: true },
    );
    if (saved) return saved;
    const existing = await this.getSettings();
    if (existing) return existing;
    throw new AppError(503, 'SETTINGS_WRITE_FAILED', 'Could not save settings. Please try again.');
  }

  private applyOptionalField(
    set: MongoDocument,
    unset: string[],
    field: 'siteId' | 'scheduledFor' | 'lastError' | 'articleId' | 'publishedUrl' | 'externalPostId' | 'publishedAt' | 'publishError',
    value: string | null | undefined,
  ): void {
    if (value === undefined) return;
    if (value === null) unset.push(field);
    else set[field] = value;
  }
}
