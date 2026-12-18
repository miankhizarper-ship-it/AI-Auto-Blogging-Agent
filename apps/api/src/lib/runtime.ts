import type { Env, SystemCapabilities } from '../types';
import { hasImageProviderKey, imageProviderFor } from '../services/images';
import { DEFAULT_GROQ_MODEL } from './groq';

/** Build the public runtime DTO without reading storage or returning credentials. */
export function runtimeCapabilities(env: Env): SystemCapabilities {
  const imageProvider = imageProviderFor(env);
  return {
    activeProvider: env.AI_PROVIDER ?? 'groq',
    model: env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL,
    imageProvider,
    imagesActive: hasImageProviderKey(env, imageProvider),
    storageDriver: env.STORAGE_DRIVER ?? 'memory',
    autopilotEnabled: env.AUTOPILOT_ENABLED === 'true',
    jsonMode: true,
  };
}
