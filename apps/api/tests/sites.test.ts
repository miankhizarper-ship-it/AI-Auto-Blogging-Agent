import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index';
import { AUTH_SECRET_MASK } from '../src/lib/sites';
import { InMemoryRepository } from '../src/repositories/InMemoryRepository';
import type { PublicSite } from '../src/types';

function jsonRequest(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

describe('Sites CRUD and credential masking', () => {
  it('creates, lists, updates, and deletes sites without exposing raw secrets', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);

    const createdResponse = await app.request('/api/sites', jsonRequest('POST', {
      name: 'Marketing Webhook',
      platform: 'webhook',
      apiUrl: 'https://hooks.example.com/autoblog',
      authSecret: 'super-secret-value',
      defaultTone: 'Technical',
      language: 'English',
      defaultStatus: 'published',
    }), {});
    expect(createdResponse.status).toBe(201);
    const created = await createdResponse.json() as PublicSite;
    expect(created).toMatchObject({
      name: 'Marketing Webhook',
      defaultTone: 'Technical',
      defaultStatus: 'published',
      hasSecret: true,
      authSecret: AUTH_SECRET_MASK,
    });
    expect(JSON.stringify(created)).not.toContain('super-secret-value');
    expect((await repository.findSite(created.id))?.authSecret).toBe('super-secret-value');

    const listResponse = await app.request('/api/sites', {}, {});
    const listed = await listResponse.json() as PublicSite[];
    expect(listed).toHaveLength(1);
    expect(listed[0]?.authSecret).toBe(AUTH_SECRET_MASK);
    expect(JSON.stringify(listed)).not.toContain('super-secret-value');

    // Blank edit-form values preserve the existing secret.
    const preservedResponse = await app.request(`/api/sites/${created.id}`, jsonRequest('PATCH', {
      name: 'Updated Webhook',
      authSecret: '',
    }), {});
    expect(preservedResponse.status).toBe(200);
    expect((await repository.findSite(created.id))?.authSecret).toBe('super-secret-value');
    expect((await preservedResponse.json() as PublicSite).name).toBe('Updated Webhook');
    expect(await repository.findSite(created.id)).toMatchObject({
      defaultStatus: 'published',
      defaultTone: 'Technical',
    });

    const replacedResponse = await app.request(`/api/sites/${created.id}`, jsonRequest('PATCH', {
      authSecret: 'replacement-secret',
    }), {});
    const replaced = await replacedResponse.json() as PublicSite;
    expect(replaced.authSecret).toBe(AUTH_SECRET_MASK);
    expect(JSON.stringify(replaced)).not.toContain('replacement-secret');
    expect((await repository.findSite(created.id))?.authSecret).toBe('replacement-secret');

    const clearedResponse = await app.request(`/api/sites/${created.id}`, jsonRequest('PATCH', {
      authSecret: null,
    }), {});
    const cleared = await clearedResponse.json() as PublicSite;
    expect(cleared).toMatchObject({ hasSecret: false, authSecret: null });
    expect((await repository.findSite(created.id))?.authSecret).toBeUndefined();

    const deleteResponse = await app.request(`/api/sites/${created.id}`, { method: 'DELETE' }, {});
    expect(deleteResponse.status).toBe(200);
    expect(await repository.listSites()).toHaveLength(0);
    const missingResponse = await app.request(`/api/sites/${created.id}`, { method: 'DELETE' }, {});
    expect(missingResponse.status).toBe(404);
  });

  it('validates site input and applies safe defaults', async () => {
    const repository = new InMemoryRepository();
    const app = createApp(repository);
    const invalid = await app.request('/api/sites', jsonRequest('POST', {
      name: 'Bad URL',
      platform: 'wordpress',
      apiUrl: 'https://user:password@example.com',
    }), {});
    expect(invalid.status).toBe(400);

    const response = await app.request('/api/sites', jsonRequest('POST', {
      name: 'Minimal Site',
      platform: 'webhook',
      apiUrl: 'https://hooks.example.com/minimal',
    }), {});
    expect(response.status).toBe(201);
    const site = await response.json() as PublicSite;
    expect(site).toMatchObject({
      defaultTone: 'Professional',
      language: 'English',
      defaultStatus: 'draft',
      hasSecret: false,
      authSecret: null,
    });
  });

  it('reads current default-site state after edits, deletion, and recreation', async () => {
    const repository = new InMemoryRepository();
    const original = await repository.getOrCreateDefaultSite();
    await repository.updateSite(original.id, {
      name: 'Configured Default',
      authSecret: 'new-default-secret',
    });
    expect(await repository.getOrCreateDefaultSite()).toMatchObject({
      name: 'Configured Default',
      authSecret: 'new-default-secret',
    });

    await repository.deleteSite(original.id);
    const recreated = await repository.getOrCreateDefaultSite();
    expect(recreated).toMatchObject({ id: original.id, name: 'Default Site' });
    expect(recreated.authSecret).toBeUndefined();
    expect(await repository.findSite(original.id)).toEqual(recreated);
  });
});
