import type {
  Abortable,
  Collection,
  Db,
  DeleteOptions,
  Document,
  FindOneAndUpdateOptions,
  FindOneOptions,
  FindOptions,
  InsertOneOptions,
  MongoClient,
  MongoClientOptions,
  Sort,
  UpdateOptions,
} from 'mongodb';
import { StorageError } from '../../lib/errors';
import type { MongoCollection, MongoDocument, MongoFindOptions } from './MongoCollection';
import { cleanDocument } from './MongoCollection';
import {
  MONGODB_CONNECT_TIMEOUT_MS,
  MONGODB_CONNECTION_TIMEOUT_MESSAGE,
  MONGODB_OPERATION_TIMEOUT_MESSAGE,
  MONGODB_OPERATION_TIMEOUT_MS,
  withMongoTimeout,
} from './timeout';

export type MongoClientFactory = (
  connectionString: string,
  options: MongoClientOptions,
) => MongoClient;

export interface MongoDriverConnectionOptions {
  connectTimeoutMs?: number;
  operationTimeoutMs?: number;
  /** Injectable for tests; defaults to the official MongoDB driver. */
  clientFactory?: MongoClientFactory;
}

function closeClient(client: MongoClient): void {
  try {
    // Closing is best-effort and must never hold up the request that already
    // timed out. The stale-completion handler also closes late connections.
    void Promise.resolve(client.close()).catch(() => undefined);
  } catch {
    // A broken/closed client is already unusable; there is nothing else to do.
  }
}

/** Reuses one official MongoDB client across all collections in a repository. */
export class MongoDriverConnection {
  private clientPromise: Promise<MongoClient> | undefined;
  private client: MongoClient | undefined;
  private connectController: AbortController | undefined;
  private generation = 0;
  private readonly connectTimeoutMs: number;
  private readonly operationTimeoutMs: number;
  private readonly clientFactory: MongoClientFactory | undefined;

  constructor(
    private readonly connectionString: string,
    private readonly database: string,
    options: MongoDriverConnectionOptions = {},
  ) {
    this.connectTimeoutMs = options.connectTimeoutMs ?? MONGODB_CONNECT_TIMEOUT_MS;
    this.operationTimeoutMs = options.operationTimeoutMs ?? MONGODB_OPERATION_TIMEOUT_MS;
    this.clientFactory = options.clientFactory;
  }

  private async connect(parentSignal: AbortSignal): Promise<MongoClient> {
    let client: MongoClient | undefined;
    try {
      return await withMongoTimeout(async (signal) => {
        const clientOptions: MongoClientOptions = {
          connectTimeoutMS: this.connectTimeoutMs,
          serverSelectionTimeoutMS: this.connectTimeoutMs,
          socketTimeoutMS: this.operationTimeoutMs,
          waitQueueTimeoutMS: this.operationTimeoutMs,
        };
        let createdClient: MongoClient;
        if (this.clientFactory) {
          createdClient = this.clientFactory(this.connectionString, clientOptions);
        } else {
          const { MongoClient: Client } = await import('mongodb');
          createdClient = new Client(this.connectionString, clientOptions);
        }
        client = createdClient;
        if (signal.aborted) throw signal.reason;
        const connected = await createdClient.connect();
        if (signal.aborted) throw signal.reason;
        return connected;
      }, this.connectTimeoutMs, MONGODB_CONNECTION_TIMEOUT_MESSAGE, parentSignal);
    } catch (error) {
      if (client) closeClient(client);
      if (error instanceof StorageError) throw error;
      throw new StorageError('Could not connect to MongoDB. Check MONGODB_URI or the Hyperdrive binding.');
    }
  }

  private getClient(): Promise<MongoClient> {
    if (this.client) return Promise.resolve(this.client);
    if (this.clientPromise) return this.clientPromise;

    const generation = this.generation;
    const controller = new AbortController();
    this.connectController = controller;
    const promise = this.connect(controller.signal);
    this.clientPromise = promise;

    // Identity checks are essential: a timed-out connection may settle after a
    // replacement has already been created. It must not clear or close the new
    // client, and a late successful stale client must be closed instead.
    void promise.then(
      (client) => {
        if (this.clientPromise !== promise || this.generation !== generation) {
          closeClient(client);
          return;
        }
        this.client = client;
        this.clientPromise = undefined;
        this.connectController = undefined;
      },
      () => {
        if (this.clientPromise !== promise || this.generation !== generation) return;
        // Reset at rejection time, not later in each caller's catch block, so
        // another caller cannot start a replacement in the failed generation.
        this.reset(generation);
      },
    );
    return promise;
  }

