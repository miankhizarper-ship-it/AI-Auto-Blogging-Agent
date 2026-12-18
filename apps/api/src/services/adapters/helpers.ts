import { PublishError } from '../../lib/errors';

export type JsonObject = Record<string, unknown>;

export function asObject(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

export function parseResponseText(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export async function parseResponse(response: Response): Promise<unknown> {
  return parseResponseText(await response.text());
}

export function responseDetail(payload: unknown): string {
  const body = asObject(payload);
  const error = asObject(body.error);
  const candidate = body.message ?? body.error_description ?? error.message ?? body.error;
  return typeof candidate === 'string' ? candidate.slice(0, 240) : '';
}

export function httpError(service: string, response: Response, payload: unknown): PublishError {
  const detail = responseDetail(payload);
  return new PublishError(`${service} returned HTTP ${response.status}${detail ? `: ${detail}` : '.'}`);
}

export async function publisherFetch(
  url: string,
  init: RequestInit,
  service: string,
  timeout = 30_000,
): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    const timedOut = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
    throw new PublishError(
      timedOut
        ? `${service} took too long to respond. Check the endpoint and try again.`
        : `Could not reach ${service}. Check the API URL and network connection.`,
    );
  }
}

export function publishErrorMessage(error: unknown): string {
  if (error instanceof PublishError) return error.message;
  return 'The publishing request failed unexpectedly. Check the site configuration and try again.';
}

export function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function externalId(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : undefined;
}

export function wordpressRestBase(apiUrl: string): string {
  const url = new URL(apiUrl);
  url.search = '';
  url.hash = '';
  let pathname = url.pathname.replace(/\/+$/, '');
  if (pathname.endsWith('/wp-json/wp/v2/posts')) {
    pathname = pathname.slice(0, -'/posts'.length);
  } else if (pathname.endsWith('/wp-json')) {
    pathname = `${pathname}/wp/v2`;
  } else if (!pathname.endsWith('/wp-json/wp/v2')) {
    pathname = `${pathname}/wp-json/wp/v2`;
  }
  return `${url.origin}${pathname}`;
}

export function base64Encode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function basicAuthorization(authSecret: string): string {
  if (!authSecret.includes(':')) {
    throw new PublishError('WordPress credentials must use the format username:applicationPassword.');
  }
  return `Basic ${base64Encode(authSecret)}`;
}
