import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { StorageError } from '../src/lib/errors';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';

const origin = 'https://blog.example.com';
const env = { ALLOWED_ORIGINS: origin };

describe('API error response resilience', () => {
  it('attaches allowed CORS headers to storage errors on every MongoDB-backed read route', async () => {
    const routes: Array<{
      path: string;
      fail: (repository: InMemoryRepository) => void;
    }> = [
      { path: '/api/articles', fail: (repository) => {
        vi.spyOn(repository, 'listArticles').mockRejectedValue(new StorageError('MongoDB operation timed out'));
      } },
      { path: '/api/keywords', fail: (repository) => {
        vi.spyOn(repository, 'listKeywords').mockRejectedValue(new StorageError('MongoDB operation timed out'));
      } },
      { path: '/api/sites', fail: (repository) => {
        vi.spyOn(repository, 'listSites').mockRejectedValue(new StorageError('MongoDB operation timed out'));
      } },
      { path: '/api/automation/runs', fail: (repository) => {
        vi.spyOn(repository, 'listAutomationRuns').mockRejectedValue(new StorageError('MongoDB operation timed out'));
      } },
      { path: '/api/settings', fail: (repository) => {
        vi.spyOn(repository, 'getSettings').mockRejectedValue(new StorageError('MongoDB operation timed out'));
      } },
    ];

    for (const route of routes) {
      const repository = new InMemoryRepository();
      route.fail(repository);
      const response = await createApp(repository).request(route.path, {
        headers: { Origin: origin },
      }, env);
      expect(response.status, route.path).toBe(503);
      expect(response.headers.get('Access-Control-Allow-Origin'), route.path).toBe(origin);
      expect(await response.json(), route.path).toMatchObject({
        error: { code: 'STORAGE_ERROR', message: 'MongoDB operation timed out' },
      });
    }
  });

  it('attaches CORS to repository-initialization errors and unexpected 500 responses', async () => {
    const misconfigured = await createApp().request('/api/sites', {
      headers: { Origin: origin },
    }, { ...env, STORAGE_DRIVER: 'mongodb' });
    expect(misconfigured.status).toBe(503);
    expect(misconfigured.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(await misconfigured.json()).toMatchObject({
      error: { code: 'MONGODB_NOT_CONFIGURED' },
    });

    const repository = new InMemoryRepository();
    vi.spyOn(repository, 'listSites').mockRejectedValue(new Error('sensitive driver detail'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failed = await createApp(repository).request('/api/sites', {
      headers: { Origin: origin },
    }, env);
    expect(failed.status).toBe(500);
    expect(failed.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(await failed.json()).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
    expect(log).toHaveBeenCalled();
  });

  it('preserves preflight behavior and does not allow an unlisted origin', async () => {
    const app = createApp(new InMemoryRepository());
    const preflight = await app.request('/api/sites', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
      },
    }, env);
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('GET');

    const disallowed = await app.request('/api/sites', {
      headers: { Origin: 'https://unlisted.example.com' },
    }, env);
    expect(disallowed.status).toBe(200);
    expect(disallowed.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
