import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import type { Article, ConnectionTestResult, FeaturedImage, Site, SitePlatform } from '../src/types';

const articleContent = {
  title: 'A Practical Guide to Sustainable Living',
  slug: 'practical-guide-sustainable-living',
  metaDescription: 'Learn practical and affordable sustainable habits for your home and daily routine.',
  contentHtml: '<p>Start with simple habits.</p><h2>Reduce waste</h2><p>Small changes make a difference.</p><ul><li>Reuse containers.</li></ul>',
  faq: [{ question: 'Where should I start?', answer: 'Start with one repeatable habit at home.' }],
  tags: ['sustainability', 'budgeting'],
};

async function setup(platform: SitePlatform, authSecret = 'test-secret', featuredImage?: FeaturedImage) {
  const repository = new InMemoryRepository();
  const site = await repository.createSite({
    name: platform === 'wordpress' ? 'WordPress Blog' : 'Custom Webhook',
    platform,
    apiUrl: platform === 'wordpress' ? 'https://wordpress.example.com' : 'https://hooks.example.com/publish',
    authSecret: platform === 'wordpress' ? 'editor:application password' : authSecret,
    defaultTone: 'Professional',
    language: 'English',
    defaultStatus: 'published',
  });
  const keyword = await repository.createKeyword({ siteId: site.id, keyword: 'sustainable living' });
  const article = await repository.createArticle({
    ...articleContent,
    siteId: site.id,
    keywordId: keyword.id,
    status: 'draft',
    ...(featuredImage ? { featuredImage } : {}),
  });
  return { repository, site, keyword, article, app: createApp(repository) };
}

function publishRequest(site: Site, status?: 'draft' | 'published'): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteId: site.id, ...(status ? { status } : {}) }),
  };
}

function mockFetch(...responses: Response[]) {
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

function responseAt(body: string, init: ResponseInit, url: string): Response {
  const response = new Response(body, init);
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

afterEach(() => vi.unstubAllGlobals());

describe('Webhook publishing', () => {
  it('publishes the exact payload with the secret and stores returned metadata', async () => {
    const { app, repository, site, article, keyword } = await setup('webhook', 'hook-secret');
    const fetchMock = mockFetch(jsonResponse({ id: 'remote-123', url: 'https://content.example.com/post' }, 201));

    // Omit status to verify the site's defaultStatus is used.
    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site), {});
    expect(response.status).toBe(200);
    const body = await response.json() as { ok: boolean; article: Article; message: string };
    expect(body.ok).toBe(true);
    expect(body.article).toMatchObject({
      status: 'published',
      externalPostId: 'remote-123',
      publishedUrl: 'https://content.example.com/post',
      siteId: site.id,
    });
    expect(body.article.publishedAt).toEqual(expect.any(String));
    expect(body.article.publishError).toBeUndefined();

    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toBe(site.apiUrl);
    expect(call?.[1]?.method).toBe('POST');
    const headers = call?.[1]?.headers as Record<string, string>;
    expect(headers['X-AutoBlog-Secret']).toBe('hook-secret');
    const payload = JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
    expect(payload).toMatchObject({
      id: article.id,
      title: article.title,
      slug: article.slug,
      metaDescription: article.metaDescription,
      contentHtml: article.contentHtml,
      faq: article.faq,
      tags: article.tags,
      status: 'published',
    });
    expect(payload.publishedAt).toEqual(expect.any(String));
    expect(payload).not.toHaveProperty('authSecret');
    expect((await repository.findKeyword(keyword.id))?.status).toBe('published');
  });

  it('includes featured image metadata and attribution in the webhook payload', async () => {
    const featuredImage: FeaturedImage = {
      url: 'https://images.pexels.com/photos/30/landscape.jpeg',
      alt: 'A sustainable garden',
      creditName: 'Garden Photographer',
      creditUrl: 'https://www.pexels.com/@garden',
      provider: 'pexels',
    };
    const { app, site, article } = await setup('webhook', 'hook-secret', featuredImage);
    const fetchMock = mockFetch(jsonResponse({ id: 'remote-image-1' }, 201));

    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site), {});
    expect(response.status).toBe(200);

    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(payload.featuredImage).toEqual(featuredImage);
    expect(payload).not.toHaveProperty('authSecret');
  });

  it('persists a readable error and preserves the draft after a webhook failure', async () => {
    const { app, repository, site, article, keyword } = await setup('webhook', 'do-not-leak');
    mockFetch(jsonResponse({ message: 'Receiver unavailable; echoed do-not-leak' }, 500));

    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site, 'published'), {});
    expect(response.status).toBe(502);
    const body = await response.json() as { ok: boolean; message: string; article: Article };
    expect(body.ok).toBe(false);
    expect(body.message).toContain('Receiver unavailable');
    expect(body.article.publishError).toContain('HTTP 500');
    expect(body.article.publishError).toContain('[redacted]');
    expect(body.article.status).toBe('draft');
    expect(JSON.stringify(body)).not.toContain('do-not-leak');
    expect((await repository.findArticle(article.id))?.publishError).toContain('Receiver unavailable');
    expect((await repository.findKeyword(keyword.id))?.status).toBe('pending');
  });

  it('supports remote drafts and lightweight connection tests', async () => {
    const { app, site, article } = await setup('webhook');
    const fetchMock = mockFetch(
      jsonResponse({ id: 55, url: 'https://content.example.com/draft' }),
      new Response(null, { status: 204 }),
    );
    const draftResponse = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site, 'draft'), {});
    const draft = await draftResponse.json() as { article: Article };
    expect(draft.article.status).toBe('draft');
    expect(draft.article.publishedAt).toBeUndefined();
    expect(draft.article.externalPostId).toBe('55');

    const testResponse = await app.request(`/api/sites/${site.id}/test`, { method: 'POST' }, {});
    const result = await testResponse.json() as ConnectionTestResult;
    expect(result.ok).toBe(true);
    const testCall = fetchMock.mock.calls[1];
    expect(JSON.parse(String(testCall?.[1]?.body))).toMatchObject({ test: true });
    expect((testCall?.[1]?.headers as Record<string, string>)['X-AutoBlog-Test']).toBe('true');
  });
});

