import type { Article, ArticleStatus, ConnectionTestResult, Site, SitePlatform } from '../types';

export interface PublishResult {
  externalPostId?: string;
  publishedUrl?: string;
  publishedAt: string;
}

export interface PublisherAdapter {
  readonly platform: SitePlatform;
  publish(article: Article, site: Site, status: ArticleStatus): Promise<PublishResult>;
  testConnection(site: Site): Promise<ConnectionTestResult>;
}
