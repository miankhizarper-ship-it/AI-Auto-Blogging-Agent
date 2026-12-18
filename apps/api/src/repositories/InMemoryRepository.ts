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
import { DEFAULT_SITE_ID, SETTINGS_ID } from './constants';
import {
  ACTIVE_KEYWORD_STATUSES,
  cleanKeywordText,
  isKeywordDue,
  normalizeKeyword,
  normalizeKeywordText,
} from './keyword';
import type { Repository } from './Repository';
const byNewest = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);
const cloneRun = (run: AutomationRun): AutomationRun => ({
  ...run,
  details: run.details.map((detail) => ({ ...detail })),
});

function cloneSettings(settings: Settings): Settings {
  const wordpress = { ...settings.wordpress };
  if (settings.wordpress.applicationPassword) {
    wordpress.applicationPassword = { ...settings.wordpress.applicationPassword };
  }
  const webhook = settings.webhook ? { ...settings.webhook } : undefined;
  if (webhook && settings.webhook?.authSecret) {
    webhook.authSecret = { ...settings.webhook.authSecret };
  }
  return {
    ...settings,
    wordpress,
    ...(webhook ? { webhook } : {}),
    editorial: { ...settings.editorial },
  };
}

/** Local persistence. Data is intentionally reset when the Worker restarts. */
export class InMemoryRepository implements Repository {
  private readonly sites = new Map<string, Site>();
  private readonly keywords = new Map<string, Keyword>();
  private readonly articles = new Map<string, Article>();
  private readonly automationRuns = new Map<string, AutomationRun>();
  private readonly settings = new Map<string, Settings>();

  async listSites(): Promise<Site[]> {
    return [...this.sites.values()].sort(byNewest);
  }

  async findSite(id: string): Promise<Site | undefined> {
    return this.sites.get(id);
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
    this.sites.set(site.id, site);
    return site;
  }

  async updateSite(id: string, input: UpdateSiteInput): Promise<Site | undefined> {
    const current = this.sites.get(id);
    if (!current) return undefined;
    const updated = { ...current };
    if (input.name !== undefined) updated.name = input.name;
    if (input.platform !== undefined) updated.platform = input.platform;
    if (input.apiUrl !== undefined) updated.apiUrl = input.apiUrl;
    if (input.defaultTone !== undefined) updated.defaultTone = input.defaultTone;
    if (input.language !== undefined) updated.language = input.language;
    if (input.defaultStatus !== undefined) updated.defaultStatus = input.defaultStatus;
    if (input.authSecret === null) delete updated.authSecret;
    else if (input.authSecret) updated.authSecret = input.authSecret;
    this.sites.set(id, updated);
    return updated;
  }

  async deleteSite(id: string): Promise<boolean> {
    return this.sites.delete(id);
  }

  async getOrCreateDefaultSite(): Promise<Site> {
    const existing = this.sites.get(DEFAULT_SITE_ID);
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
    this.sites.set(site.id, site);
    return site;
  }

  async listKeywords(): Promise<Keyword[]> {
    return [...this.keywords.values()].map(normalizeKeyword).sort(byNewest);
  }

  async findKeyword(id: string): Promise<Keyword | undefined> {
    const keyword = this.keywords.get(id);
    return keyword ? normalizeKeyword(keyword) : undefined;
  }

  async findKeywordByText(siteId: string | undefined, keyword: string): Promise<Keyword | undefined> {
    const normalizedKeyword = normalizeKeywordText(keyword);
    const match = [...this.keywords.values()].find((item) =>
      (item.siteId ?? undefined) === siteId && normalizeKeywordText(item.keyword) === normalizedKeyword,
    );
    return match ? normalizeKeyword(match) : undefined;
  }

  async findActiveKeywordByText(siteId: string | undefined, keyword: string): Promise<Keyword | undefined> {
    const normalizedKeyword = normalizeKeywordText(keyword);
    const match = [...this.keywords.values()].find((item) =>
      (item.siteId ?? undefined) === siteId
      && ACTIVE_KEYWORD_STATUSES.includes(item.status)
      && normalizeKeywordText(item.keyword) === normalizedKeyword,
    );
    return match ? normalizeKeyword(match) : undefined;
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
    this.keywords.set(keyword.id, keyword);
    return keyword;
  }

