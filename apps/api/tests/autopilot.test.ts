import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { createApp, scheduled } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import { runAutopilotBatch } from '../src/services/autopilot';
import type { AutomationRun, Env, GeneratedArticleContent, Keyword, Site } from '../src/types';

const generated: GeneratedArticleContent = {
  title: 'A Practical Guide to Autonomous Publishing',
  slug: 'autonomous-publishing-guide',
  metaDescription: 'Learn how autonomous publishing queues generate, review, and publish useful articles safely.',
  contentHtml: '<p>Autopilot should be bounded and observable.</p><h2>Start with one item</h2><p>Review every result before scaling.</p>',
  tags: ['automation', 'publishing'],
  faq: [{ question: 'Is autopilot enabled by default?', answer: 'No, it is disabled until explicitly enabled.' }],
};

const env: Env = {
  GROQ_API_KEY: 'groq-secret-key',
  GROQ_MODEL: 'llama-3.3-70b-versatile',
  AUTOPILOT_BATCH_SIZE: '1',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function groqResponse(content: GeneratedArticleContent = generated): Response {
  return jsonResponse({ choices: [{ message: { content: JSON.stringify(content) } }] });
}

async function makeSite(repository: InMemoryRepository, defaultStatus: 'draft' | 'published' = 'published'): Promise<Site> {
  return repository.createSite({
    name: 'Autopilot Webhook',
    platform: 'webhook',
    apiUrl: 'https://hooks.example.com/autopilot',
    authSecret: 'webhook-secret-value',
    defaultTone: 'Technical',
    language: 'Roman Urdu',
    defaultStatus,
  });
}

async function makeKeyword(repository: InMemoryRepository, siteId?: string, scheduledFor?: string): Promise<Keyword> {
  return repository.createKeyword({
    keyword: 'autonomous publishing',
    ...(siteId ? { siteId } : {}),
    ...(scheduledFor ? { scheduledFor } : {}),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('runAutopilotBatch', () => {
  it('generates with linked-site preferences and publishes through a webhook', async () => {
    const repository = new InMemoryRepository();
    const site = await makeSite(repository);
    const keyword = await makeKeyword(repository, site.id);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(groqResponse())
      .mockResolvedValueOnce(jsonResponse({ id: 'remote-1', url: 'https://blog.example.com/post' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    const run = await runAutopilotBatch({ repository, env }, { trigger: 'manual' });

    expect(run).toMatchObject({ trigger: 'manual', processed: 1, succeeded: 1, failed: 0, skipped: 0 });
    expect(run.details[0]).toMatchObject({ keywordId: keyword.id, status: 'published' });
    expect(run.finishedAt).toEqual(expect.any(String));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const groqBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as { messages: Array<{ content: string }> };
    expect(groqBody.messages[0]?.content).toContain('Roman Urdu');
    expect(groqBody.messages[0]?.content).toContain('Technical');
    const webhookBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as { status: string };
    expect(webhookBody.status).toBe('published');
    expect((await repository.findKeyword(keyword.id))).toMatchObject({ status: 'published', attempts: 1 });
    expect((await repository.listAutomationRuns())).toHaveLength(1);
  });

  it('saves a local draft only when siteId is omitted', async () => {
    const repository = new InMemoryRepository();
    const keyword = await makeKeyword(repository);
    const generate = vi.fn().mockResolvedValue(generated);
    const publish = vi.fn();

    const run = await runAutopilotBatch({ repository, env, generate, publish }, { trigger: 'cron' });

    expect(run.details[0]?.status).toBe('drafted');
    expect(publish).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ tone: 'Professional', language: 'English' }), env);
    const articles = await repository.listArticles();
    expect(articles).toHaveLength(1);
    expect(articles[0]?.siteId).toBeUndefined();
    expect((await repository.findKeyword(keyword.id))).toMatchObject({ status: 'pending', attempts: 1 });

    // A completed draft is not generated again on the next cron run.
    const second = await runAutopilotBatch({ repository, env, generate, publish }, { trigger: 'cron' });
    expect(second.processed).toBe(0);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(await repository.listArticles()).toHaveLength(1);
  });

  it('retries generation until maxAttempts and redacts persisted errors', async () => {
    const repository = new InMemoryRepository();
    const keyword = await makeKeyword(repository);
    const generate = vi.fn().mockImplementation(() => Promise.reject(new Error(`Groq failed for ${env.GROQ_API_KEY}`)));

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const run = await runAutopilotBatch({ repository, env, generate }, { trigger: 'cron' });
      expect(run.processed).toBe(1);
      expect(run.failed).toBe(1);
      expect(JSON.stringify(run)).not.toContain(env.GROQ_API_KEY);
      const current = await repository.findKeyword(keyword.id);
      expect(current?.attempts).toBe(attempt);
      expect(current?.status).toBe(attempt === 3 ? 'failed' : 'pending');
      expect(current?.lastError).toContain('[redacted]');
      expect(current?.lastError).not.toContain(env.GROQ_API_KEY);
    }
    const exhausted = await runAutopilotBatch({ repository, env, generate }, { trigger: 'cron' });
    expect(exhausted.processed).toBe(0);
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it('reuses a saved draft while retrying publishing through maxAttempts', async () => {
    const repository = new InMemoryRepository();
    const site = await makeSite(repository);
    const keyword = await makeKeyword(repository, site.id);
    // Use the real publisher for persistence semantics, with a failing receiver.
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(groqResponse())
      .mockResolvedValue(jsonResponse({ message: `failure ${site.authSecret}` }, 500));
    vi.stubGlobal('fetch', fetchMock);

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const run = await runAutopilotBatch({ repository, env }, { trigger: 'manual' });
      expect(run.failed).toBe(1);
      expect(JSON.stringify(run)).not.toContain(site.authSecret);
      expect((await repository.findKeyword(keyword.id))?.status).toBe(attempt === 3 ? 'failed' : 'pending');
    }
    expect(fetchMock).toHaveBeenCalledTimes(4); // one Groq call + three publishing calls
    expect(await repository.listArticles()).toHaveLength(1);
    expect((await repository.listArticles())[0]?.publishError).not.toContain(site.authSecret);
  });

  it('bounds a multi-item batch and never reclaims a failed item in the same run', async () => {
    const repository = new InMemoryRepository();
    const first = await repository.createKeyword({ keyword: 'first topic' });
    const second = await repository.createKeyword({ keyword: 'second topic' });
    const third = await repository.createKeyword({ keyword: 'third topic' });
    const generate = vi.fn().mockImplementation((input: { keyword: string }) => (
      input.keyword === first.keyword
        ? Promise.reject(new Error('Temporary generation failure'))
        : Promise.resolve(generated)
    ));

    const run = await runAutopilotBatch(
      { repository, env, generate },
      { trigger: 'manual', batchSize: 2 },
    );

    expect(run).toMatchObject({ processed: 2, succeeded: 1, failed: 1 });
    expect(generate).toHaveBeenCalledTimes(2);
    expect((await repository.findKeyword(first.id))?.attempts).toBe(1);
    expect((await repository.findKeyword(second.id))?.articleId).toEqual(expect.any(String));
    expect((await repository.findKeyword(third.id))?.attempts).toBe(0);

    const next = await runAutopilotBatch(
      { repository, env, generate },
      { trigger: 'manual', batchSize: 25 },
    );
    expect(next.processed).toBe(2);
    expect((await repository.findKeyword(first.id))?.attempts).toBe(2);
    expect((await repository.findKeyword(third.id))?.articleId).toEqual(expect.any(String));
    expect(generate).toHaveBeenCalledTimes(4);
  });

  it('does not claim future-scheduled keywords and reports them as skipped', async () => {
    const repository = new InMemoryRepository();
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const keyword = await makeKeyword(repository, undefined, future);
    const generate = vi.fn().mockResolvedValue(generated);

    const run = await runAutopilotBatch({ repository, env, generate }, { trigger: 'cron' });

    expect(run).toMatchObject({ processed: 0, succeeded: 0, failed: 0, skipped: 1 });
    expect(generate).not.toHaveBeenCalled();
    expect((await repository.findKeyword(keyword.id))).toMatchObject({ status: 'pending', attempts: 0, scheduledFor: future });
  });
});

describe('automation HTTP API', () => {
  it('supports manual runs, run history, secret enforcement, and manual retry', async () => {
    const repository = new InMemoryRepository();
    const keyword = await makeKeyword(repository);
    await repository.updateKeyword(keyword.id, { status: 'failed', attempts: 3, lastError: 'old error' });
    const app = createApp(repository);
    const protectedEnv = { ...env, CRON_SECRET: 'cron-secret' };

    const unauthorized = await app.request('/api/automation/run', { method: 'POST' }, protectedEnv);
    expect(unauthorized.status).toBe(401);

    const retry = await app.request(`/api/keywords/${keyword.id}/retry`, { method: 'POST' }, env);
    expect(retry.status).toBe(200);
    const retried = await retry.json() as Keyword;
    expect(retried).toMatchObject({ status: 'pending', attempts: 0 });
    expect(retried).not.toHaveProperty('lastError');
    expect((await repository.findKeyword(keyword.id))?.lastError).toBeUndefined();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(groqResponse()));
    const runResponse = await app.request('/api/automation/run', {
      method: 'POST',
      headers: { 'X-Cron-Secret': 'cron-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchSize: 1 }),
    }, protectedEnv);
    expect(runResponse.status).toBe(200);
    const run = await runResponse.json() as AutomationRun;
    expect(run.trigger).toBe('manual');
    expect(run.processed).toBe(1);

    const history = await app.request('/api/automation/runs?limit=10', {}, env);
    expect(history.status).toBe(200);
    expect(await history.json()).toHaveLength(1);

    const malformed = await app.request('/api/automation/run', {
      method: 'POST',
      headers: { 'X-Cron-Secret': 'cron-secret', 'Content-Type': 'application/json' },
      body: '{not-json',
    }, protectedEnv);
    expect(malformed.status).toBe(400);
  });

  it('validates strict ISO schedules, attempt budgets, and target sites', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    for (const scheduledFor of ['tomorrow', '2026-12-18', '2026-02-30T10:00:00Z']) {
      const invalid = await app.request('/api/keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: 'valid topic', scheduledFor }),
      }, env);
      expect(invalid.status).toBe(400);
    }

    const missingSite = await app.request('/api/keywords', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword: 'valid topic', siteId: 'missing-site' }),
    }, env);
    expect(missingSite.status).toBe(404);

    const created = await app.request('/api/keywords', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyword: 'valid topic' }),
    }, env);
    expect(created.status).toBe(201);
    const createdKeyword = await created.json() as Keyword;
    expect(createdKeyword).toMatchObject({ attempts: 0, maxAttempts: 3, status: 'pending' });
    expect(createdKeyword).not.toHaveProperty('siteId');

    const offset = await app.request('/api/keywords', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword: 'offset schedule', scheduledFor: '2026-12-18T10:00:00+05:00', maxAttempts: 5 }),
    }, env);
    expect(offset.status).toBe(201);
    expect(await offset.json()).toMatchObject({ scheduledFor: '2026-12-18T05:00:00.000Z', maxAttempts: 5 });
  });

  it('rejects unbounded or malformed batch sizes and allows an empty manual body', async () => {
    const app = createApp(new InMemoryRepository());
    for (const batchSize of [0, 26, 1.5, '2']) {
      const response = await app.request('/api/automation/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchSize }),
      }, env);
      expect(response.status).toBe(400);
    }

    const empty = await app.request('/api/automation/run', { method: 'POST' }, env);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toMatchObject({ trigger: 'manual', processed: 0, succeeded: 0, failed: 0 });
  });
});

