import { AppError } from '../lib/errors';
import type { Env } from '../types';
import { InMemoryRepository } from './InMemoryRepository';
import { MongoRepository } from './MongoRepository';
import type { Repository } from './Repository';

/** Select storage from runtime bindings; memory remains the zero-config default. */
export function createRepository(env: Env): Repository {
  const driver = env.STORAGE_DRIVER ?? 'memory';
  if (driver === 'memory') return new InMemoryRepository();
  if (driver === 'mongodb') {
    return new MongoRepository({
      uri: env.HYPERDRIVE?.connectionString || env.MONGODB_URI,
      dataApiUrl: env.MONGODB_DATA_API_URL,
      dataApiKey: env.MONGODB_DATA_API_KEY,
      dataSource: env.MONGODB_DATA_SOURCE,
      database: env.MONGODB_DATABASE,
    });
  }
  throw new AppError(
    503,
    'STORAGE_DRIVER_INVALID',
    'STORAGE_DRIVER must be either "memory" or "mongodb".',
  );
}
