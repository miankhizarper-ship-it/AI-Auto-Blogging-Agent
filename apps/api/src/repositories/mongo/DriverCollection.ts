import type { Collection, Db, Document, MongoClient, Sort } from 'mongodb';
import { StorageError } from '../../lib/errors';
import type { MongoCollection, MongoDocument, MongoFindOptions } from './MongoCollection';
import { cleanDocument } from './MongoCollection';

/** Reuses one official MongoDB client across all collections in a repository. */
export class MongoDriverConnection {
  private clientPromise: Promise<MongoClient> | undefined;

  constructor(
    private readonly connectionString: string,
    private readonly database: string,
  ) {}

  private async getDatabase(): Promise<Db> {
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        const { MongoClient: Client } = await import('mongodb');
        const client = new Client(this.connectionString, { serverSelectionTimeoutMS: 10_000 });
        return client.connect();
      })().catch(() => {
        this.clientPromise = undefined;
        throw new StorageError('Could not connect to MongoDB. Check MONGODB_URI or the Hyperdrive binding.');
      });
    }
    const client = await this.clientPromise;
    return client.db(this.database);
  }

  collection<T>(name: string): MongoCollection<T> {
    return new DriverCollection<T>(name, () => this.getDatabase());
  }
}

class DriverCollection<T> implements MongoCollection<T> {
  constructor(
    private readonly collectionName: string,
    private readonly getDatabase: () => Promise<Db>,
  ) {}

  private async run<U>(operation: (collection: Collection<Document>) => Promise<U>): Promise<U> {
    try {
      const database = await this.getDatabase();
      return await operation(database.collection(this.collectionName));
    } catch (error) {
      if (error instanceof StorageError) throw error;
      throw new StorageError();
    }
  }

  async find(filter: MongoDocument = {}, options: MongoFindOptions = {}): Promise<T[]> {
    return this.run(async (collection) => {
      const documents = await collection
        .find(filter)
        .sort((options.sort ?? { createdAt: -1 }) as Sort)
        .limit(options.limit ?? 1_000)
        .toArray();
      return documents
        .map((document) => cleanDocument<T>(document))
        .filter((document): document is T => Boolean(document));
    });
  }

  async findOne(filter: MongoDocument): Promise<T | undefined> {
    return this.run(async (collection) => cleanDocument<T>(await collection.findOne(filter)));
  }

  async findOneAndUpdate(
    filter: MongoDocument,
    update: MongoDocument,
    options: { sort?: MongoDocument; upsert?: boolean } = {},
  ): Promise<T | undefined> {
    return this.run(async (collection) => {
      const result = await collection.findOneAndUpdate(filter, update, {
        sort: (options.sort ?? { createdAt: 1 }) as Sort,
        returnDocument: 'after',
        includeResultMetadata: false,
        upsert: options.upsert ?? false,
      });
      const raw = result as (Document & { value?: Document | null }) | null;
      const document = raw && 'value' in raw ? raw.value : raw;
      return cleanDocument<T>(document);
    });
  }

  async insert(document: T): Promise<T> {
    await this.run((collection) => collection.insertOne({ ...document } as Document));
    return document;
  }

  async update(id: string, set: MongoDocument, unset: string[] = []): Promise<T | undefined> {
    const updated = await this.run(async (collection) => {
      const update: MongoDocument = {};
      if (Object.keys(set).length) update.$set = set;
      if (unset.length) update.$unset = Object.fromEntries(unset.map((field) => [field, '']));
      if (!Object.keys(update).length) return true;
      const result = await collection.updateOne({ id }, update);
      return result.matchedCount > 0;
    });
    return updated ? this.findOne({ id }) : undefined;
  }

  async delete(id: string): Promise<boolean> {
    return this.run(async (collection) => (await collection.deleteOne({ id })).deletedCount === 1);
  }
}
