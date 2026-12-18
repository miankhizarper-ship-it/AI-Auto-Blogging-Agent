import { StorageError } from '../../lib/errors';
import type { MongoCollection, MongoDocument, MongoFindOptions } from './MongoCollection';
import { cleanDocument } from './MongoCollection';
import {
  MONGODB_DATA_API_TIMEOUT_MESSAGE,
  MONGODB_OPERATION_TIMEOUT_MS,
  withMongoTimeout,
} from './timeout';

interface DataApiOptions {
  baseUrl: string;
  apiKey: string;
  dataSource: string;
  database: string;
  fetch: typeof fetch;
  timeoutMs?: number;
}

/** Atlas Data API HTTPS adapter, suitable for Cloudflare Workers. */
export class DataApiCollection<T> implements MongoCollection<T> {
  constructor(
    private readonly collectionName: string,
    private readonly options: DataApiOptions,
  ) {}

  private async request(action: string, body: MongoDocument): Promise<MongoDocument> {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    const endpoint = base.endsWith('/action') ? `${base}/${action}` : `${base}/action/${action}`;
    try {
      return await withMongoTimeout(async (signal) => {
        const response = await this.options.fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'api-key': this.options.apiKey,
          },
          body: JSON.stringify({
            dataSource: this.options.dataSource,
            database: this.options.database,
            collection: this.collectionName,
            ...body,
          }),
          signal,
        });
        const payload = (await response.json().catch(() => {
          if (signal.aborted) throw signal.reason;
          return null;
        })) as MongoDocument | null;
        if (!response.ok || payload?.error) {
          const rawMessage = typeof payload?.error === 'string'
            ? payload.error
            : typeof payload?.message === 'string'
              ? payload.message
              : '';
          const redacted = this.options.apiKey ? rawMessage.split(this.options.apiKey).join('[redacted]') : rawMessage;
          const detail = redacted.slice(0, 240);
          throw new StorageError(`MongoDB Data API returned HTTP ${response.status}${detail ? `: ${detail}` : '.'}`);
        }
        return payload ?? {};
      }, this.options.timeoutMs ?? MONGODB_OPERATION_TIMEOUT_MS, MONGODB_DATA_API_TIMEOUT_MESSAGE);
    } catch (error) {
      if (error instanceof StorageError) throw error;
      throw new StorageError('Could not reach MongoDB Atlas Data API. Check the URL, key, and network connection.');
    }
  }

  async find(filter: MongoDocument = {}, options: MongoFindOptions = {}): Promise<T[]> {
    const result = await this.request('find', {
      filter,
      sort: options.sort ?? { createdAt: -1 },
      limit: options.limit ?? 1_000,
    });
    const documents = Array.isArray(result.documents) ? result.documents : [];
    return documents
      .map((document) => cleanDocument<T>(document as MongoDocument))
      .filter((document): document is T => Boolean(document));
  }

  async findOne(filter: MongoDocument): Promise<T | undefined> {
    const result = await this.request('findOne', { filter });
    return cleanDocument<T>(result.document as MongoDocument | null);
  }

  async findOneAndUpdate(
    filter: MongoDocument,
    update: MongoDocument,
    options: { sort?: MongoDocument; upsert?: boolean } = {},
  ): Promise<T | undefined> {
    const result = await this.request('findOneAndUpdate', {
      filter,
      update,
      sort: options.sort ?? { createdAt: 1 },
      returnDocument: 'after',
      upsert: options.upsert ?? false,
    });
    const document = result.document ?? result.value ?? (result.id ? result : null);
    return cleanDocument<T>(document as MongoDocument | null);
  }

  async insert(document: T): Promise<T> {
    await this.request('insertOne', { document: document as unknown as MongoDocument });
    return document;
  }

  async update(id: string, set: MongoDocument, unset: string[] = []): Promise<T | undefined> {
    const update: MongoDocument = {};
    if (Object.keys(set).length) update.$set = set;
    if (unset.length) update.$unset = Object.fromEntries(unset.map((field) => [field, '']));
    if (!Object.keys(update).length) return this.findOne({ id });
    const result = await this.request('updateOne', { filter: { id }, update });
    if (result.matchedCount === 0) return undefined;
    return this.findOne({ id });
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.request('deleteOne', { filter: { id } });
    return result.deletedCount === 1;
  }
}
