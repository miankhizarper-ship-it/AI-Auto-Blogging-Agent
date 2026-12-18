import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import { runAutopilotBatch } from '../src/services/autopilot';
import type { Article, Env, GeneratedArticleContent } from '../src/types';

const generated: GeneratedArticleContent = {
  title: 'A Practical Guide to Featured Images',
  slug: 'practical-guide-featured-images',
  metaDescription: 'Learn how featured images can make generated articles clearer, safer, and more engaging for readers.',
  contentHtml: '<p>Featured images should support the article.</p><h2>Use attribution</h2><p>Always preserve creator credit and safe metadata.</p>',
  tags: ['images', 'publishing'],
  faq: [{ question: 'Are images required?', answer: 'No, article generation continues when an image lookup is unavailable.' }],
};

const baseEnv: Env = {
  GROQ_API_KEY: 'groq-test-key',
  GROQ_MODEL: 'llama-3.3-70b-versatile',
};

const manualInput = {
  keyword: 'featured image guide',
  tone: 'Professional',
  language: 'English',
  wordCount: 800,
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

const groqResponse = () => jsonResponse({
  choices: [{ message: { content: JSON.stringify(generated) } }],
});

const pexelsResponse = () => jsonResponse({
  photos: [{
    src: { landscape: 'https://images.pexels.com/photos/20/landscape.jpeg' },
    alt: 'A neat writing desk',
    photographer: 'Pexels Photographer',
    photographer_url: 'https://www.pexels.com/@photographer',
  }],
});

const unsplashResponse = () => jsonResponse({
  results: [{
    urls: { regular: 'https://images.unsplash.com/photo-20?width=1200' },
    alt_description: 'A bright content studio',
    user: { name: 'Unsplash Photographer', links: { html: 'https://unsplash.com/@photographer' } },
  }],
});

function postGenerate() {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(manualInput),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('manual generation image enrichment', () => {
  it('stores a Pexels featured image after successful Groq generation', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(groqResponse())
      .mockResolvedValueOnce(pexelsResponse());
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.request('/api/articles/generate', postGenerate(), {
      ...baseEnv,
      IMAGE_PROVIDER: 'pexels',
      PEXELS_API_KEY: 'pexels-integration-key',
    });

    expect(response.status).toBe(201);
    const article = await response.json() as Article;
    expect(article.featuredImage).toEqual({
      url: 'https://images.pexels.com/photos/20/landscape.jpeg',
      alt: 'A neat writing desk',
      creditName: 'Pexels Photographer',
      creditUrl: 'https://www.pexels.com/@photographer',
      provider: 'pexels',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('https://api.pexels.com/v1/search?');
    expect((await repository.findArticle(article.id))?.featuredImage).toEqual(article.featuredImage);
  });

  it('still saves the manual draft when the image lookup fails', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(groqResponse())
      .mockRejectedValueOnce(new Error('image network failed with unsplash-integration-key'));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const response = await app.request('/api/articles/generate', postGenerate(), {
      ...baseEnv,
      IMAGE_PROVIDER: 'unsplash',
      UNSPLASH_ACCESS_KEY: 'unsplash-integration-key',
    });

    expect(response.status).toBe(201);
    const article = await response.json() as Article;
    expect(article.featuredImage).toBeUndefined();
    expect(article.status).toBe('draft');
    expect(await repository.listArticles()).toHaveLength(1);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('unsplash-integration-key');
  });
});

describe('autopilot image enrichment', () => {
  it('adds an Unsplash image to a local draft and does not repeat lookup on reuse', async () => {
    const repository = new InMemoryRepository();
    const keyword = await repository.createKeyword({ keyword: 'autopilot image topic' });
    const generate = vi.fn().mockResolvedValue(generated);
    const fetchMock = vi.fn().mockResolvedValue(unsplashResponse());
    vi.stubGlobal('fetch', fetchMock);
    const env: Env = {
      ...baseEnv,
      IMAGE_PROVIDER: 'unsplash',
      UNSPLASH_ACCESS_KEY: 'unsplash-autopilot-key',
    };

    const run = await runAutopilotBatch({ repository, env, generate }, { trigger: 'cron' });

    expect(run).toMatchObject({ processed: 1, succeeded: 1, failed: 0 });
    const articles = await repository.listArticles();
    expect(articles).toHaveLength(1);
    expect(articles[0]?.featuredImage).toMatchObject({
      url: 'https://images.unsplash.com/photo-20?width=1200',
      provider: 'unsplash',
      creditName: 'Unsplash Photographer',
    });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await runAutopilotBatch({ repository, env, generate }, { trigger: 'cron' });
    expect(second.processed).toBe(0);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await repository.findKeyword(keyword.id))?.articleId).toBe(articles[0]?.id);
  });

  it('continues autopilot draft creation when the provider times out', async () => {
    const repository = new InMemoryRepository();
    await repository.createKeyword({ keyword: 'resilient image topic' });
    const generate = vi.fn().mockResolvedValue(generated);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const run = await runAutopilotBatch({
      repository,
      env: { ...baseEnv, IMAGE_PROVIDER: 'pexels', PEXELS_API_KEY: 'pexels-autopilot-key' },
      generate,
    }, { trigger: 'manual' });

    expect(run).toMatchObject({ processed: 1, succeeded: 1, failed: 0 });
    const articles = await repository.listArticles();
    expect(articles).toHaveLength(1);
    expect(articles[0]?.featuredImage).toBeUndefined();
    expect(articles[0]?.status).toBe('draft');
  });
});
