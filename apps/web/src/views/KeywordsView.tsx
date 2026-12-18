import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Hash,
  ListTodo,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { cn, errorMessage, formatDate, formatDateTime } from '../lib/utils';
import type { Keyword, KeywordStatus, Site } from '../types';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';

interface KeywordsViewProps {
  keywords: Keyword[];
  sites: Site[];
  isLoading: boolean;
  onAdded: (keyword: Keyword) => void;
  onRefresh: () => Promise<Keyword[]>;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type Filter = 'all' | KeywordStatus;
const filters: Filter[] = ['all', 'pending', 'generating', 'published', 'failed'];
const inputClass =
  'w-full rounded-xl border border-line bg-black/25 px-3.5 py-3 text-sm text-zinc-100 outline-none transition-all placeholder:text-zinc-700 hover:border-zinc-700 focus:border-accent/60 focus:ring-2 focus:ring-accent/10';

export function KeywordsView({
  keywords,
  sites,
  isLoading,
  onAdded,
  onRefresh,
  onNotify,
}: KeywordsViewProps) {
  const [keyword, setKeyword] = useState('');
  const [siteId, setSiteId] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [filter, setFilter] = useState<Filter>('all');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredKeywords = useMemo(
    () => keywords.filter((item) => filter === 'all' || item.status === filter),
    [keywords, filter],
  );

  const addKeyword = async (event: FormEvent) => {
    event.preventDefault();
    if (keyword.trim().length < 2 || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const schedule = scheduledFor ? new Date(scheduledFor) : null;
      if (schedule && Number.isNaN(schedule.getTime())) {
        throw new Error('Choose a valid schedule date and time.');
      }
      const created = await api.createKeyword({
        keyword: keyword.trim(),
        ...(siteId ? { siteId } : {}),
        ...(schedule ? { scheduledFor: schedule.toISOString() } : {}),
        maxAttempts,
      });
      onAdded(created);
      setKeyword('');
      setSiteId('');
      setScheduledFor('');
      setMaxAttempts(3);
      onNotify(`“${created.keyword}” was added to the queue.`);
    } catch (submitError) {
      setError(submitError instanceof ApiError && submitError.status === 409
        ? 'This keyword is already in the queue or published for this site. Try a different topic or target.'
        : errorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  };

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefresh();
      onNotify('Keyword queue refreshed.');
    } catch (refreshError) {
      onNotify(errorMessage(refreshError), 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  const retry = async (item: Keyword) => {
    if (retryingId) return;
    setRetryingId(item.id);
    try {
      await api.retryKeyword(item.id);
      await onRefresh();
      onNotify(`“${item.keyword}” is pending again with a fresh attempt budget.`);
    } catch (retryError) {
      onNotify(errorMessage(retryError), 'error');
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">
            <ListTodo className="h-3.5 w-3.5" /> Content planning
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] text-zinc-50 sm:text-[36px]">Keywords queue</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-500">Schedule topics, set a retry budget, and choose exactly where autopilot should publish.</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <span className="rounded-lg border border-line bg-panel px-3 py-2">
            <strong className="mr-1.5 font-semibold text-zinc-200">{keywords.length}</strong> total keywords
          </span>
        </div>
      </div>

      <section className="mb-6 rounded-2xl border border-line bg-panel p-5 shadow-panel sm:p-6">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">Add a keyword</h2>
            <p className="mt-1 text-xs leading-5 text-zinc-600">Leave the schedule empty to make the topic due immediately.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[10px] text-zinc-600"><CalendarClock className="h-3.5 w-3.5" /> Times use your local timezone</span>
        </div>
        <form onSubmit={(event) => void addKeyword(event)} className="grid items-end gap-4 md:grid-cols-2 xl:grid-cols-[minmax(220px,1.4fr)_minmax(180px,1fr)_minmax(190px,1fr)_110px_auto]">
          <div>
            <label htmlFor="queue-keyword" className="mb-2 block text-xs font-medium text-zinc-400">Keyword or topic</label>
            <div className="relative">
              <Hash className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
              <input
                id="queue-keyword"
                value={keyword}
                onChange={(event) => {
                  setKeyword(event.target.value);
                  if (error) setError(null);
                }}
                className={cn(inputClass, 'pl-10')}
                placeholder="e.g. how to build a morning routine"
                minLength={2}
                maxLength={200}
                required
                disabled={isSubmitting}
              />
            </div>
          </div>
          <div>
            <label htmlFor="queue-site" className="mb-2 block text-xs font-medium text-zinc-400">Autopilot target</label>
            <div className="relative">
              <select
                id="queue-site"
                value={siteId}
                onChange={(event) => setSiteId(event.target.value)}
                className={cn(inputClass, 'appearance-none pr-9')}
                disabled={isSubmitting}
              >
                <option value="">Local draft only</option>
                {sites.map((site) => <option key={site.id} value={site.id}>{site.name} · {site.platform}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
            </div>
          </div>
          <div>
            <label htmlFor="queue-schedule" className="mb-2 block text-xs font-medium text-zinc-400">Run after <span className="font-normal text-zinc-600">(optional)</span></label>
            <input
              id="queue-schedule"
              type="datetime-local"
              value={scheduledFor}
              onChange={(event) => setScheduledFor(event.target.value)}
              className={cn(inputClass, '[color-scheme:dark]')}
              disabled={isSubmitting}
            />
          </div>
          <div>
            <label htmlFor="queue-attempts" className="mb-2 block text-xs font-medium text-zinc-400">Max attempts</label>
            <input
              id="queue-attempts"
              type="number"
              min={1}
              max={25}
              step={1}
              value={maxAttempts}
              onChange={(event) => setMaxAttempts(Number(event.target.value))}
              className={inputClass}
              required
              disabled={isSubmitting}
            />
          </div>
          <Button type="submit" size="lg" isLoading={isSubmitting} disabled={keyword.trim().length < 2 || !Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 25} className="md:col-span-2 xl:col-span-1 xl:min-w-[140px]">
            <Plus className="h-4 w-4" /> Add keyword
          </Button>
        </form>
        <p className="mt-4 rounded-xl border border-line/70 bg-black/15 px-3.5 py-3 text-[11px] leading-5 text-zinc-600">
          <strong className="font-medium text-zinc-400">Local draft only</strong> never falls back to a publishing site. This queue behavior is separate from the manual Generator, which still uses Default Site when its site field is omitted.
        </p>
        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/[0.07] p-3 text-xs leading-5 text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-panel shadow-panel">
        <div className="flex flex-col gap-4 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-black/20 p-1" aria-label="Filter keywords">
            {filters.map((item) => {
              const count = item === 'all' ? keywords.length : keywords.filter((keywordItem) => keywordItem.status === item).length;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFilter(item)}
                  className={cn(
                    'whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                    filter === item ? 'bg-raised text-zinc-100 shadow-sm' : 'text-zinc-600 hover:text-zinc-300',
                  )}
                >
                  {item} <span className="ml-1 text-[9px] text-zinc-600">{count}</span>
                </button>
              );
            })}
          </div>
          <Button variant="ghost" size="sm" onClick={() => void refresh()} isLoading={isRefreshing} className="self-end sm:self-auto">
            {!isRefreshing && <RefreshCw className="h-3.5 w-3.5" />} Refresh
          </Button>
        </div>

        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(160px,0.9fr)_100px_120px_110px] gap-4 border-b border-line bg-black/10 px-6 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-700 lg:grid">
          <span>Keyword</span><span>Target & schedule</span><span>Attempts</span><span>Status</span><span>Added</span>
        </div>

        {isLoading ? (
          <div className="space-y-1 p-4" aria-label="Loading keywords" aria-busy="true">
            {[0, 1, 2, 3].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-white/[0.025]" />)}
          </div>
        ) : filteredKeywords.length === 0 ? (
          <EmptyState
            compact
            icon={ListTodo}
            title={filter === 'all' ? 'Your queue is ready for ideas' : `No ${filter} keywords`}
            description={filter === 'all' ? 'Add your first keyword above. Choose a target or save a local draft.' : 'Choose another status filter to see more keywords.'}
            action={filter !== 'all' ? <Button variant="secondary" size="sm" onClick={() => setFilter('all')}>Clear filter</Button> : undefined}
          />
        ) : (
          <div className="divide-y divide-line/70">
            {filteredKeywords.map((item) => {
              const siteName = item.siteId
                ? sites.find((site) => site.id === item.siteId)?.name ?? 'Missing target site'
                : 'Local draft only';
              const isFuture = Boolean(item.scheduledFor && Date.parse(item.scheduledFor) > Date.now());
              return (
                <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 px-5 py-5 transition-colors hover:bg-white/[0.018] sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(160px,0.9fr)_100px_120px_110px] lg:items-center">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent/15 bg-accent/[0.07] text-accent-light">
                      <Hash className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium capitalize text-zinc-200" title={item.keyword}>{item.keyword}</p>
                      <p className="mt-1 text-[10px] text-zinc-600 lg:hidden">{siteName} · {item.attempts}/{item.maxAttempts} attempts · {formatDate(item.createdAt)}</p>
                      {item.articleId && <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-emerald-400/70"><CheckCircle2 className="h-3 w-3" /> Draft saved; won’t be generated again</p>}
                      {item.lastError && <p className="mt-2 max-w-xl break-words rounded-lg border border-red-500/10 bg-red-500/[0.04] px-2.5 py-2 text-[11px] leading-5 text-red-300/80" title={item.lastError}>{item.lastError}</p>}
                    </div>
                  </div>
                  <div className="hidden min-w-0 lg:block">
                    <p className="truncate text-xs text-zinc-400" title={siteName}>{siteName}</p>
                    {item.scheduledFor && (
                      <p className={cn('mt-1.5 flex items-center gap-1 text-[10px]', isFuture ? 'text-amber-300/70' : 'text-zinc-600')}>
                        <CalendarClock className="h-3 w-3 shrink-0" /> {isFuture ? 'Scheduled' : 'Due'} {formatDateTime(item.scheduledFor)}
                      </p>
                    )}
                  </div>
                  <div className="hidden text-xs tabular-nums text-zinc-500 lg:block">
                    {item.attempts}<span className="text-zinc-700"> / {item.maxAttempts}</span>
                  </div>
                  <div className="justify-self-end lg:justify-self-start"><StatusBadge status={item.status} /></div>
                  <div className="hidden lg:block">
                    <p className="text-xs tabular-nums text-zinc-600">{formatDate(item.createdAt)}</p>
                    {item.status === 'failed' && (
                      <Button variant="secondary" size="sm" className="mt-2 w-full" onClick={() => void retry(item)} isLoading={retryingId === item.id} disabled={Boolean(retryingId)}>
                        {retryingId !== item.id && <RotateCcw className="h-3 w-3" />} Retry
                      </Button>
                    )}
                  </div>
                  {(item.scheduledFor || item.status === 'failed') && (
                    <div className="col-span-2 flex flex-wrap items-center gap-3 lg:hidden">
                      {item.scheduledFor && <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500"><CalendarClock className="h-3 w-3" />{formatDateTime(item.scheduledFor)}</span>}
                      {item.status === 'failed' && (
                        <Button variant="secondary" size="sm" onClick={() => void retry(item)} isLoading={retryingId === item.id} disabled={Boolean(retryingId)}>
                          {retryingId !== item.id && <RotateCcw className="h-3 w-3" />} Retry now
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