describe('scheduled cron handler', () => {
  it('leaves real queued work untouched while disabled and persists a cron run when enabled', async () => {
    const waitUntil = vi.fn();
    const ctx = { waitUntil } as unknown as ExecutionContext;
    const event = { scheduledTime: Date.now(), cron: '0 * * * *', noRetry: vi.fn() } as ScheduledController;
    const disabledEnv = { ...env, AUTOPILOT_ENABLED: 'false' as const, STORAGE_DRIVER: 'memory' as const };
    const enabledEnv = { ...env, AUTOPILOT_ENABLED: 'true' as const, STORAGE_DRIVER: 'memory' as const };
    const created = await worker.request('/api/keywords', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword: 'cron integration topic' }),
    }, disabledEnv);
    expect(created.status).toBe(201);
    const keyword = await created.json() as Keyword;
    const fetchMock = vi.fn().mockResolvedValue(groqResponse());
    vi.stubGlobal('fetch', fetchMock);

    await scheduled(event, disabledEnv, ctx);
    expect(waitUntil).not.toHaveBeenCalled();
    expect(event.noRetry).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await (await worker.request('/api/automation/runs', {}, disabledEnv)).json()).toEqual([]);
    const disabledKeywords = await (await worker.request('/api/keywords', {}, disabledEnv)).json() as Keyword[];
    expect(disabledKeywords[0]).toMatchObject({ id: keyword.id, attempts: 0, status: 'pending' });

    await scheduled(event, enabledEnv, ctx);
    expect(event.noRetry).toHaveBeenCalledTimes(1);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const runs = await (await worker.request('/api/automation/runs', {}, enabledEnv)).json() as AutomationRun[];
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ trigger: 'cron', processed: 1, succeeded: 1, failed: 0 });
    const keywords = await (await worker.request('/api/keywords', {}, enabledEnv)).json() as Keyword[];
    expect(keywords[0]).toMatchObject({ id: keyword.id, attempts: 1, status: 'pending', articleId: expect.any(String) });
  });
});
