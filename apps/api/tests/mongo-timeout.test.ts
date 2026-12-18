import type { MongoClient, MongoClientOptions } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { StorageError } from '../src/lib/errors';
import { MongoRepository } from '../src/repositories/MongoRepository';
import { MongoDriverConnection } from '../src/repositories/mongo/DriverCollection';

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeDriverClient() {
  const findOne = vi.fn<(
    filter: unknown,
    options?: { signal?: AbortSignal; maxTimeMS?: number },
  ) => Promise<unknown>>();
  findOne.mockResolvedValue(null);
  const collection = { findOne };
  const db = { collection: vi.fn(() => collection) };
  const connect = vi.fn<() => Promise<MongoClient>>();
  const close = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const client = { connect, db: () => db, close } as unknown as MongoClient;
  connect.mockResolvedValue(client);
  return { client, connect, close, findOne };
}

function factoryFor(fixtures: Array<ReturnType<typeof fakeDriverClient>>) {
  let index = 0;
  return vi.fn<(connectionString: string, options: MongoClientOptions) => MongoClient>(() => {
    const fixture = fixtures[index];
    index += 1;
    if (!fixture) throw new Error('Unexpected extra MongoDB client initialization');
    return fixture.client;
  });
}

describe('MongoDB timeouts and connection lifecycle', () => {
  it('aborts a hung Data API request and returns a CORS-readable JSON 503', async () => {
    const origin = 'https://blog.example.com';
    let requestSignal: AbortSignal | undefined;
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockImplementation((_input, init) => {
        requestSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => undefined);
      });
    const repository = new MongoRepository({
      dataApiUrl: 'https://data.example.com',
      dataApiKey: 'data-api-key',
      fetch: fetchMock,
      operationTimeoutMs: 15,
    });

    const response = await createApp(repository).request('/api/sites', {
      headers: { Origin: origin },
    }, { ALLOWED_ORIGINS: origin });
    expect(response.status).toBe(503);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(await response.json()).toMatchObject({
      error: { code: 'STORAGE_ERROR', message: expect.stringContaining('timed out') },
    });
    expect(requestSignal?.aborted).toBe(true);
  });

  it('includes Data API response-body reading in the operation deadline', async () => {
    const response = new Response('{}', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    vi.spyOn(response, 'json').mockReturnValue(new Promise(() => undefined));
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(response);
    const repository = new MongoRepository({
      dataApiUrl: 'https://data.example.com',
      dataApiKey: 'data-api-key',
      fetch: fetchMock,
      operationTimeoutMs: 15,
    });

    await expect(repository.listArticles()).rejects.toBeInstanceOf(StorageError);
  });

  it('coalesces in-flight driver connections and applies connection/query limits', async () => {
    const fixture = fakeDriverClient();
    const connected = deferred<MongoClient>();
    fixture.connect.mockReturnValue(connected.promise);
    const factoryCalled = deferred<void>();
    const factory = vi.fn<(connectionString: string, options: MongoClientOptions) => MongoClient>(() => {
      factoryCalled.resolve();
      return fixture.client;
    });
    const connection = new MongoDriverConnection('mongodb://example.test', 'blog', {
      clientFactory: factory,
      connectTimeoutMs: 100,
      operationTimeoutMs: 100,
    });
    const sites = connection.collection<{ id: string }>('sites');

    const first = sites.findOne({ id: 'first' });
    const second = sites.findOne({ id: 'second' });
    await factoryCalled.promise;
    expect(factory).toHaveBeenCalledTimes(1);
    expect(fixture.connect).toHaveBeenCalledTimes(1);
    connected.resolve(fixture.client);

    await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined]);
    expect(fixture.findOne).toHaveBeenCalledTimes(2);
    expect(factory.mock.calls[0]?.[1]).toMatchObject({
      connectTimeoutMS: 100,
      serverSelectionTimeoutMS: 100,
      socketTimeoutMS: 100,
      waitQueueTimeoutMS: 100,
    });
    for (const call of fixture.findOne.mock.calls) {
      expect(call[1]).toMatchObject({
        maxTimeMS: 100,
        signal: expect.any(AbortSignal),
      });
    }
  });

  it('aborts a hung query and replaces the cached client after timeout', async () => {
    const first = fakeDriverClient();
    const second = fakeDriverClient();
    let querySignal: AbortSignal | undefined;
    first.findOne.mockImplementation((_filter, options) => {
      querySignal = options?.signal;
      return new Promise(() => undefined);
    });
    const factory = factoryFor([first, second]);
    const connection = new MongoDriverConnection('mongodb://example.test', 'blog', {
      clientFactory: factory,
      connectTimeoutMs: 100,
      operationTimeoutMs: 15,
    });
    const sites = connection.collection('sites');

    await expect(sites.findOne({})).rejects.toMatchObject({
      name: 'StorageError',
      message: expect.stringContaining('timed out'),
    });
    expect(querySignal?.aborted).toBe(true);
    expect(first.close).toHaveBeenCalled();

    await expect(sites.findOne({})).resolves.toBeUndefined();
    expect(factory).toHaveBeenCalledTimes(2);
    expect(second.findOne).toHaveBeenCalledTimes(1);
    expect(second.close).not.toHaveBeenCalled();
  });

  it('times out client initialization and does not reuse the failed promise', async () => {
    const first = fakeDriverClient();
    const second = fakeDriverClient();
    const lateConnection = deferred<MongoClient>();
    first.connect.mockReturnValue(lateConnection.promise);
    const factory = factoryFor([first, second]);
    const connection = new MongoDriverConnection('mongodb://example.test', 'blog', {
      clientFactory: factory,
      connectTimeoutMs: 15,
      operationTimeoutMs: 100,
    });
    const sites = connection.collection('sites');

    await expect(sites.findOne({})).rejects.toMatchObject({
      name: 'StorageError',
      message: expect.stringContaining('connection timed out'),
    });
    await expect(sites.findOne({})).resolves.toBeUndefined();
    expect(factory).toHaveBeenCalledTimes(2);

    // Resolve the abandoned socket after the replacement is active. Its stale
    // completion must not evict or close the healthy replacement client.
    lateConnection.resolve(first.client);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(sites.findOne({})).resolves.toBeUndefined();
    expect(factory).toHaveBeenCalledTimes(2);
    expect(second.close).not.toHaveBeenCalled();
  });
});
