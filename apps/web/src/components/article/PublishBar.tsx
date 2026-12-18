import { useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Globe2,
  Send,
} from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import { cn, errorMessage, formatDate } from '../../lib/utils';
import type { Article, ArticleStatus, Site } from '../../types';
import { Button } from '../ui/Button';

interface PublishBarProps {
  article: Article;
  sites: Site[];
  onPublished: (article: Article) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function safePublishedUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function PublishBar({ article, sites, onPublished, onNotify }: PublishBarProps) {
  const selectId = useId();
  const [siteId, setSiteId] = useState(() =>
    sites.find((site) => site.id === article.siteId)?.id ?? sites[0]?.id ?? '',
  );
  const [status, setStatus] = useState<ArticleStatus>(article.status);
  const [isPublishing, setIsPublishing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (sites.some((site) => site.id === siteId)) return;
    const next = sites.find((site) => site.id === article.siteId) ?? sites[0];
    setSiteId(next?.id ?? '');
    if (next) setStatus(next.defaultStatus);
  }, [article.siteId, siteId, sites]);

  const selectedSite = sites.find((site) => site.id === siteId);
  const publishedUrl = safePublishedUrl(article.publishedUrl);
  const error = isPublishing ? null : localError ?? article.publishError;
  const showSuccess = !error && !isPublishing && Boolean(
    successMessage || article.externalPostId || article.publishedAt || article.publishedUrl,
  );

  const publish = async () => {
    if (!selectedSite || selectedSite.platform === 'github' || isPublishing) return;
    setIsPublishing(true);
    setLocalError(null);
    setSuccessMessage(null);
    try {
      const response = await api.publishArticle(article.id, { siteId: selectedSite.id, status });
      setSuccessMessage(response.message);
      onPublished(response.article);
      onNotify(response.message);
    } catch (publishError) {
      if (publishError instanceof ApiError) {
        const payload = publishError.payload as { article?: Article } | null;
        if (payload?.article) onPublished(payload.article);
      }
      setLocalError(errorMessage(publishError));
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <section className="border-b border-line bg-gradient-to-r from-accent/[0.045] to-transparent px-4 py-5 sm:px-6" aria-label="Publish article">
      <div className="mb-4 flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/20 bg-accent/10 text-accent-light"><Send className="h-3.5 w-3.5" /></div>
        <div>
          <h2 className="text-sm font-semibold text-zinc-200">Publish article</h2>
          <p className="mt-0.5 text-[10px] text-zinc-600">Send this content to a connected destination</p>
        </div>
      </div>

      <div className="grid items-end gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div>
          <label htmlFor={selectId} className="mb-2 block text-[11px] font-medium text-zinc-400">Connected site</label>
          <div className="relative">
            <Globe2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
            <select
              id={selectId}
              value={siteId}
              onChange={(event) => {
                const next = sites.find((site) => site.id === event.target.value);
                setSiteId(event.target.value);
                if (next) setStatus(next.defaultStatus);
                setLocalError(null);
                setSuccessMessage(null);
              }}
              className="w-full appearance-none rounded-xl border border-line bg-black/25 py-2.5 pl-10 pr-9 text-xs text-zinc-200 outline-none transition-colors hover:border-zinc-700 focus:border-accent/60 focus:ring-2 focus:ring-accent/10"
              disabled={isPublishing || sites.length === 0}
            >
              {sites.length === 0 && <option value="">No sites connected</option>}
              {sites.map((site) => (
                <option key={site.id} value={site.id} disabled={site.platform === 'github'}>
                  {site.name} · {site.platform === 'wordpress' ? 'WordPress' : site.platform === 'webhook' ? 'Webhook' : 'GitHub (soon)'}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
          </div>
        </div>

        <div>
          <span className="mb-2 block text-[11px] font-medium text-zinc-400">Status</span>
          <div className="flex rounded-xl border border-line bg-black/25 p-1">
            {(['draft', 'published'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => {
                  setStatus(value);
                  setSuccessMessage(null);
                }}
                disabled={isPublishing}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                  status === value
                    ? value === 'published' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-raised text-zinc-100'
                    : 'text-zinc-600 hover:text-zinc-300',
                )}
              >
                {value === 'draft' ? 'Draft' : 'Publish'}
              </button>
            ))}
          </div>
        </div>

        <Button
          onClick={() => void publish()}
          isLoading={isPublishing}
          disabled={!selectedSite || selectedSite.platform === 'github'}
          className="lg:min-w-[150px]"
        >
          {!isPublishing && <Send className="h-4 w-4" />}
          {isPublishing ? 'Publishing…' : 'Publish Article'}
        </Button>
      </div>

      {sites.length === 0 && (
        <p className="mt-3 text-[11px] leading-5 text-amber-300/70">Connect a Webhook or WordPress site from the Sites tab before publishing.</p>
      )}
      {selectedSite?.platform === 'github' && <p className="mt-3 text-[11px] text-amber-300/70">The GitHub publishing adapter is coming in a later phase.</p>}

      {error && (
        <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/20 bg-red-500/[0.07] p-3.5 text-xs leading-5 text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <div><span className="font-medium">Publishing failed.</span> {error}</div>
        </div>
      )}

      {showSuccess && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.055] p-3.5 text-xs text-emerald-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="font-medium">{successMessage ?? (article.status === 'published' ? 'Published successfully' : 'Remote draft saved')}</p>
              <p className="mt-1 text-[10px] text-emerald-200/50">
                {article.publishedAt ? formatDate(article.publishedAt) : 'Connection confirmed'}
                {article.externalPostId ? ` · Post ID ${article.externalPostId}` : ''}
              </p>
            </div>
          </div>
          {publishedUrl && (
            <a href={publishedUrl} target="_blank" rel="noreferrer noopener" className="inline-flex shrink-0 items-center gap-1.5 font-medium text-emerald-200 underline decoration-emerald-400/30 underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
              {article.status === 'published' ? 'View published article' : 'View remote draft'} <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}
    </section>
  );
}
