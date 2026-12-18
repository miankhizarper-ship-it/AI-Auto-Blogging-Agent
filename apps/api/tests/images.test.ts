import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import { fetchFeaturedImage } from '../src/services/images';
import type { Env, SystemCapabilities } from '../src/types';

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

const pexelsPayload = {
  photos: [{
    src: { landscape: 'https://images.pexels.com/photos/10/landscape.jpeg' },
    alt: '  Mountain   landscape at sunrise ',
    photographer: ' Jane   Doe ',
    photographer_url: 'https://www.pexels.com/@jane',
  }],
};

const unsplashPayload = {
  results: [{
    urls: { regular: 'https://images.unsplash.com/photo-10?width=1200' },
    alt_description: null,
    description: '  Ocean   sunset ',
    user: { name: ' John   Smith ', links: { html: 'https://unsplash.com/@john' } },
  }],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchFeaturedImage', () => {
  it('maps Pexels landscape results and sends the expected query and authorization', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(pexelsPayload));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const image = await fetchFeaturedImage('  mountain   hiking  ', {
      IMAGE_PROVIDER: 'pexels',
      PEXELS_API_KEY: 'pexels-secret',
    });

    expect(image).toEqual({
      url: 'https://images.pexels.com/photos/10/landscape.jpeg',
      alt: 'Mountain landscape at sunrise',
      creditName: 'Jane Doe',
      creditUrl: 'https://www.pexels.com/@jane',
      provider: 'pexels',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0];
    const url = new URL(String(call?.[0]));
    expect(`${url.origin}${url.pathname}`).toBe('https://api.pexels.com/v1/search');
    expect(url.searchParams.get('query')).toBe('mountain   hiking');
    expect(url.searchParams.get('per_page')).toBe('1');
    expect(url.searchParams.get('orientation')).toBe('landscape');
    expect(call?.[1]?.headers).toMatchObject({ Authorization: 'pexels-secret', Accept: 'application/json' });
    expect(call?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(warn).not.toHaveBeenCalled();
  });

  it('maps Unsplash results, description fallback, attribution, and Client-ID auth', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(unsplashPayload));
    vi.stubGlobal('fetch', fetchMock);

    const image = await fetchFeaturedImage('ocean sunset', {
      IMAGE_PROVIDER: 'unsplash',
      UNSPLASH_ACCESS_KEY: 'unsplash-secret',
    });

    expect(image).toEqual({
      url: 'https://images.unsplash.com/photo-10?width=1200',
      alt: 'Ocean sunset',
      creditName: 'John Smith',
      creditUrl: 'https://unsplash.com/@john',
      provider: 'unsplash',
    });
    const call = fetchMock.mock.calls[0];
    const url = new URL(String(call?.[0]));
    expect(`${url.origin}${url.pathname}`).toBe('https://api.unsplash.com/search/photos');
    expect(url.searchParams.get('query')).toBe('ocean sunset');
    expect(url.searchParams.get('per_page')).toBe('1');
    expect(url.searchParams.get('orientation')).toBe('landscape');
    expect(call?.[1]?.headers).toMatchObject({
      Authorization: 'Client-ID unsplash-secret',
      'Accept-Version': 'v1',
    });
  });

  it('returns undefined without fetching for none or missing provider credentials', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(fetchFeaturedImage('topic', { IMAGE_PROVIDER: 'none' })).resolves.toBeUndefined();
    await expect(fetchFeaturedImage('topic', { IMAGE_PROVIDER: 'pexels' })).resolves.toBeUndefined();
    await expect(fetchFeaturedImage('topic', {
      IMAGE_PROVIDER: 'unsplash', UNSPLASH_ACCESS_KEY: '   ',
    })).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(3);
    expect(warn.mock.calls.flat().join(' ')).toContain('continuing without a featured image');
  });

  it('handles empty results from both providers without throwing', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ photos: [] }))
      .mockResolvedValueOnce(jsonResponse({ results: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(fetchFeaturedImage('nothing', {
      IMAGE_PROVIDER: 'pexels', PEXELS_API_KEY: 'pexels-secret',
    })).resolves.toBeUndefined();
    await expect(fetchFeaturedImage('nothing', {
      IMAGE_PROVIDER: 'unsplash', UNSPLASH_ACCESS_KEY: 'unsplash-secret',
    })).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('contains network, HTTP, and timeout failures and redacts warning output', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('socket echoed pexels-secret'))
      .mockResolvedValueOnce(jsonResponse({ message: 'rate limited unsplash-secret' }, 429))
      .mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(fetchFeaturedImage('topic', {
      IMAGE_PROVIDER: 'pexels', PEXELS_API_KEY: 'pexels-secret',
    })).resolves.toBeUndefined();
    await expect(fetchFeaturedImage('topic', {
      IMAGE_PROVIDER: 'unsplash', UNSPLASH_ACCESS_KEY: 'unsplash-secret',
    })).resolves.toBeUndefined();
    await expect(fetchFeaturedImage('topic', {
      IMAGE_PROVIDER: 'pexels', PEXELS_API_KEY: 'pexels-secret',
    })).resolves.toBeUndefined();

    const warnings = warn.mock.calls.flat().join(' ');
    expect(warnings).toContain('HTTP 429');
    expect(warnings).toContain('TimeoutError');
    expect(warnings).not.toContain('pexels-secret');
    expect(warnings).not.toContain('unsplash-secret');
    expect(warnings).not.toContain('socket echoed');
  });

  it('rejects unsafe image URLs instead of persisting them', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      photos: [{ src: { landscape: 'javascript:alert(1)' }, alt: 'Unsafe' }],
    })));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(fetchFeaturedImage('topic', {
      IMAGE_PROVIDER: 'pexels', PEXELS_API_KEY: 'secret',
    })).resolves.toBeUndefined();
  });
});

