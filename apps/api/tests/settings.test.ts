import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { decryptSecret, encryptSecret } from '../src/lib/encryption';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import { MongoRepository } from '../src/repositories/MongoRepository';
import { defaultSettings } from '../src/services/settings';
import type { Env, PublicSettings } from '../src/types';

const ENCRYPTION_KEY = btoa('0123456789abcdef0123456789abcdef');
const env: Env = { ENCRYPTION_KEY };
const password = 'abcd efgh ijkl mnop';
const webhookSecret = 'hook-plaintext-secret';

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

function putSettings(body: unknown) {
  return {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  } as RequestInit;
}

const completePayload = {
  wordpress: {
    siteUrl: 'https://wordpress.example.com',
    username: 'editor',
    applicationPassword: password,
    defaultStatus: 'published',
  },
  webhook: {
    apiUrl: 'https://hooks.example.com/global',
    authSecret: webhookSecret,
  },
  editorial: {
    defaultTone: 'Conversational',
    defaultLanguage: 'English',
    defaultWordCount: 900,
    rotateArchetypes: true,
    recentArticleLimit: 4,
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DB-backed settings API', () => {
  it('returns safe defaults without requiring storage secrets or an encryption key', async () => {
    const app = createApp(new InMemoryRepository());
    const response = await app.request('/api/settings', {}, {});
    expect(response.status).toBe(200);
    const body = await response.json() as PublicSettings;
    expect(body).toMatchObject({
      wordpress: {
        siteUrl: '',
        username: '',
        applicationPassword: null,
        hasApplicationPassword: false,
        defaultStatus: 'draft',
      },
      webhook: null,
      editorial: {
        defaultTone: 'Professional',
        defaultLanguage: 'English',
        defaultWordCount: 1200,
        rotateArchetypes: true,
        recentArticleLimit: 6,
      },
      createdAt: null,
      updatedAt: null,
    });
  });

  it('requires ENCRYPTION_KEY, encrypts secrets, and returns masks only', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const missing = await app.request('/api/settings', putSettings({ editorial: { defaultWordCount: 800 } }), {});
    expect(missing.status).toBe(503);
    expect(await missing.json()).toMatchObject({ error: { code: 'ENCRYPTION_KEY_NOT_CONFIGURED' } });

    const response = await app.request('/api/settings', putSettings(completePayload), env);
    expect(response.status).toBe(200);
    const body = await response.json() as PublicSettings;
    expect(body.wordpress).toMatchObject({
      siteUrl: 'https://wordpress.example.com',
      username: 'editor',
      applicationPassword: '••••••••',
      hasApplicationPassword: true,
      defaultStatus: 'published',
    });
    expect(body.webhook).toMatchObject({ authSecret: '••••••••', hasSecret: true });
    expect(body.editorial.defaultWordCount).toBe(900);
    expect(JSON.stringify(body)).not.toContain(password);
    expect(JSON.stringify(body)).not.toContain(webhookSecret);
    expect(JSON.stringify(body)).not.toContain('ciphertext');

    const internal = await repository.getSettings();
    expect(internal?.wordpress.applicationPassword).toMatchObject({ version: 1, algorithm: 'AES-GCM' });
    expect(internal?.webhook?.authSecret).toMatchObject({ version: 1, algorithm: 'AES-GCM' });
    expect(JSON.stringify(internal)).not.toContain(password);
    expect(JSON.stringify(internal)).not.toContain(webhookSecret);
    await expect(decryptSecret(internal!.wordpress.applicationPassword!, env)).resolves.toBe(password);
    await expect(decryptSecret(internal!.webhook!.authSecret!, env)).resolves.toBe(webhookSecret);

    const readBack = await app.request('/api/settings', {}, {});
    const publicReadBack = await readBack.json() as PublicSettings;
    expect(publicReadBack.wordpress.applicationPassword).toBe('••••••••');
    expect(JSON.stringify(publicReadBack)).not.toContain(internal!.wordpress.applicationPassword!.ciphertext);
  });

  it('preserves blank secrets, removes explicit nulls, and supports webhook removal', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    await app.request('/api/settings', putSettings(completePayload), env);
    const initial = await repository.getSettings();
    const ciphertext = initial?.wordpress.applicationPassword?.ciphertext;

    const preserved = await app.request('/api/settings', putSettings({
      wordpress: { username: 'new-editor', applicationPassword: '' },
    }), env);
    expect(preserved.status).toBe(200);
    expect((await repository.getSettings())?.wordpress.applicationPassword?.ciphertext).toBe(ciphertext);
    expect((await repository.getSettings())?.wordpress.username).toBe('new-editor');

    const removed = await app.request('/api/settings', putSettings({
      wordpress: { applicationPassword: null },
      webhook: null,
    }), env);
    const publicBody = await removed.json() as PublicSettings;
    expect(publicBody.wordpress.hasApplicationPassword).toBe(false);
    expect(publicBody.wordpress.applicationPassword).toBeNull();
    expect(publicBody.webhook).toBeNull();
    expect((await repository.getSettings())?.wordpress.applicationPassword).toBeUndefined();
    expect((await repository.getSettings())?.webhook).toBeUndefined();
  });

  it('tests decrypted WordPress credentials and redacts upstream secret echoes', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    await app.request('/api/settings', putSettings({ wordpress: completePayload.wordpress }), env);
    const auth = `editor:${password}`;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ id: 1, name: 'Editor' }))
      .mockResolvedValueOnce(jsonResponse({ message: `failed ${password} ${btoa(auth)}` }, 500));
    vi.stubGlobal('fetch', fetchMock);

    const success = await app.request('/api/settings/wordpress/test', { method: 'POST' }, env);
    expect(success.status).toBe(200);
    expect(await success.json()).toMatchObject({ ok: true });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://wordpress.example.com/wp-json/wp/v2/users/me?context=edit');
    expect((fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe(`Basic ${btoa(auth)}`);

    const failure = await app.request('/api/settings/wordpress/test', { method: 'POST' }, env);
    const failureBody = await failure.json() as { ok: boolean; message: string };
    expect(failureBody.ok).toBe(false);
    expect(failureBody.message).toContain('[redacted]');
    expect(JSON.stringify(failureBody)).not.toContain(password);
    expect(JSON.stringify(failureBody)).not.toContain(btoa(auth));
    expect(JSON.stringify(failureBody)).not.toContain(ENCRYPTION_KEY);
  });

  it('validates incomplete WordPress settings and malformed encryption keys', async () => {
    const app = createApp(new InMemoryRepository());
    const incomplete = await app.request('/api/settings/wordpress/test', { method: 'POST' }, env);
    expect(incomplete.status).toBe(400);
    expect(await incomplete.json()).toMatchObject({ error: { code: 'WORDPRESS_SETTINGS_INCOMPLETE' } });

    const invalid = await app.request('/api/settings', putSettings(
      { editorial: { defaultWordCount: 800 } },
    ), { ENCRYPTION_KEY: 'too-short' });
    expect(invalid.status).toBe(503);
    expect(await invalid.json()).toMatchObject({ error: { code: 'ENCRYPTION_KEY_INVALID' } });
  });
});

describe('MongoDB settings collection', () => {
  it('upserts the global settings document with ciphertext only', async () => {
    const settings = defaultSettings('2026-12-18T12:00:00.000Z');
    settings.wordpress = {
      siteUrl: 'https://wordpress.example.com',
      username: 'editor',
      defaultStatus: 'draft',
      applicationPassword: await encryptSecret(password, env),
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      document: { _id: 'internal-id', ...settings },
    }));
    const repository = new MongoRepository({
      dataApiUrl: 'https://data.example.com/app/test/endpoint/data/v1',
      dataApiKey: 'data-api-key',
      fetch: fetchMock,
    });

    await expect(repository.saveSettings(settings)).resolves.toMatchObject({ id: 'global' });
    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toMatch(/\/action\/findOneAndUpdate$/);
    const bodyText = String(call?.[1]?.body);
    const body = JSON.parse(bodyText) as Record<string, any>;
    expect(body).toMatchObject({
      collection: 'settings',
      filter: { id: 'global' },
      upsert: true,
      returnDocument: 'after',
      update: { $set: { id: 'global' } },
    });
    expect(body.update.$set.wordpress.applicationPassword.algorithm).toBe('AES-GCM');
    expect(bodyText).not.toContain(password);
  });
});
