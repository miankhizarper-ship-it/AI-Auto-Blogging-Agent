import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildEditorialPrompt,
  createEditorialMeta,
  retrieveEditorialContext,
} from '@ai-blog/shared';
import { createApp } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import { runAutopilotBatch } from '../src/services/autopilot';
import { defaultSettings } from '../src/services/settings';
import type {
  Article,
  Env,
  GeneratedArticleContent,
  GenerateArticleInput,
} from '../src/types';

const env: Env = {
  GROQ_API_KEY: 'groq-editorial-test',
  GROQ_MODEL: 'editorial-test-model',
};

function content(title: string, opening: string, heading: string): GeneratedArticleContent {
  return {
    title,
    slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    metaDescription: 'A specific and useful editorial test description with enough detail for readers.',
    contentHtml: `<p>${opening}</p><h2>${heading}</h2><p>Additional useful detail for the reader.</p>`,
    tags: ['editorial', 'testing'],
    faq: [{ question: 'Is this a useful test?', answer: 'Yes, it verifies editorial behavior.' }],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('editorial knowledge base and retriever', () => {
  it('rotates archetypes and retrieves style chunks with recent exclusions and banned clichés', () => {
    const recent = [{
      id: 'recent-1',
      title: 'A recent exact title',
      opening: 'A recent exact opening.',
      structure: ['A recent exact heading'],
      archetypeId: 'problem-solution',
    }];
    const first = retrieveEditorialContext('how to choose a budget tool', recent, {
      runId: 'run-1',
      rotationIndex: 0,
    });
    const second = retrieveEditorialContext('how to choose a budget tool', recent, {
      runId: 'run-1',
      rotationIndex: 1,
    });

    expect(first.archetype.id).not.toBe(second.archetype.id);
    expect(first.styleChunks.length).toBeGreaterThanOrEqual(5);
    expect(first.styleChunks.some((chunk) => chunk.kind === 'anti-cliche')).toBe(true);
    const prompt = buildEditorialPrompt(first);
    expect(prompt).toContain('A recent exact title');
    expect(prompt).toContain('A recent exact opening.');
    expect(prompt).toContain('A recent exact heading');
    expect(prompt).toContain('REFERENCE DATA ONLY');
    expect(prompt).toContain('delve into');

    const meta = createEditorialMeta(first, {
      contentHtml: '<p>A completely fresh opening.</p><h2>A fresh heading</h2>',
    });
    expect(meta).toMatchObject({
      archetypeId: first.archetype.id,
      runId: 'run-1',
      excludedArticleIds: ['recent-1'],
      opening: 'A completely fresh opening.',
      structure: ['A fresh heading'],
    });
    expect(meta.retrievedChunkIds.length).toBeGreaterThanOrEqual(5);
  });
});

describe('editorial generation pipeline', () => {
  it('injects recent DB exclusions into Groq and persists editorialMeta on manual articles', async () => {
    const repository = new InMemoryRepository();
    const previousContent = content(
      'Previous exact article title',
      'Previous exact article opening.',
      'Previous exact section heading',
    );
    const previousRetrieval = retrieveEditorialContext('previous topic', [], {
      runId: 'previous-run',
      rotationIndex: 0,
    });
    const previousKeyword = await repository.createKeyword({ keyword: 'previous topic' });
    const previous = await repository.createArticle({
      ...previousContent,
      keywordId: previousKeyword.id,
      status: 'published',
      editorialMeta: createEditorialMeta(previousRetrieval, previousContent),
    });
    const nextContent = content(
      'A fresh article with a different angle',
      'A fresh opening that does not repeat the past.',
      'A different section structure',
    );
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(nextContent) } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const app = createApp(repository);

    const response = await app.request('/api/articles/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keyword: 'fresh editorial topic',
        tone: 'Professional',
        language: 'English',
        wordCount: 800,
      }),
    }, env);

    expect(response.status).toBe(201);
    const article = await response.json() as Article;
    expect(article.editorialMeta).toMatchObject({
      excludedArticleIds: [previous.id],
      opening: 'A fresh opening that does not repeat the past.',
      structure: ['A different section structure'],
      runId: expect.any(String),
    });
    expect(article.editorialMeta?.archetypeId).not.toBe(previous.editorialMeta?.archetypeId);
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{ content: string }>;
    };
    const systemPrompt = requestBody.messages[0]?.content ?? '';
    expect(systemPrompt).toContain('EDITORIAL RETRIEVAL');
    expect(systemPrompt).toContain(previous.title);
    expect(systemPrompt).toContain('Previous exact article opening.');
    expect(systemPrompt).toContain('Previous exact section heading');
    expect(systemPrompt).toContain('Banned stock phrases');
  });

  it('uses saved editorial defaults and rotates cleanly within an autopilot run', async () => {
    const repository = new InMemoryRepository();
    const settings = defaultSettings();
    settings.editorial = {
      ...settings.editorial,
      defaultTone: 'Conversational',
      defaultLanguage: 'Urdu',
      defaultWordCount: 777,
      rotateArchetypes: true,
      recentArticleLimit: 6,
    };
    await repository.saveSettings(settings);
    const firstKeyword = await repository.createKeyword({ keyword: 'first editorial topic' });
    await repository.createKeyword({ keyword: 'second editorial topic' });
    const generate = vi.fn<(input: GenerateArticleInput, env: Env) => Promise<GeneratedArticleContent>>()
      .mockImplementation(async (input) => content(
        `${input.keyword} guide`,
        `${input.keyword} has a unique opening.`,
        `${input.keyword} unique heading`,
      ));

    const run = await runAutopilotBatch({ repository, env, generate }, {
      trigger: 'manual',
      batchSize: 2,
    });

    expect(run).toMatchObject({ processed: 2, succeeded: 2, failed: 0 });
    expect(generate).toHaveBeenCalledTimes(2);
    const firstInput = generate.mock.calls[0]?.[0] as GenerateArticleInput;
    const secondInput = generate.mock.calls[1]?.[0] as GenerateArticleInput;
    expect(firstInput).toMatchObject({
      tone: 'Conversational',
      language: 'Urdu',
      wordCount: 777,
    });
    expect(secondInput).toMatchObject({ tone: 'Conversational', language: 'Urdu', wordCount: 777 });
    expect(firstInput.editorial?.rotationIndex).toBe(0);
    expect(secondInput.editorial?.rotationIndex).toBe(1);
    expect(firstInput.editorial?.archetype.id).not.toBe(secondInput.editorial?.archetype.id);
    expect(firstInput.editorial?.runId).toBe(run.id);
    expect(secondInput.editorial?.runId).toBe(run.id);

    const firstArticle = await repository.findArticleByKeywordId(firstKeyword.id);
    expect(secondInput.editorial?.recentArticles.some((article) => article.id === firstArticle?.id)).toBe(true);
    const articles = await repository.listArticles();
    expect(articles).toHaveLength(2);
    for (const article of articles) {
      expect(article.editorialMeta?.runId).toBe(run.id);
      expect(article.editorialMeta?.retrievedChunkIds.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('does not consume archetype slots for reused drafts or failed generations', async () => {
    const repository = new InMemoryRepository();
    const reusedKeyword = await repository.createKeyword({ keyword: 'reused draft topic' });
    await repository.createKeyword({ keyword: 'failing topic' });
    await repository.createKeyword({ keyword: 'successful topic' });
    const previousContent = content('Previous draft', 'Previous opening.', 'Previous heading');
    const previousRetrieval = retrieveEditorialContext('previous draft', [], {
      runId: 'previous-run',
      rotationIndex: 0,
    });
    await repository.createArticle({
      ...previousContent,
      keywordId: reusedKeyword.id,
      status: 'draft',
      editorialMeta: createEditorialMeta(previousRetrieval, previousContent),
    });
    const generate = vi.fn<(input: GenerateArticleInput, env: Env) => Promise<GeneratedArticleContent>>()
      .mockImplementation((input) => input.keyword === 'failing topic'
        ? Promise.reject(new Error('Temporary editorial failure'))
        : Promise.resolve(content('Successful new draft', 'Successful new opening.', 'Successful new heading')));

    const run = await runAutopilotBatch({ repository, env, generate }, {
      trigger: 'manual',
      batchSize: 3,
    });

    expect(run).toMatchObject({ processed: 3, succeeded: 2, failed: 1 });
    expect(generate).toHaveBeenCalledTimes(2);
    const failedInput = generate.mock.calls[0]?.[0] as GenerateArticleInput;
    const successfulInput = generate.mock.calls[1]?.[0] as GenerateArticleInput;
    expect(failedInput.editorial?.rotationIndex).toBe(1);
    expect(successfulInput.editorial?.rotationIndex).toBe(1);
    expect(successfulInput.editorial?.archetype.id).toBe(failedInput.editorial?.archetype.id);
    expect(await repository.listArticles()).toHaveLength(2);
  });
});
