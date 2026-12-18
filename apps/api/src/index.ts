import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import type { ZodTypeAny } from 'zod';
import { AppError, PublishError, StorageError } from './lib/errors';
import { assertGroqConfigured } from './lib/groq';
import { runtimeCapabilities } from './lib/runtime';
import { toPublicSite } from './lib/sites';
import { createRepository } from './repositories/repositoryFactory';
import { DEFAULT_SITE_ID } from './repositories/constants';
import type { Repository } from './repositories/Repository';
import { runAutopilotBatch } from './services/autopilot';
import { generateEditorialArticle } from './services/editorial';
import { fetchFeaturedImage, imageProviderFor } from './services/images';
import { publishArticle, testSiteConnection } from './services/publisher';
import { getPublicSettings, testWordPressSettings, updateSettings } from './services/settings';
import type { Env, GenerateArticleInput, Site, UpdateSettingsInput, UpdateSiteInput } from './types';
import {
  automationRunSchema,
  automationRunsQuerySchema,
  createKeywordSchema,
  createSiteSchema,
  generateArticleSchema,
  publishArticleSchema,
  updateSettingsSchema,
  updateSiteSchema,
} from './validation';

const LOCAL_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

function resolveAllowedOrigin(origin: string, env: Env): string {
  if (!origin) return '';
  const configured = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const isPreviewOrigin = /^https:\/\/[a-z0-9-]+\.e2b\.app$/i.test(origin);
  return LOCAL_ORIGINS.has(origin) || configured.includes(origin) || isPreviewOrigin ? origin : '';
}

function attachCors(request: Request, env: Env, response: Response): Response {
  const origin = resolveAllowedOrigin(request.headers.get('origin') ?? '', env);
  if (origin) response.headers.set('Access-Control-Allow-Origin', origin);
  const vary = (response.headers.get('Vary') ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase());
  if (!vary.includes('origin')) response.headers.append('Vary', 'Origin');
  return response;
}

type AppEnvironment = {
  Bindings: Env;
  Variables: { repository: Repository };
};

type RepositoryCache = Map<string, Repository>;

async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Request body must contain valid JSON.');
  }
}

async function readOptionalJson(c: { req: { text: () => Promise<string> } }): Promise<unknown> {
  const text = await c.req.text();
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Request body must contain valid JSON.');
  }
}

function validate<S extends ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join('.');
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `${path ? `${path}: ` : ''}${issue?.message ?? 'Invalid request body.'}`,
    );
  }
  return result.data;
}

async function resolveSite(repository: Repository, siteId: string | undefined): Promise<Site> {
  if (!siteId) return repository.getOrCreateDefaultSite();
  const site = await repository.findSite(siteId);
  if (!site) throw new AppError(404, 'SITE_NOT_FOUND', `No site exists with id "${siteId}".`);
  return site;
}

function repositoryFor(env: Env, cache: RepositoryCache): Repository {
  const driver = env.STORAGE_DRIVER ?? 'memory';
  // Include the connection identity in the key so tests or runtime env changes
  // cannot accidentally reuse a repository for a different database.
  const identity = driver === 'mongodb'
    ? [driver, env.MONGODB_DATABASE, env.MONGODB_DATA_API_URL, env.MONGODB_DATA_SOURCE, env.MONGODB_URI, env.HYPERDRIVE?.connectionString].join('|')
    : driver;
  let repository = cache.get(identity);
  if (!repository) {
    repository = createRepository(env);
    cache.set(identity, repository);
  }
  return repository;
}