  private async getDatabase(parentSignal?: AbortSignal): Promise<Db> {
    const pending = this.getClient();
    const client = await withMongoTimeout(
      (signal) => signal.aborted ? Promise.reject(signal.reason) : pending,
      this.connectTimeoutMs,
      MONGODB_CONNECTION_TIMEOUT_MESSAGE,
      parentSignal,
    );
    return client.db(this.database);
  }

  private reset(generation: number): void {
    // An older request must not reset a replacement connection created after
    // its own failure. This also makes concurrent failure handling idempotent.
    if (generation !== this.generation) return;
    this.generation += 1;
    const client = this.client;
    const controller = this.connectController;
    this.client = undefined;
    this.clientPromise = undefined;
    this.connectController = undefined;
    controller?.abort();
    if (client) closeClient(client);
  }

  collection<T>(name: string): MongoCollection<T> {
    return new DriverCollection<T>(
      name,
      (signal) => this.getDatabase(signal),
      this.operationTimeoutMs,
      () => this.generation,
      (generation) => this.reset(generation),
    );
  }
}

class DriverCollection<T> implements MongoCollection<T> {
  constructor(
    private readonly collectionName: string,
    private readonly getDatabase: (signal: AbortSignal) => Promise<Db>,
    private readonly operationTimeoutMs: number,
    private readonly getGeneration: () => number,
    private readonly resetConnection: (generation: number) => void,
  ) {}

  private operationOptions(signal: AbortSignal) {
    return { maxTimeMS: this.operationTimeoutMs, signal };
  }

  private async run<U>(
    operation: (collection: Collection<Document>, signal: AbortSignal) => Promise<U>,
  ): Promise<U> {
    const generation = this.getGeneration();
    try {
      // This outer deadline includes connection acquisition and the query, so
      // the two timeouts cannot add up to an unbounded Worker request.
      return await withMongoTimeout(async (signal) => {
        const database = await this.getDatabase(signal);
        return operation(database.collection(this.collectionName), signal);
      }, this.operationTimeoutMs, MONGODB_OPERATION_TIMEOUT_MESSAGE);
    } catch (error) {
      this.resetConnection(generation);
      if (error instanceof StorageError) throw error;
      throw new StorageError();
    }
  }

  async find(filter: MongoDocument = {}, options: MongoFindOptions = {}): Promise<T[]> {
    return this.run(async (collection, signal) => {
      const documents = await collection
        .find(filter, this.operationOptions(signal) as FindOptions & Abortable)
        .sort((options.sort ?? { createdAt: -1 }) as Sort)
        .limit(options.limit ?? 1_000)
        .toArray();
      return documents
        .map((document) => cleanDocument<T>(document))
        .filter((document): document is T => Boolean(document));
    });
  }

  async findOne(filter: MongoDocument): Promise<T | undefined> {
    return this.run(async (collection, signal) => cleanDocument<T>(await collection.findOne(
      filter,
      this.operationOptions(signal) as FindOneOptions & Abortable,
    )));
  }

  async findOneAndUpdate(
    filter: MongoDocument,
    update: MongoDocument,
    options: { sort?: MongoDocument; upsert?: boolean } = {},
  ): Promise<T | undefined> {
    return this.run(async (collection, signal) => {
      const result = await collection.findOneAndUpdate(filter, update, {
        ...this.operationOptions(signal),
        sort: (options.sort ?? { createdAt: 1 }) as Sort,
        returnDocument: 'after',
        includeResultMetadata: false,
        upsert: options.upsert ?? false,
      } as FindOneAndUpdateOptions & Abortable);
      const raw = result as (Document & { value?: Document | null }) | null;
      const document = raw && 'value' in raw ? raw.value : raw;
      return cleanDocument<T>(document);
    });
  }

  async insert(document: T): Promise<T> {
    await this.run((collection, signal) => collection.insertOne(
      { ...document } as Document,
      this.operationOptions(signal) as InsertOneOptions & Abortable,
    ));
    return document;
  }

  async update(id: string, set: MongoDocument, unset: string[] = []): Promise<T | undefined> {
    const updated = await this.run(async (collection, signal) => {
      const update: MongoDocument = {};
      if (Object.keys(set).length) update.$set = set;
      if (unset.length) update.$unset = Object.fromEntries(unset.map((field) => [field, '']));
      if (!Object.keys(update).length) return true;
      const result = await collection.updateOne(
        { id },
        update,
        this.operationOptions(signal) as UpdateOptions & Abortable,
      );
      return result.matchedCount > 0;
    });
    return updated ? this.findOne({ id }) : undefined;
  }

  async delete(id: string): Promise<boolean> {
    return this.run(async (collection, signal) => (await collection.deleteOne(
      { id },
      this.operationOptions(signal) as DeleteOptions & Abortable,
    )).deletedCount === 1);
  }
}
