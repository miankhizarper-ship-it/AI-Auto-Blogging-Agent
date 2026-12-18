import type { Article, ArticleStatus, ConnectionTestResult, Site } from '../../types';
import type { PublisherAdapter, PublishResult } from '../publishingTypes';
import {
  asObject,
  externalId,
  httpError,
  parseResponse,
  publisherFetch,
  publishErrorMessage,
  safeHttpUrl,
} from './helpers';

export class WebhookPublisher implements PublisherAdapter {
  readonly platform = 'webhook' as const;

  private headers(site: Site, test = false): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(site.authSecret ? { 'X-AutoBlog-Secret': site.authSecret } : {}),
      ...(test ? { 'X-AutoBlog-Test': 'true' } : {}),
    };
  }

  async publish(article: Article, site: Site, status: ArticleStatus): Promise<PublishResult> {
    const publishedAt = new Date().toISOString();
    const response = await publisherFetch(site.apiUrl, {
      method: 'POST',
      headers: this.headers(site),
      body: JSON.stringify({
        id: article.id,
        title: article.title,
        slug: article.slug,
        metaDescription: article.metaDescription,
        contentHtml: article.contentHtml,
        faq: article.faq,
        tags: article.tags,
        ...(article.featuredImage ? { featuredImage: article.featuredImage } : {}),
        status,
        publishedAt,
      }),
    }, 'the webhook');
    const payload = await parseResponse(response);
    if (!response.ok) throw httpError('Webhook', response, payload);

    const body = asObject(payload);
    const nested = asObject(body.data);
    return {
      publishedAt,
      publishedUrl: safeHttpUrl(body.url ?? nested.url),
      externalPostId: externalId(body.id ?? nested.id),
    };
  }

  async testConnection(site: Site): Promise<ConnectionTestResult> {
    try {
      const response = await publisherFetch(site.apiUrl, {
        method: 'POST',
        headers: this.headers(site, true),
        body: JSON.stringify({ test: true, message: 'AutoBlog AI connectivity check' }),
      }, 'the webhook', 15_000);
      const payload = await parseResponse(response);
      if (!response.ok) return { ok: false, message: httpError('Webhook', response, payload).message };
      return { ok: true, message: `Webhook accepted the connectivity check (HTTP ${response.status}).` };
    } catch (error) {
      return { ok: false, message: publishErrorMessage(error) };
    }
  }
}