  async updateKeyword(id: string, input: UpdateKeywordInput): Promise<Keyword | undefined> {
    const current = this.keywords.get(id);
    if (!current) return undefined;
    const updated = { ...current };
    if (input.siteId !== undefined) {
      if (input.siteId === null) delete updated.siteId;
      else updated.siteId = input.siteId;
    }
    if (input.status !== undefined) updated.status = input.status;
    if (input.attempts !== undefined) updated.attempts = input.attempts;
    if (input.maxAttempts !== undefined) updated.maxAttempts = input.maxAttempts;
    if (input.scheduledFor !== undefined) {
      if (input.scheduledFor === null) delete updated.scheduledFor;
      else updated.scheduledFor = input.scheduledFor;
    }
    if (input.lastError !== undefined) {
      if (input.lastError === null) delete updated.lastError;
      else updated.lastError = input.lastError;
    }
    if (input.articleId !== undefined) {
      if (input.articleId === null) delete updated.articleId;
      else updated.articleId = input.articleId;
    }
    updated.updatedAt = new Date().toISOString();
    this.keywords.set(id, updated);
    return normalizeKeyword(updated);
  }

  async updateKeywordStatus(id: string, status: KeywordStatus): Promise<Keyword> {
    const keyword = await this.updateKeyword(id, { status });
    if (!keyword) throw new Error(`Keyword not found: ${id}`);
    return keyword;
  }

  async claimNextPendingKeyword(nowIso: string, excludeIds: string[] = []): Promise<Keyword | undefined> {
    // No await occurs between selection and mutation, making this atomic inside
    // the isolate. MongoRepository uses a single findOneAndUpdate operation.
    const keyword = [...this.keywords.values()]
      .map(normalizeKeyword)
      .filter((item) => isKeywordDue(item, nowIso) && !item.articleId && !excludeIds.includes(item.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    if (!keyword) return undefined;
    const claimed: Keyword = {
      ...keyword,
      status: 'generating',
      attempts: keyword.attempts + 1,
      updatedAt: nowIso,
    };
    this.keywords.set(claimed.id, claimed);
    return claimed;
  }

  async retryKeyword(id: string): Promise<Keyword | undefined> {
    const current = this.keywords.get(id);
    if (!current || current.status !== 'failed') return undefined;
    return this.updateKeyword(id, {
      status: 'pending',
      attempts: 0,
      lastError: null,
      scheduledFor: null,
      articleId: null,
    });
  }

  async deleteKeyword(id: string): Promise<boolean> {
    return this.keywords.delete(id);
  }

  async listArticles(): Promise<Article[]> {
    return [...this.articles.values()].sort(byNewest);
  }

  async findArticle(id: string): Promise<Article | undefined> {
    return this.articles.get(id);
  }

  async findArticleByKeywordId(keywordId: string): Promise<Article | undefined> {
    return [...this.articles.values()]
      .filter((article) => article.keywordId === keywordId)
      .sort(byNewest)[0];
  }

  async createArticle(input: CreateArticleInput): Promise<Article> {
    const article: Article = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    this.articles.set(article.id, article);
    return article;
  }

  async updateArticle(id: string, input: UpdateArticleInput): Promise<Article | undefined> {
    const current = this.articles.get(id);
    if (!current) return undefined;
    const updated = { ...current };
    if (input.siteId !== undefined) {
      if (input.siteId === null) delete updated.siteId;
      else updated.siteId = input.siteId;
    }
    if (input.status !== undefined) updated.status = input.status;
    if (input.publishedUrl !== undefined) {
      if (input.publishedUrl === null) delete updated.publishedUrl;
      else updated.publishedUrl = input.publishedUrl;
    }
    if (input.externalPostId !== undefined) {
      if (input.externalPostId === null) delete updated.externalPostId;
      else updated.externalPostId = input.externalPostId;
    }
    if (input.publishedAt !== undefined) {
      if (input.publishedAt === null) delete updated.publishedAt;
      else updated.publishedAt = input.publishedAt;
    }
    if (input.publishError !== undefined) {
      if (input.publishError === null) delete updated.publishError;
      else updated.publishError = input.publishError;
    }
    this.articles.set(id, updated);
    return updated;
  }

  async saveAutomationRun(run: AutomationRun): Promise<AutomationRun> {
    const saved = cloneRun(run);
    this.automationRuns.set(run.id, saved);
    return cloneRun(saved);
  }

  async listAutomationRuns(limit = 20): Promise<AutomationRun[]> {
    return [...this.automationRuns.values()]
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, Math.max(0, Math.min(100, Math.floor(limit))))
      .map(cloneRun);
  }

  async getSettings(): Promise<Settings | undefined> {
    const settings = this.settings.get(SETTINGS_ID);
    return settings ? cloneSettings(settings) : undefined;
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    const saved = cloneSettings({ ...settings, id: SETTINGS_ID });
    this.settings.set(SETTINGS_ID, saved);
    return cloneSettings(saved);
  }
}