describe('GET /api/automation/capabilities', () => {
  it('reports active configuration without credentials or storage dependency', async () => {
    const app = createApp(new InMemoryRepository());
    const active = await app.request('/api/automation/capabilities', {}, {
      GROQ_MODEL: 'runtime-model-from-env',
      IMAGE_PROVIDER: 'pexels',
      PEXELS_API_KEY: 'never-return-this-key',
      AUTOPILOT_ENABLED: 'true',
      STORAGE_DRIVER: 'mongodb',
    } satisfies Env);
    expect(active.status).toBe(200);
    const activeBody = await active.json() as SystemCapabilities;
    expect(activeBody).toEqual({
      activeProvider: 'groq',
      model: 'runtime-model-from-env',
      imageProvider: 'pexels',
      imagesActive: true,
      storageDriver: 'mongodb',
      autopilotEnabled: true,
      jsonMode: true,
    });
    expect(JSON.stringify(activeBody)).not.toContain('never-return-this-key');

    const missing = await app.request('/api/automation/capabilities', {}, {
      IMAGE_PROVIDER: 'unsplash',
      AUTOPILOT_ENABLED: 'false',
    } satisfies Env);
    expect(missing.status).toBe(200);
    expect(await missing.json()).toEqual({
      activeProvider: 'groq',
      model: 'llama-3.3-70b-versatile',
      imageProvider: 'unsplash',
      imagesActive: false,
      storageDriver: 'memory',
      autopilotEnabled: false,
      jsonMode: true,
    });
  });

  it('exposes the same live runtime metadata on health without reading storage', async () => {
    const app = createApp(new InMemoryRepository());
    const response = await app.request('/api/health', {}, {
      GROQ_MODEL: 'health-model-from-env',
      STORAGE_DRIVER: 'mongodb',
      AUTOPILOT_ENABLED: 'true',
    } satisfies Env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      activeProvider: 'groq',
      model: 'health-model-from-env',
      imageProvider: 'none',
      imagesActive: false,
      storageDriver: 'mongodb',
      autopilotEnabled: true,
      jsonMode: true,
    });
  });
});