describe('WordPress publishing', () => {
  it('uses Basic Auth and the posts endpoint, then stores WordPress metadata', async () => {
    const { app, site, article } = await setup('wordpress');
    const fetchMock = mockFetch(jsonResponse({
      id: 987,
      link: 'https://wordpress.example.com/sustainable-living',
    }, 201));

    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site, 'published'), {});
    expect(response.status).toBe(200);
    const body = await response.json() as { article: Article };
    expect(body.article).toMatchObject({
      status: 'published',
      externalPostId: '987',
      publishedUrl: 'https://wordpress.example.com/sustainable-living',
    });

    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toBe('https://wordpress.example.com/wp-json/wp/v2/posts');
    const headers = call?.[1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${btoa('editor:application password')}`);
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      title: article.title,
      slug: article.slug,
      content: article.contentHtml,
      excerpt: article.metaDescription,
      status: 'published',
    });
  });

  it('reports diagnostic details and truncates raw HTML for an invalid success response', async () => {
    const { app, site, article } = await setup('wordpress');
    const finalUrl = 'https://wordpress.example.com/wp-login.php?redirect_to=post';
    const rawBody = `<html>challenge${'x'.repeat(400)}TAIL_MUST_NOT_APPEAR</html>`;
    const fetchMock = mockFetch(responseAt(rawBody, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=UTF-8' },
    }, finalUrl));

    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site, 'published'), {});
    expect(response.status).toBe(502);
    const body = await response.json() as { message: string; article: Article };
    expect(body.message).toContain('HTTP 200');
    expect(body.message).toContain(`final URL: ${finalUrl}`);
    expect(body.message).toContain('content-type: text/html; charset=UTF-8');
    expect(body.message).toContain(rawBody.slice(0, 300));
    expect(body.message).not.toContain('TAIL_MUST_NOT_APPEAR');
    expect(body.article.status).toBe('draft');
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe('manual');
  });

  it('shows the raw JSON shape when a 2xx response is missing a post link', async () => {
    const { app, site, article } = await setup('wordpress');
    const finalUrl = 'https://wordpress.example.com/wp-json/wp/v2/posts?final=1';
    const rawBody = JSON.stringify({ id: 987, message: 'Created without a link' });
    mockFetch(responseAt(rawBody, {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    }, finalUrl));

    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site, 'published'), {});
    expect(response.status).toBe(502);
    const body = await response.json() as { message: string };
    expect(body.message).toContain('HTTP 201');
    expect(body.message).toContain(`final URL: ${finalUrl}`);
    expect(body.message).toContain('content-type: application/json');
    expect(body.message).toContain(rawBody);
  });

  it('strips trailing slashes and refuses to follow a POST redirect', async () => {
    const { app, repository, site, article } = await setup('wordpress');
    await repository.updateSite(site.id, { apiUrl: 'https://wordpress.example.com///' });
    const location = 'https://wordpress.example.com/wp-login.php';
    const fetchMock = mockFetch(responseAt('Redirecting to login', {
      status: 302,
      headers: { 'Content-Type': 'text/plain', Location: location },
    }, 'https://wordpress.example.com/wp-json/wp/v2/posts'));

    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site, 'published'), {});
    expect(response.status).toBe(502);
    const body = await response.json() as { message: string };
    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toBe('https://wordpress.example.com/wp-json/wp/v2/posts');
    expect(call?.[1]?.redirect).toBe('manual');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(body.message).toContain('HTTP 302');
    expect(body.message).toContain(location);
    expect(body.message).toContain('POST');
    expect(body.message).toContain('GET');
  });

  it('returns a readable authentication error without exposing the app password', async () => {
    const { app, repository, site, article } = await setup('wordpress');
    mockFetch(jsonResponse({ message: 'Invalid credentials' }, 401));

    const response = await app.request(`/api/articles/${article.id}/publish`, publishRequest(site, 'published'), {});
    expect(response.status).toBe(502);
    const body = await response.json() as { article: Article; message: string };
    expect(body.message).toContain('authentication failed');
    expect(body.article.publishError).toContain('HTTP 401');
    expect(JSON.stringify(body)).not.toContain('editor:application password');
    expect(JSON.stringify(body)).not.toContain(btoa('editor:application password'));
    expect((await repository.findArticle(article.id))?.status).toBe('draft');
  });

  it('tests WordPress authentication against users/me and handles missing credentials', async () => {
    const { app, repository, site } = await setup('wordpress');
    const fetchMock = mockFetch(jsonResponse({ id: 1, name: 'Editor' }));
    const response = await app.request(`/api/sites/${site.id}/test`, { method: 'POST' }, {});
    expect(await response.json()).toMatchObject({ ok: true });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://wordpress.example.com/wp-json/wp/v2/users/me?context=edit');

    await repository.updateSite(site.id, { authSecret: null });
    fetchMock.mockClear();
    const missing = await app.request(`/api/sites/${site.id}/test`, { method: 'POST' }, {});
    expect(await missing.json()).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
