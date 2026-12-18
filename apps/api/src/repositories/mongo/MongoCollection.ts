export type MongoDocument = Record<string, unknown>;

export interface MongoFindOptions {
  limit?: number;
  sort?: MongoDocument;
}

/** Minimal collection contract shared by the Data API and official driver. */
export interface MongoCollection<T> {
  find(filter?: MongoDocument, options?: MongoFindOptions): Promise<T[]>;
  findOne(filter: MongoDocument): Promise<T | undefined>;
  findOneAndUpdate(
    filter: MongoDocument,
    update: MongoDocument,
    options?: { sort?: MongoDocument; upsert?: boolean },
  ): Promise<T | undefined>;
  insert(document: T): Promise<T>;
  update(id: string, set: MongoDocument, unset?: string[]): Promise<T | undefined>;
  delete(id: string): Promise<boolean>;
}

/** Remove Mongo's internal identifier before an entity crosses the repository boundary. */
export function cleanDocument<T>(document: MongoDocument | null | undefined): T | undefined {
  if (!document) return undefined;
  const { _id: _internalId, ...entity } = document;
  return entity as unknown as T;
}
