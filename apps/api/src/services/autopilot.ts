import { AppError } from '../lib/errors';
import type { Repository } from '../repositories/Repository';
import type {
  Article,
  AutomationRun,
  AutomationRunDetail,
  AutomationTrigger,
  Env,
  GeneratedArticleContent,
  GenerateArticleInput,
  Keyword,
  PublishArticleInput,
  Site,
} from '../types';
import { base64Encode } from './adapters/helpers';
import { generateEditorialArticle } from './editorial';
import { fetchFeaturedImage, imageProviderFor } from './images';
import { publishArticle, type PublishWorkflowResult } from './publisher';

export const DEFAULT_AUTOPILOT_BATCH_SIZE = 1;
export const MAX_AUTOPILOT_BATCH_SIZE = 25;

export interface AutopilotDeps {
  repository: Repository;
  env: Env;
  /** Optional adapters make the workflow deterministic in mocked tests. */
  generate?: (input: GenerateArticleInput, env: Env) => Promise<GeneratedArticleContent>;
  publish?: (repository: Repository, articleId: string, input: PublishArticleInput) => Promise<PublishWorkflowResult>;
  now?: () => Date;
}

export interface AutopilotBatchOptions {
  trigger: AutomationTrigger;
  batchSize?: number;
}

function batchSize(value: number | string | undefined): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return DEFAULT_AUTOPILOT_BATCH_SIZE;
  return Math.max(DEFAULT_AUTOPILOT_BATCH_SIZE, Math.min(MAX_AUTOPILOT_BATCH_SIZE, Math.floor(parsed)));
}

function errorText(error: unknown): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'The autopilot step failed unexpectedly. Please try again.';
}

/** Redact credentials before an error is persisted or returned in run history. */
export function redactAutopilotError(error: unknown, secrets: Array<string | undefined>): string {
  let message = errorText(error).slice(0, 1_000);
  for (const secret of secrets) {
    if (!secret) continue;
    for (const candidate of new Set([secret, base64Encode(secret)])) {
      if (candidate) message = message.split(candidate).join('[redacted]');
    }
  }
  // Also cover common authorization formats if an upstream includes them.
  message = message
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9+/_=.:-]+/gi, '$1 [redacted]')
    .replace(/((?:api[_-]?key|token|password|secret)\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]');
  return message.slice(0, 1_000);
}

function secretsFor(env: Env, site?: Site): Array<string | undefined> {
  return [
    env.GROQ_API_KEY,
    env.CRON_SECRET,
    env.ENCRYPTION_KEY,
    env.MONGODB_DATA_API_KEY,
    env.MONGODB_URI,
    env.PEXELS_API_KEY,
    env.UNSPLASH_ACCESS_KEY,
    env.HYPERDRIVE?.connectionString,
    site?.authSecret,
  ];
}

function publicError(error: unknown, env: Env, site?: Site): string {
  return redactAutopilotError(error, secretsFor(env, site));
}

async function findSite(repository: Repository, keyword: Keyword): Promise<Site | undefined> {
  if (!keyword.siteId) return undefined;
  const site = await repository.findSite(keyword.siteId);
  if (!site) {
    throw new AppError(404, 'SITE_NOT_FOUND', 'The linked target site no longer exists. Add a new queue item with a valid target.');
  }
  return site;
}

async function generateArticle(
  deps: AutopilotDeps,
  keyword: Keyword,
  site: Site | undefined,
  runId: string,
  rotationOffset: number,
): Promise<GeneratedArticleContent> {
  return generateEditorialArticle(deps.repository, deps.env, {
    keyword: keyword.keyword,
    ...(site ? {
      siteId: site.id,
      tone: site.defaultTone,
      language: site.language,
    } : {}),
  }, {
    generate: deps.generate,
    runId,
    rotationOffset,
  });
}

async function saveDraft(
  deps: AutopilotDeps,
  keyword: Keyword,
  site: Site | undefined,
  runId: string,
  rotationOffset: number,
): Promise<{ article: Article; created: boolean }> {
  const existing = await deps.repository.findArticleByKeywordId(keyword.id);
  if (existing) return { article: existing, created: false };
  const generated = await generateArticle(deps, keyword, site, runId, rotationOffset);
  // Image sourcing is optional enrichment, never a generation prerequisite.
  const featuredImage = imageProviderFor(deps.env) === 'none'
    ? undefined
    : await fetchFeaturedImage(keyword.keyword, deps.env);
  const article = await deps.repository.createArticle({
    ...generated,
    ...(site ? { siteId: site.id } : {}),
    ...(featuredImage ? { featuredImage } : {}),
    keywordId: keyword.id,
    status: 'draft',
  });
  return { article, created: true };
}

