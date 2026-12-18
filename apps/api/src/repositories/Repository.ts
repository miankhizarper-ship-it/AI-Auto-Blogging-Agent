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

/** Storage-independent contract shared by memory and both MongoDB gateways. */
export interface Repository {
  listSites(): Promise<Site[]>;
  findSite(id: string): Promise<Site | undefined>;
  createSite(input: CreateSiteInput): Promise<Site>;
  updateSite(id: string, input: UpdateSiteInput): Promise<Site | undefined>;
  deleteSite(id: string): Promise<boolean>;
  getOrCreateDefaultSite(): Promise<Site>;

  listKeywords(): Promise<Keyword[]>;
  findKeyword(id: string): Promise<Keyword | undefined>;
  findKeywordByText(siteId: string | undefined, keyword: string): Promise<Keyword | undefined>;
  /** Active-only normalized duplicate lookup for queue creation. */
  findActiveKeywordByText(siteId: string | undefined, keyword: string): Promise<Keyword | undefined>;
  createKeyword(input: CreateKeywordInput): Promise<Keyword>;
  updateKeyword(id: string, input: UpdateKeywordInput): Promise<Keyword | undefined>;
  updateKeywordStatus(id: string, status: KeywordStatus): Promise<Keyword>;
  /** Atomically claims one due keyword and increments its attempt counter. */
  claimNextPendingKeyword(nowIso: string, excludeIds?: string[]): Promise<Keyword | undefined>;
  retryKeyword(id: string): Promise<Keyword | undefined>;
  deleteKeyword(id: string): Promise<boolean>;

  listArticles(): Promise<Article[]>;
  findArticle(id: string): Promise<Article | undefined>;
  findArticleByKeywordId(keywordId: string): Promise<Article | undefined>;
  createArticle(input: CreateArticleInput): Promise<Article>;
  updateArticle(id: string, input: UpdateArticleInput): Promise<Article | undefined>;

  saveAutomationRun(run: AutomationRun): Promise<AutomationRun>;
  listAutomationRuns(limit?: number): Promise<AutomationRun[]>;

  /** Internal settings include ciphertext; never expose them directly from a route. */
  getSettings(): Promise<Settings | undefined>;
  saveSettings(settings: Settings): Promise<Settings>;
}
