import type { Env, FeaturedImage, FeaturedImageProvider, ImageProvider } from '../types';

export const IMAGE_LOOKUP_TIMEOUT_MS = 8_000;

const PEXELS_SEARCH_URL = 'https://api.pexels.com/v1/search';
const UNSPLASH_SEARCH_URL = 'https://api.unsplash.com/search/photos';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : undefined;
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim().replace(/\s+/g, ' ').slice(0, maxLength);
  return cleaned || undefined;
}

function safeHttpsUrl(value: unknown): string | undefined {
  const candidate = cleanText(value, 2_048);
  if (!candidate) return undefined;
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function firstRecord(value: unknown): UnknownRecord | undefined {
  return Array.isArray(value) ? asRecord(value[0]) : undefined;
}

/** Normalize runtime configuration; unknown values safely behave as `none`. */
export function imageProviderFor(env: Env): ImageProvider {
  const provider = env.IMAGE_PROVIDER ?? 'none';
  return provider === 'pexels' || provider === 'unsplash' ? provider : 'none';
}

export function hasImageProviderKey(env: Env, provider: ImageProvider = imageProviderFor(env)): boolean {
  if (provider === 'pexels') return Boolean(env.PEXELS_API_KEY?.trim());
  if (provider === 'unsplash') return Boolean(env.UNSPLASH_ACCESS_KEY?.trim());
  return false;
}

/** Warn without logging queries, upstream bodies, authorization values, or keys. */
function warnRedacted(env: Env, message: string): void {
  let safe = message.slice(0, 400);
  for (const secret of [env.PEXELS_API_KEY, env.UNSPLASH_ACCESS_KEY]) {
    if (secret) safe = safe.split(secret).join('[redacted]');
  }
  safe = safe.replace(/(Bearer|Basic|Client-ID)\s+[^\s,;]+/gi, '$1 [redacted]');
  console.warn(`[images] ${safe}`);
}

function searchUrl(provider: FeaturedImageProvider, query: string): URL {
  const url = new URL(provider === 'pexels' ? PEXELS_SEARCH_URL : UNSPLASH_SEARCH_URL);
  url.searchParams.set('query', query.trim());
  url.searchParams.set('per_page', '1');
  url.searchParams.set('orientation', 'landscape');
  return url;
}

function mapPexelsImage(payload: unknown, query: string): FeaturedImage | undefined {
  const photo = firstRecord(asRecord(payload)?.photos);
  if (!photo) return undefined;
  const src = asRecord(photo.src);
  const url = safeHttpsUrl(src?.landscape ?? src?.large2x ?? src?.large ?? src?.medium ?? src?.original);
  if (!url) return undefined;
  const creditName = cleanText(photo.photographer, 200);
  const creditUrl = safeHttpsUrl(photo.photographer_url);
  return {
    url,
    alt: cleanText(photo.alt, 500) ?? cleanText(query, 500) ?? 'Featured article image',
    ...(creditName ? { creditName } : {}),
    ...(creditUrl ? { creditUrl } : {}),
    provider: 'pexels',
  };
}

function mapUnsplashImage(payload: unknown, query: string): FeaturedImage | undefined {
  const photo = firstRecord(asRecord(payload)?.results);
  if (!photo) return undefined;
  const urls = asRecord(photo.urls);
  const url = safeHttpsUrl(urls?.regular ?? urls?.full ?? urls?.small ?? urls?.thumb);
  if (!url) return undefined;
  const user = asRecord(photo.user);
  const links = asRecord(user?.links);
  const creditName = cleanText(user?.name, 200);
  const creditUrl = safeHttpsUrl(links?.html);
  return {
    url,
    alt: cleanText(photo.alt_description, 500)
      ?? cleanText(photo.description, 500)
      ?? cleanText(query, 500)
      ?? 'Featured article image',
    ...(creditName ? { creditName } : {}),
    ...(creditUrl ? { creditUrl } : {}),
    provider: 'unsplash',
  };
}

/**
 * Best-effort featured image lookup. Every expected configuration, network,
 * timeout, HTTP, parsing, and mapping failure resolves to undefined so article
 * generation and autopilot publishing can always continue.
 */
export async function fetchFeaturedImage(query: string, env: Env): Promise<FeaturedImage | undefined> {
  const provider = imageProviderFor(env);
  if (provider === 'none') {
    warnRedacted(env, 'Image provider is disabled; continuing without a featured image.');
    return undefined;
  }
  if (!hasImageProviderKey(env, provider)) {
    warnRedacted(env, `${provider} credentials are missing; continuing without a featured image.`);
    return undefined;
  }
  if (!query.trim()) {
    warnRedacted(env, 'Image query is empty; continuing without a featured image.');
    return undefined;
  }

  try {
    const response = await fetch(searchUrl(provider, query), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(provider === 'pexels'
          ? { Authorization: env.PEXELS_API_KEY! }
          : { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY!}`, 'Accept-Version': 'v1' }),
      },
      signal: AbortSignal.timeout(IMAGE_LOOKUP_TIMEOUT_MS),
    });
    if (!response.ok) {
      warnRedacted(env, `${provider} returned HTTP ${response.status}; continuing without a featured image.`);
      return undefined;
    }

    const payload = await response.json() as unknown;
    const image = provider === 'pexels'
      ? mapPexelsImage(payload, query)
      : mapUnsplashImage(payload, query);
    if (!image) {
      warnRedacted(env, `${provider} returned no usable landscape image; continuing without a featured image.`);
    }
    return image;
  } catch (error) {
    // Error messages and upstream response bodies can echo credentials, so only
    // log the error category. The warning helper also redacts configured keys.
    const category = error instanceof Error ? error.name : 'UnknownError';
    warnRedacted(env, `${provider} lookup failed (${category}); continuing without a featured image.`);
    return undefined;
  }
}