async function failKeyword(
  deps: AutopilotDeps,
  keyword: Keyword,
  error: unknown,
  site: Site | undefined,
  articleId: string | undefined,
): Promise<AutomationRunDetail> {
  const message = publicError(error, deps.env, site);
  const exhausted = keyword.attempts >= keyword.maxAttempts;
  await deps.repository.updateKeyword(keyword.id, {
    status: exhausted ? 'failed' : 'pending',
    lastError: message,
    // A failed publishing attempt must remain claimable so its saved draft can
    // be reused. Do not set the completion marker on this path.
    articleId: null,
  });
  return {
    keywordId: keyword.id,
    keyword: keyword.keyword,
    status: 'failed',
    ...(articleId ? { articleId } : {}),
    error: message,
  };
}

/**
 * Process a bounded number of due keywords sequentially. Each claim is atomic
 * in the repository; a failed item is excluded for the rest of this batch so a
 * retry happens on a later manual/cron run rather than in a tight loop.
 */
export async function runAutopilotBatch(
  deps: AutopilotDeps,
  options: AutopilotBatchOptions,
): Promise<AutomationRun> {
  const startedAt = (deps.now?.() ?? new Date()).toISOString();
  const limit = batchSize(options.batchSize ?? deps.env.AUTOPILOT_BATCH_SIZE);
  const run: AutomationRun = {
    id: crypto.randomUUID(),
    trigger: options.trigger,
    startedAt,
    processed: 0,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    details: [],
  };
  const attemptedIds = new Set<string>();
  let editorialRotationOffset = 0;
  const publish = deps.publish ?? publishArticle;

  // Count future items once at the beginning. Items beyond the batch limit are
  // intentionally not called skipped: they remain eligible for the next run.
  const pending = await deps.repository.listKeywords();
  const nowMs = Date.parse(startedAt);
  run.skipped = pending.filter((keyword) => {
    if (keyword.status !== 'pending' || keyword.articleId) return false;
    if (keyword.attempts >= keyword.maxAttempts) return false;
    if (!keyword.scheduledFor) return false;
    const scheduledMs = Date.parse(keyword.scheduledFor);
    return Number.isFinite(scheduledMs) && scheduledMs > nowMs;
  }).length;

  while (run.processed < limit) {
    const keyword = await deps.repository.claimNextPendingKeyword(startedAt, [...attemptedIds]);
    if (!keyword) break;
    attemptedIds.add(keyword.id);
    run.processed += 1;
    let site: Site | undefined;
    let articleId: string | undefined;

    try {
      site = await findSite(deps.repository, keyword);
      const saved = await saveDraft(deps, keyword, site, run.id, editorialRotationOffset);
      const article = saved.article;
      if (saved.created) editorialRotationOffset += 1;
      articleId = article.id;

      if (!site) {
        // No target means local draft only; never fall back to the legacy
        // default site for an autopilot publishing decision.
        await deps.repository.updateKeyword(keyword.id, {
          status: 'pending',
          lastError: null,
          articleId: article.id,
        });
        run.succeeded += 1;
        run.details.push({
          keywordId: keyword.id,
          keyword: keyword.keyword,
          status: 'drafted',
          articleId: article.id,
        });
        continue;
      }

      const result = await publish(deps.repository, article.id, {
        siteId: site.id,
        status: site.defaultStatus ?? 'draft',
      });
      articleId = result.article.id;
      if (!result.ok) throw new AppError(502, 'PUBLISH_FAILED', result.message);

      const published = result.article.status === 'published';
      await deps.repository.updateKeyword(keyword.id, {
        status: published ? 'published' : 'pending',
        lastError: null,
        articleId: article.id,
      });
      run.succeeded += 1;
      run.details.push({
        keywordId: keyword.id,
        keyword: keyword.keyword,
        status: published ? 'published' : 'drafted',
        articleId: article.id,
      });
    } catch (error) {
      const detail = await failKeyword(deps, keyword, error, site, articleId);
      run.failed += 1;
      run.details.push(detail);
    }
  }

  run.finishedAt = (deps.now?.() ?? new Date()).toISOString();
  return deps.repository.saveAutomationRun(run);
}
