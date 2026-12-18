import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import { MongoRepository } from '../src/repositories/MongoRepository';
import type { Keyword, KeywordStatus, Site } from '../src/types';

const duplicateMessage = 'This keyword is already in the queue or published for this site.';

function postKeyword(keyword: string, siteId?: string) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword, ...(siteId ? { siteId } : {}) }),
  };
}

async function makeSite(repository: InMemoryRepository, name: string): Promise<Site> {
  return repository.createSite({
    name,
    platform: 'webhook',
    apiUrl: 'https://hooks.example.com/keywords',
    defaultTone: 'Professional',
    language: 'English',
    defaultStatus: 'draft',
  });
}

const jsonResponse = (body: unknown) => new Response(JSON.stringify(body), {
  status: 200,
  headers: { 'Content-Type': 'application/json' },
});

describe('POST /api/keywords duplicate guard', () => {
  it('rejects casing and whitespace variants for every active status', async () => {
    for (const status of ['pending', 'generating', 'published'] as const satisfies readonly KeywordStatus[]) {
      const repository = new InMemoryRepository();
      const app = createApp(repository);
      const createdResponse = await app.request('/api/keywords', postKeyword('  Sustainable   Living  '), {});
      expect(createdResponse.status).toBe(201);
      const created = await createdResponse.json() as Keyword;
      expect(created.keyword).toBe('Sustainable Living');
      await repository.updateKeyword(created.id, { status });

      const duplicate = await app.request('/api/keywords', postKeyword('sUsTaInAbLe   living'), {});
      expect(duplicate.status).toBe(409);
      expect(await duplicate.json()).toEqual({
        error: { code: 'KEYWORD_EXISTS', message: duplicateMessage },
      });
      expect(await repository.listKeywords()).toHaveLength(1);
    }
  });

  it('scopes duplicates to the same site and allows a new item after failure', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const firstSite = await makeSite(repository, 'First Site');
    const secondSite = await makeSite(repository, 'Second Site');

    const first = await app.request('/api/keywords', postKeyword('Shared Topic', firstSite.id), {});
    expect(first.status).toBe(201);
    const firstKeyword = await first.json() as Keyword;

    const sameSite = await app.request('/api/keywords', postKeyword('  shared   topic ', firstSite.id), {});
    expect(sameSite.status).toBe(409);

    const otherSite = await app.request('/api/keywords', postKeyword('SHARED TOPIC', secondSite.id), {});
    expect(otherSite.status).toBe(201);

    await repository.updateKeyword(firstKeyword.id, { status: 'failed' });
    const afterFailure = await app.request('/api/keywords', postKeyword('shared topic', firstSite.id), {});
    expect(afterFailure.status).toBe(201);
    expect(await repository.listKeywords()).toHaveLength(3);
  });

  it('checks an explicitly selected default site using the same normalized guard', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const defaultSite = await repository.getOrCreateDefaultSite();

    const created = await app.request('/api/keywords', postKeyword('Default Site Topic', defaultSite.id), {});
    expect(created.status).toBe(201);
    const duplicate = await app.request('/api/keywords', postKeyword(' default   site topIC ', defaultSite.id), {});
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({
      error: { code: 'KEYWORD_EXISTS', message: duplicateMessage },
    });

    const omittedTarget = await app.request('/api/keywords', postKeyword('DEFAULT   site topic'), {});
    expect(omittedTarget.status).toBe(409);
    expect(await repository.listSites()).toHaveLength(1);
  });

  it('uses active-status and whitespace-normalized predicates in MongoDB', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ document: null }));
    const repository = new MongoRepository({
      dataApiUrl: 'https://data.example.com/app/test/endpoint/data/v1',
      dataApiKey: 'data-api-key',
      fetch: fetchMock,
    });

    await expect(repository.findActiveKeywordByText(undefined, '  Hello   WORLD  ')).resolves.toBeUndefined();

    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toMatch(/\/action\/findOne$/);
    const body = JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      collection: 'keywords',
      filter: {
        siteId: null,
        status: { $in: ['pending', 'generating', 'published'] },
        keyword: { $regex: '^\\s*hello\\s+world\\s*$', $options: 'i' },
      },
    });
    const filter = body.filter as { keyword: { $regex: string; $options: string } };
    const matcher = new RegExp(filter.keyword.$regex, filter.keyword.$options);
    expect(matcher.test('  Hello   WORLD  ')).toBe(true);
    expect(matcher.test('hello world extra')).toBe(false);
  });
});
