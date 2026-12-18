import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import type { Article, Env, Keyword } from '../src/types';

const env: Env = {
  GROQ_API_KEY: 'test-key',
  GROQ_MODEL: 'llama-3.3-70b-versatile',
};

const input = {
  keyword: 'sustainable living on a budget',
  tone: 'Professional',
  language: 'English',
  wordCount: 800,
};

const generatedContent = {
  title: 'Sustainable Living on a Budget: A Practical Guide',
  slug: 'sustainable-living-on-a-budget',
  metaDescription: 'Discover practical, affordable ways to reduce waste, save energy, and build more sustainable habits at home.',
  contentHtml: '<p>Sustainable living does not require expensive products.</p><h2>Start with simple habits</h2><p>Small changes can reduce waste and lower monthly bills.</p><h3>Plan before you buy</h3><ul><li>Use what you already own.</li><li>Choose durable products.</li></ul>',
  tags: ['sustainability', 'budgeting', 'zero waste'],
  faq: [
    {
      question: 'Can sustainable living save money?',
      answer: 'Yes. Using less energy, wasting less food, and buying durable goods can reduce household costs.',
    },
  ],
};

function postGenerate(body: unknown) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function mockGroqContent(content: string) {
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  fetchMock.mockResolvedValue(
    new Response(
      JSON.stringify({ choices: [{ message: { content } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /api/articles/generate', () => {
  it('uses strict JSON mode and saves the generated draft', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const fetchMock = mockGroqContent(JSON.stringify(generatedContent));

    const response = await app.request('/api/articles/generate', postGenerate(input), env);
    expect(response.status).toBe(201);
    const article = (await response.json()) as Article;
    expect(article.title).toBe(generatedContent.title);
    expect(article.status).toBe('draft');
    expect(article.slug).toBe(generatedContent.slug);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toBe('https://api.groq.com/openai/v1/chat/completions');
    const requestBody = JSON.parse(String(call?.[1]?.body)) as {
      model: string;
      response_format: { type: string };
    };
    expect(requestBody.model).toBe('llama-3.3-70b-versatile');
    expect(requestBody.response_format).toEqual({ type: 'json_object' });

    expect(await repository.listArticles()).toHaveLength(1);
    const keywords = await repository.listKeywords();
    expect(keywords).toHaveLength(1);
    expect(keywords[0]?.status).toBe('pending');
    expect(keywords[0]?.id).toBe(article.keywordId);
  });

  it('returns a clean error and marks the keyword failed for malformed JSON', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    mockGroqContent('```json\n{"title":');

    const response = await app.request('/api/articles/generate', postGenerate(input), env);
    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('INVALID_AI_JSON');
    expect(await repository.listArticles()).toHaveLength(0);
    const keywords = (await repository.listKeywords()) as Keyword[];
    expect(keywords[0]?.status).toBe('failed');
  });

  it('rejects a structurally invalid article payload', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    mockGroqContent(JSON.stringify({ title: 'Incomplete article' }));

    const response = await app.request('/api/articles/generate', postGenerate(input), env);
    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('INVALID_AI_RESPONSE');
    expect(await repository.listArticles()).toHaveLength(0);
  });

  it('does not call Groq or mutate the queue when the API key is missing', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.request('/api/articles/generate', postGenerate(input), {});
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('GROQ_NOT_CONFIGURED');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await repository.listKeywords()).toHaveLength(0);
    expect(await repository.listSites()).toHaveLength(0);
  });
});
