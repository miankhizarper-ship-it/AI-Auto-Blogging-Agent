import { AppError } from '../lib/errors';
import type { Repository } from '../repositories/Repository';
import type {
  Article,
  ConnectionTestResult,
  PublishArticleInput,
  SitePlatform,
} from '../types';
import { WebhookPublisher } from './adapters/WebhookPublisher';
import { WordPressPublisher } from './adapters/WordPressPublisher';
import { base64Encode, publishErrorMessage } from './adapters/helpers';
import type { PublisherAdapter, PublishResult } from './publishingTypes';

export type { PublisherAdapter, PublishResult } from './publishingTypes';

export type PublishWorkflowResult =
  | { ok: true; article: Article; message: string }
  | { ok: false; article: Article; message: string };

const adapters: Partial<Record<SitePlatform, PublisherAdapter>> = {
  webhook: new WebhookPublisher(),
  wordpress: new WordPressPublisher(),
};

function redactSecrets(message: string, secret: string | undefined): string {
  if (!secret) return message;
  let safeMessage = message;
  for (const candidate of new Set([secret, base64Encode(secret)])) {
    safeMessage = safeMessage.split(candidate).join('[redacted]');
  }
  return safeMessage;
}

export function getPublisherAdapter(platform: SitePlatform): PublisherAdapter {
  const adapter = adapters[platform];
  if (!adapter) {
    throw new AppError(
      400,
      'PUBLISHER_UNSUPPORTED',
      `The ${platform} platform does not have a publishing adapter yet. Use Webhook or WordPress.`,
    );
  }
  return adapter;
}

export async function testSiteConnection(
  repository: Repository,
  siteId: string,
): Promise<ConnectionTestResult> {
  const site = await repository.findSite(siteId);
  if (!site) throw new AppError(404, 'SITE_NOT_FOUND', 'The requested site could not be found.');
  const result = await getPublisherAdapter(site.platform).testConnection(site);
  return { ...result, message: redactSecrets(result.message, site.authSecret) };
}

export async function publishArticle(
  repository: Repository,
  articleId: string,
  input: PublishArticleInput,
): Promise<PublishWorkflowResult> {
  const article = await repository.findArticle(articleId);
  if (!article) throw new AppError(404, 'ARTICLE_NOT_FOUND', 'The requested article could not be found.');
  const site = await repository.findSite(input.siteId);
  if (!site) throw new AppError(404, 'SITE_NOT_FOUND', 'The selected publishing site could not be found.');
  const status = input.status ?? site.defaultStatus ?? 'draft';
  const adapter = getPublisherAdapter(site.platform);

  let result: PublishResult;
  try {
    result = await adapter.publish(article, site, status);
  } catch (error) {
    const message = redactSecrets(publishErrorMessage(error), site.authSecret);
    const updated = await repository.updateArticle(article.id, { publishError: message });
    if (!updated) throw new AppError(404, 'ARTICLE_NOT_FOUND', 'The article disappeared while publishing.');
    return { ok: false, article: updated, message };
  }

  const updated = await repository.updateArticle(article.id, {
    siteId: site.id,
    status,
    publishedUrl: result.publishedUrl ?? null,
    externalPostId: result.externalPostId ?? null,
    publishedAt: status === 'published' ? result.publishedAt : null,
    publishError: null,
  });
  if (!updated) throw new AppError(404, 'ARTICLE_NOT_FOUND', 'The article disappeared while publishing.');
  await repository.updateKeyword(article.keywordId, {
    status: status === 'published' ? 'published' : 'pending',
    articleId: article.id,
    lastError: null,
  });

  return {
    ok: true,
    article: updated,
    message: status === 'published' ? 'Article published successfully.' : 'Remote draft saved successfully.',
  };
}
