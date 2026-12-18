import { PublishError } from '../../lib/errors';
import type { Article, ArticleStatus, ConnectionTestResult, Site } from '../../types';
import type { PublisherAdapter, PublishResult } from '../publishingTypes';
import {
  asObject,
  basicAuthorization,
  externalId,
  httpError,
  parseResponse,
  publisherFetch,
  publishErrorMessage,
  safeHttpUrl,
  wordpressRestBase,
} from './helpers';

export class WordPressPublisher implements PublisherAdapter {
  readonly platform = 'wordpress' as const;

  private authorization(site: Site): string {
    if (!site.authSecret) {
      throw new PublishError('WordPress credentials are missing. Edit the site and add username:applicationPassword.');
    }
    return basicAuthorization(site.authSecret);
  }

  async publish(article: Article, site: Site, status: ArticleStatus): Promise<PublishResult> {
    const publishedAt = new Date().toISOString();
    const response = await publisherFetch(`${wordpressRestBase(site.apiUrl)}/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: this.authorization(site),
      },
      body: JSON.stringify({
        title: article.title,
        slug: article.slug,
        content: article.contentHtml,
        excerpt: article.metaDescription,
        status,
      }),
    }, 'WordPress');
    const payload = await parseResponse(response);
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new PublishError(`WordPress authentication failed (HTTP ${response.status}). Check the username and application password.`);
      }
      throw httpError('WordPress', response, payload);
    }

    const body = asObject(payload);
    const id = externalId(body.id);
    const url = safeHttpUrl(body.link);
    if (!id || !url) {
      throw new PublishError('WordPress returned an invalid success response without a post ID and URL.');
    }
    return { externalPostId: id, publishedUrl: url, publishedAt };
  }

  async testConnection(site: Site): Promise<ConnectionTestResult> {
    try {
      const response = await publisherFetch(`${wordpressRestBase(site.apiUrl)}/users/me?context=edit`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: this.authorization(site),
        },
      }, 'WordPress', 15_000);
      const payload = await parseResponse(response);
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return { ok: false, message: `WordPress authentication failed (HTTP ${response.status}). Check the username and application password.` };
        }
        return { ok: false, message: httpError('WordPress', response, payload).message };
      }
      return { ok: true, message: 'WordPress authentication succeeded. The REST API is reachable.' };
    } catch (error) {
      return { ok: false, message: publishErrorMessage(error) };
    }
  }
}
