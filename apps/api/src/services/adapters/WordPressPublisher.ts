import { PublishError } from '../../lib/errors';
import type { Article, ArticleStatus, ConnectionTestResult, Site } from '../../types';
import type { PublisherAdapter, PublishResult } from '../publishingTypes';
import {
  asObject,
  basicAuthorization,
  externalId,
  httpError,
  parseResponse,
  parseResponseText,
  publisherFetch,
  publishErrorMessage,
  safeHttpUrl,
  wordpressRestBase,
} from './helpers';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const POST_TO_GET_REDIRECT_STATUSES = new Set([301, 302, 303]);

function responseDiagnostics(
  response: Response,
  contentType: string | null,
  rawBody: string,
): string {
  const finalUrl = response.url || '(unavailable)';
  const bodyPreview = rawBody.slice(0, 300) || '(empty)';
  return `HTTP ${response.status}; final URL: ${finalUrl}; content-type: ${contentType || '(missing)'}; raw body (first 300 chars): ${bodyPreview}`;
}

function redirectError(
  response: Response,
  contentType: string | null,
  rawBody: string,
): PublishError {
  const location = response.headers.get('location');
  const methodWarning = POST_TO_GET_REDIRECT_STATUSES.has(response.status)
    ? ' Automatic redirect following is disabled because 301/302/303 responses can turn a POST into a GET.'
    : ' Automatic redirect following is disabled.';
  return new PublishError(
    `WordPress redirected the posts POST.${methodWarning}${location ? ` Location: ${location}.` : ' No Location header was returned.'} Diagnostics: ${responseDiagnostics(response, contentType, rawBody)}`,
  );
}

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
    const endpoint = `${wordpressRestBase(site.apiUrl)}/posts`;
    const response = await publisherFetch(endpoint, {
      method: 'POST',
      // Do not let a login/canonicalization redirect silently turn this POST
      // into a GET. The response below tells the operator where to fix the URL.
      redirect: 'manual',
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
    const contentType = response.headers.get('content-type');
    const rawBody = await response.text();
    const payload = parseResponseText(rawBody);

    if (response.redirected) {
      console.warn(`[wordpress] Publish POST followed a redirect to ${response.url || '(unavailable)'}; automatic redirects can turn a POST into a GET. Use the canonical WordPress URL.`);
    }
    if (REDIRECT_STATUSES.has(response.status)) {
      throw redirectError(response, contentType, rawBody);
    }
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
      throw new PublishError(`WordPress returned an invalid success response without a post ID and URL. Diagnostics: ${responseDiagnostics(response, contentType, rawBody)}`);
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