function safeEqual(received: string, expected: string): boolean {
  // Web Crypto is available in Workers and current Node releases. Hashing
  // avoids a length-based early return and keeps the comparison constant-time.
  const encoder = new TextEncoder();
  const a = encoder.encode(received);
  const b = encoder.encode(expected);
  const length = Math.max(a.length, b.length, 1);
  let difference = a.length === b.length ? 0 : 1;
  for (let index = 0; index < length; index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

function assertCronSecret(c: { env: Env; req: { header: (name: string) => string | undefined } }): void {
  const expected = c.env.CRON_SECRET?.trim();
  if (!expected) return;
  const received = c.req.header('X-Cron-Secret') ?? '';
  if (!safeEqual(received, expected)) {
    throw new AppError(401, 'CRON_SECRET_INVALID', 'A valid X-Cron-Secret header is required.');
  }
}

export function createApp(providedRepository?: Repository, sharedCache?: RepositoryCache) {
  const app = new Hono<AppEnvironment>();
  const repositoryCache = sharedCache ?? new Map<string, Repository>();

  app.use('/api/*', async (c, next) => {
    try {
      await next();
    } finally {
      c.header('X-Content-Type-Options', 'nosniff');
      c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
      c.header('Cache-Control', 'no-store');
      // Hono can replace c.res while handling an error. Attach CORS to the
      // final response as well as relying on the CORS middleware's preflight.
      attachCors(c.req.raw, c.env, c.res);
    }
  });

  app.use('/api/*', cors({
    origin: (origin, c) => resolveAllowedOrigin(origin, c.env),
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Cron-Secret'],
    maxAge: 600,
  }));

  // Health and read-only capabilities remain independent of storage connectivity.
  app.get('/api/health', (c) => c.json({ status: 'ok', ...runtimeCapabilities(c.env) }));
  app.get('/api/automation/capabilities', (c) => c.json(runtimeCapabilities(c.env)));

  app.use('/api/*', async (c, next) => {
    c.set('repository', providedRepository ?? repositoryFor(c.env, repositoryCache));
    await next();
  });

  app.get('/api/settings', async (c) => c.json(await getPublicSettings(c.get('repository'))));

  app.put('/api/settings', async (c) => {
    const input = validate(updateSettingsSchema, await readJson(c)) as UpdateSettingsInput;
    return c.json(await updateSettings(c.get('repository'), input, c.env));
  });

  app.post('/api/settings/wordpress/test', async (c) => {
    return c.json(await testWordPressSettings(c.get('repository'), c.env));
  });

  app.get('/api/sites', async (c) => {
    const sites = await c.get('repository').listSites();
    return c.json(sites.map(toPublicSite));
  });

  app.post('/api/sites', async (c) => {
    const input = validate(createSiteSchema, await readJson(c));
    const site = await c.get('repository').createSite(input);
    return c.json(toPublicSite(site), 201);
  });

  app.patch('/api/sites/:id', async (c) => {
    const input = validate(updateSiteSchema, await readJson(c));
    const update: UpdateSiteInput = {
      ...input,
      // Empty edit-form fields preserve the existing credential.
      authSecret: input.authSecret === '' ? undefined : input.authSecret,
    };
    const site = await c.get('repository').updateSite(c.req.param('id'), update);
    if (!site) throw new AppError(404, 'SITE_NOT_FOUND', 'The requested site could not be found.');
    return c.json(toPublicSite(site));
  });

  app.delete('/api/sites/:id', async (c) => {
    const id = c.req.param('id');
    const deleted = await c.get('repository').deleteSite(id);
    if (!deleted) throw new AppError(404, 'SITE_NOT_FOUND', 'The requested site could not be found.');
    return c.json({ ok: true, id });
  });

  app.post('/api/sites/:id/test', async (c) => {
    const result = await testSiteConnection(c.get('repository'), c.req.param('id'));
    return c.json(result);
  });

  app.get('/api/keywords', async (c) => c.json(await c.get('repository').listKeywords()));

  app.post('/api/keywords', async (c) => {
    const repository = c.get('repository');
    const input = validate(createKeywordSchema, await readJson(c));
    // Queue creation differs intentionally from the legacy manual generator:
    // an omitted target stays omitted and therefore means draft-only autopilot.
    if (input.siteId) await resolveSite(repository, input.siteId);
    let existing = await repository.findActiveKeywordByText(input.siteId, input.keyword);
    if (!existing && !input.siteId) {
      // Target-less creation still means local draft only. Also protect the
      // legacy default-site queue when it already exists, without creating it.
      const defaultSite = await repository.findSite(DEFAULT_SITE_ID);
      if (defaultSite) existing = await repository.findActiveKeywordByText(defaultSite.id, input.keyword);
    }
    if (existing) {
      throw new AppError(409, 'KEYWORD_EXISTS', 'This keyword is already in the queue or published for this site.');
    }
    const created = await repository.createKeyword({
      keyword: input.keyword,
      ...(input.siteId ? { siteId: input.siteId } : {}),
      ...(input.scheduledFor ? { scheduledFor: new Date(input.scheduledFor).toISOString() } : {}),
      ...(input.maxAttempts ? { maxAttempts: input.maxAttempts } : {}),
    });
    return c.json(created, 201);
  });

  app.post('/api/keywords/:id/retry', async (c) => {
    const repository = c.get('repository');
    const id = c.req.param('id');
    const existing = await repository.findKeyword(id);
    if (!existing) throw new AppError(404, 'KEYWORD_NOT_FOUND', 'The requested keyword could not be found.');
    if (existing.status !== 'failed') {
      throw new AppError(409, 'KEYWORD_NOT_RETRYABLE', 'Only failed keywords can be retried.');
    }
    const keyword = await repository.retryKeyword(id);
    if (!keyword) throw new AppError(409, 'KEYWORD_NOT_RETRYABLE', 'The keyword changed and could not be retried.');
    return c.json(keyword);
  });

  app.get('/api/automation/runs', async (c) => {
    const query = validate(automationRunsQuerySchema, { limit: c.req.query('limit') ?? undefined });
    return c.json(await c.get('repository').listAutomationRuns(query.limit));
  });

  app.post('/api/automation/run', async (c) => {
    assertCronSecret(c);
    const input = validate(automationRunSchema, await readOptionalJson(c)) ?? {};
    const run = await runAutopilotBatch({
      repository: c.get('repository'),
      env: c.env,
    }, {
      trigger: 'manual',
      ...(input.batchSize ? { batchSize: input.batchSize } : {}),
    });
    return c.json(run, 200);
  });

  app.get('/api/articles', async (c) => c.json(await c.get('repository').listArticles()));

  app.get('/api/articles/:id', async (c) => {
    const article = await c.get('repository').findArticle(c.req.param('id'));
    if (!article) throw new AppError(404, 'ARTICLE_NOT_FOUND', 'The requested article could not be found.');
    return c.json(article);
  });

  app.post('/api/articles/generate', async (c) => {
    const repository = c.get('repository');
    const input = validate(generateArticleSchema, await readJson(c)) as GenerateArticleInput;
    assertGroqConfigured(c.env);
    // Preserve Phase 1/2 behavior for the manual generator: no site means the
    // legacy default site, unlike target-less keywords in the autopilot queue.
    const site = await resolveSite(repository, input.siteId);
    const existingKeyword = await repository.findKeywordByText(site.id, input.keyword);
    const keyword = existingKeyword ?? await repository.createKeyword({
      keyword: input.keyword,
      siteId: site.id,
    });
    await repository.updateKeyword(keyword.id, { status: 'generating', lastError: null, articleId: null });

    try {
      const generated = await generateEditorialArticle(repository, c.env, input);
      const featuredImage = imageProviderFor(c.env) === 'none'
        ? undefined
        : await fetchFeaturedImage(input.keyword, c.env);
      const article = await repository.createArticle({
        ...generated,
        siteId: site.id,
        ...(featuredImage ? { featuredImage } : {}),
        keywordId: keyword.id,
        status: 'draft',
      });
      await repository.updateKeyword(keyword.id, { status: 'pending', articleId: article.id, lastError: null });
      return c.json(article, 201);
    } catch (error) {
      await repository.updateKeyword(keyword.id, { status: 'failed', articleId: null });
      throw error;
    }
  });

  app.post('/api/articles/:id/publish', async (c) => {
    const input = validate(publishArticleSchema, await readJson(c));
    const result = await publishArticle(c.get('repository'), c.req.param('id'), input);
    if (!result.ok) {
      return c.json({
        ok: false,
        message: result.message,
        article: result.article,
        error: { code: 'PUBLISH_FAILED', message: result.message },
      }, 502);
    }
    return c.json(result);
  });

  app.notFound((c) => attachCors(c.req.raw, c.env, c.json({
    error: { code: 'NOT_FOUND', message: `Route not found: ${c.req.method} ${c.req.path}` },
  }, 404)));

  app.onError((error, c) => {
    let response: Response;
    if (error instanceof AppError) {
      response = c.json({ error: { code: error.code, message: error.message } }, error.status);
    } else if (error instanceof StorageError) {
      response = c.json({ error: { code: 'STORAGE_ERROR', message: error.message } }, 503);
    } else if (error instanceof PublishError) {
      response = c.json({ error: { code: 'PUBLISH_FAILED', message: error.message } }, 502);
    } else {
      console.error('Unhandled API error:', error);
      response = c.json({
        error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
      }, 500);
    }
    // Error responses can be created after the route middleware has unwound;
    // attach the allowlisted origin directly so browsers can read the JSON.
    return attachCors(c.req.raw, c.env, response);
  });

  return app;
}

const runtimeRepositoryCache: RepositoryCache = new Map();
const app = createApp(undefined, runtimeRepositoryCache);

/** Cloudflare cron entry point. Disabled by default, including local dev. */
export async function scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
  if (env.AUTOPILOT_ENABLED !== 'true') return;
  // A Worker-level retry could repeat remote publishing. Individual keywords
  // already have bounded attempts and are retried by a later scheduled run.
  event.noRetry();
  const repository = repositoryFor(env, runtimeRepositoryCache);
  const promise = runAutopilotBatch({ repository, env }, { trigger: 'cron' }).catch((error: unknown) => {
    // Never log environment values or upstream responses from this handler.
    console.error('Scheduled autopilot run failed.', error instanceof Error ? error.name : 'UnknownError');
  });
  ctx.waitUntil(promise);
  await promise;
}

// Hono supplies fetch/request behavior; attaching scheduled keeps the default
// export compatible with both the existing tests and Cloudflare's module Worker.
export default Object.assign(app, { scheduled });
