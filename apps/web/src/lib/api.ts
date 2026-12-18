import type {
  Article,
  AutomationRun,
  AutomationRunRequest,
  ConnectionTestResult,
  CreateKeywordRequest,
  CreateSiteRequest,
  GenerateArticleRequest,
  Keyword,
  PublishArticleRequest,
  PublishArticleResponse,
  PublicSettings,
  Site,
  SystemCapabilities,
  UpdateSettingsRequest,
  UpdateSiteRequest,
} from '../types';

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly payload: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const configuredUrl = import.meta.env.VITE_API_URL?.trim() ?? '';
const isLoopbackUrl = /^https?:\/\/(localhost|127\.0\.0\.1)(?::\d+)?\/?$/i.test(configuredUrl);

// Loopback is normalized to Vite's same-origin proxy for remote browser previews.
export const API_BASE_URL = configuredUrl && !isLoopbackUrl ? configuredUrl.replace(/\/+$/, '') : '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError('Cannot reach the API. Make sure the backend is running on port 8787.', 0, 'NETWORK_ERROR');
  }

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const errorBody = body as ApiErrorBody | null;
    throw new ApiError(
      errorBody?.error?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      errorBody?.error?.code ?? 'REQUEST_FAILED',
      body,
    );
  }
  return body as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
});

export const api = {
  health: () => request<{ status: 'ok' } & SystemCapabilities>('/api/health'),
  getSettings: () => request<PublicSettings>('/api/settings'),
  updateSettings: (input: UpdateSettingsRequest) =>
    request<PublicSettings>('/api/settings', json('PUT', input)),
  testWordPressSettings: () => request<ConnectionTestResult>('/api/settings/wordpress/test', { method: 'POST' }),
  listSites: () => request<Site[]>('/api/sites'),
  createSite: (input: CreateSiteRequest) => request<Site>('/api/sites', json('POST', input)),
  updateSite: (id: string, input: UpdateSiteRequest) =>
    request<Site>(`/api/sites/${encodeURIComponent(id)}`, json('PATCH', input)),
  deleteSite: (id: string) =>
    request<{ ok: true; id: string }>(`/api/sites/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testSite: (id: string) =>
    request<ConnectionTestResult>(`/api/sites/${encodeURIComponent(id)}/test`, { method: 'POST' }),
  listKeywords: () => request<Keyword[]>('/api/keywords'),
  createKeyword: (input: CreateKeywordRequest) => request<Keyword>('/api/keywords', json('POST', input)),
  retryKeyword: (id: string) => request<Keyword>(`/api/keywords/${encodeURIComponent(id)}/retry`, { method: 'POST' }),
  runAutomation: (input: AutomationRunRequest, cronSecret?: string) => request<AutomationRun>('/api/automation/run', {
    ...json('POST', input),
    ...(cronSecret ? { headers: { 'X-Cron-Secret': cronSecret } } : {}),
  }),
  listAutomationRuns: (limit = 20) => request<AutomationRun[]>(`/api/automation/runs?limit=${limit}`),
  getSystemCapabilities: () => request<SystemCapabilities>('/api/automation/capabilities'),
  listArticles: () => request<Article[]>('/api/articles'),
  getArticle: (id: string) => request<Article>(`/api/articles/${encodeURIComponent(id)}`),
  generateArticle: (input: GenerateArticleRequest) =>
    request<Article>('/api/articles/generate', json('POST', input)),
  publishArticle: (id: string, input: PublishArticleRequest) =>
    request<PublishArticleResponse>(`/api/articles/${encodeURIComponent(id)}/publish`, json('POST', input)),
};
