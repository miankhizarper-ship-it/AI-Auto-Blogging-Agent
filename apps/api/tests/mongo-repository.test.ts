import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import { MongoRepository } from '../src/repositories/MongoRepository';
import { createRepository } from '../src/repositories/repositoryFactory';

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

describe('MongoDB storage adapter', () => {
  it('keeps memory as the default and validates MongoDB configuration', () => {
    expect(createRepository({})).toBeInstanceOf(InMemoryRepository);
    expect(createRepository({ STORAGE_DRIVER: 'memory' })).toBeInstanceOf(InMemoryRepository);
    expect(() => createRepository({ STORAGE_DRIVER: 'mongodb' })).toThrow(/MONGODB_URI/);
    expect(() => new MongoRepository({ dataApiUrl: 'https://data.example.com' })).toThrow(/Both/);
  });

  it('maps Data API requests and strips internal MongoDB identifiers', async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    const repository = new MongoRepository({
      dataApiUrl: 'https://data.example.com/app/test/endpoint/data/v1',
      dataApiKey: 'data-api-key',
      dataSource: 'Cluster0',
      database: 'blog_test',
      fetch: fetchMock,
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ insertedId: 'internal-mongo-id' }));
    const site = await repository.createSite({
      name: 'Atlas Site',
      platform: 'webhook',
      apiUrl: 'https://hooks.example.com/atlas',
      authSecret: 'stored-secret',
      defaultTone: 'Professional',
      language: 'English',
      defaultStatus: 'draft',
    });
    const insertCall = fetchMock.mock.calls[0];
    expect(String(insertCall?.[0])).toBe('https://data.example.com/app/test/endpoint/data/v1/action/insertOne');
    expect((insertCall?.[1]?.headers as Record<string, string>)['api-key']).toBe('data-api-key');
    const insertBody = JSON.parse(String(insertCall?.[1]?.body)) as Record<string, unknown>;
    expect(insertBody).toMatchObject({ dataSource: 'Cluster0', database: 'blog_test', collection: 'sites' });

    fetchMock.mockResolvedValueOnce(jsonResponse({
      documents: [{ _id: 'internal-mongo-id', ...site }],
    }));
    const sites = await repository.listSites();
    expect(sites).toEqual([site]);
    expect(sites[0]).not.toHaveProperty('_id');

    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(jsonResponse({ matchedCount: 1, modifiedCount: 1 }));
    const { authSecret: _secret, ...withoutSecret } = site;
    fetchMock.mockResolvedValueOnce(jsonResponse({
      document: { _id: 'internal-mongo-id', ...withoutSecret, name: 'Updated Atlas Site' },
    }));
    const updated = await repository.updateSite(site.id, { name: 'Updated Atlas Site', authSecret: null });
    expect(updated?.name).toBe('Updated Atlas Site');
    expect(updated?.authSecret).toBeUndefined();
    const updateBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      update: { $set: Record<string, unknown>; $unset: Record<string, string> };
    };
    expect(updateBody.update.$set.name).toBe('Updated Atlas Site');
    expect(updateBody.update.$unset.authSecret).toBe('');
  });

  it('uses the runtime storage factory while keeping health independent', async () => {
    const app = createApp();
    const created = await app.request('/api/sites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Runtime Memory Site',
        platform: 'webhook',
        apiUrl: 'https://hooks.example.com/runtime',
      }),
    }, { STORAGE_DRIVER: 'memory' });
    expect(created.status).toBe(201);

    const list = await app.request('/api/sites', {}, { STORAGE_DRIVER: 'memory' });
    expect(await list.json()).toHaveLength(1);

    const health = await app.request('/api/health', {}, { STORAGE_DRIVER: 'mongodb' });
    expect(health.status).toBe(200);
    const misconfigured = await app.request('/api/sites', {}, { STORAGE_DRIVER: 'mongodb' });
    expect(misconfigured.status).toBe(503);
  });

  it('atomically claims due keywords with attempt, exclusion, and completion predicates', async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    const repository = new MongoRepository({
      dataApiUrl: 'https://data.example.com/app/test/endpoint/data/v1',
      dataApiKey: 'data-api-key',
      fetch: fetchMock,
    });
    const now = '2026-12-18T12:00:00.000Z';
    const claimed = {
      id: 'keyword-1',
      keyword: 'atomic claims',
      status: 'generating',
      attempts: 1,
      maxAttempts: 3,
      createdAt: '2026-12-18T11:00:00.000Z',
      updatedAt: now,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ document: { _id: 'internal-id', ...claimed } }));

    await expect(repository.claimNextPendingKeyword(now, ['already-attempted'])).resolves.toEqual(claimed);

    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toMatch(/\/action\/findOneAndUpdate$/);
    const body = JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      collection: 'keywords',
      filter: {
        status: 'pending',
        articleId: null,
        id: { $nin: ['already-attempted'] },
        $expr: { $lt: [{ $ifNull: ['$attempts', 0] }, { $ifNull: ['$maxAttempts', 3] }] },
        $or: [
          { scheduledFor: { $exists: false } },
          { scheduledFor: null },
          { scheduledFor: { $lte: now } },
        ],
      },
      update: {
        $set: { status: 'generating', updatedAt: now },
        $inc: { attempts: 1 },
      },
      sort: { createdAt: 1 },
      returnDocument: 'after',
    });
  });

  it('unsets completion markers on failure and persists bounded run history', async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    const repository = new MongoRepository({
      dataApiUrl: 'https://data.example.com/app/test/endpoint/data/v1',
      dataApiKey: 'data-api-key',
      fetch: fetchMock,
    });
    const keyword = {
      id: 'keyword-1', keyword: 'retry markers', status: 'pending', attempts: 1, maxAttempts: 3,
      createdAt: '2026-12-18T11:00:00.000Z', updatedAt: '2026-12-18T12:00:00.000Z',
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ matchedCount: 1, modifiedCount: 1 }));
    fetchMock.mockResolvedValueOnce(jsonResponse({ document: keyword }));
    await repository.updateKeyword(keyword.id, { status: 'pending', articleId: null, lastError: 'Safe error' });
    const updateBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(updateBody).toMatchObject({
      collection: 'keywords',
      update: {
        $set: { status: 'pending', lastError: 'Safe error' },
        $unset: { articleId: '' },
      },
    });

    const run = {
      id: 'run-1', trigger: 'cron' as const, startedAt: '2026-12-18T12:00:00.000Z',
      finishedAt: '2026-12-18T12:00:01.000Z', processed: 0, succeeded: 0, failed: 0, skipped: 1, details: [],
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ insertedId: 'internal-run-id' }));
    await repository.saveAutomationRun(run);
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toMatchObject({
      collection: 'automationRuns', document: run,
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ documents: [{ _id: 'internal-run-id', ...run }] }));
    await expect(repository.listAutomationRuns(7)).resolves.toEqual([run]);
    expect(JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body))).toMatchObject({
      collection: 'automationRuns', sort: { startedAt: -1 }, limit: 7,
    });
  });
});
