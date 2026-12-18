import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  History,
  ListChecks,
  Play,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { cn, errorMessage, formatDateTime } from '../lib/utils';
import type { AutomationResultStatus, AutomationRun, Keyword, SystemCapabilities as SystemCapabilitiesData } from '../types';
import { SystemCapabilities } from '../components/automation/SystemCapabilities';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';

interface AutomationViewProps {
  keywords: Keyword[];
  runs: AutomationRun[];
  capabilities: SystemCapabilitiesData | null;
  isLoading: boolean;
  onRefreshRuns: () => Promise<AutomationRun[]>;
  onRefreshCapabilities: () => Promise<SystemCapabilitiesData>;
  onRefreshKeywords: () => Promise<Keyword[]>;
  onRefreshArticles: () => Promise<unknown>;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const inputClass =
  'w-full rounded-xl border border-line bg-black/25 px-3.5 py-3 text-sm text-zinc-100 outline-none transition-all placeholder:text-zinc-700 hover:border-zinc-700 focus:border-accent/60 focus:ring-2 focus:ring-accent/10';

const resultStyles: Record<AutomationResultStatus, string> = {
  published: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
  drafted: 'border-sky-400/20 bg-sky-400/10 text-sky-300',
  failed: 'border-red-400/20 bg-red-400/10 text-red-300',
};

function ResultBadge({ status }: { status: AutomationResultStatus }) {
  return (
    <span className={cn('inline-flex rounded-full border px-2.5 py-1 text-[10px] font-medium capitalize', resultStyles[status])}>
      {status}
    </span>
  );
}

function RunDetails({ run }: { run: AutomationRun }) {
  if (run.details.length === 0) {
    return <p className="border-t border-line/70 px-5 py-4 text-xs text-zinc-600">No keywords were claimed in this run.</p>;
  }
  return (
    <div className="divide-y divide-line/60 border-t border-line/70 bg-black/15">
      {run.details.map((detail) => (
        <div key={`${run.id}-${detail.keywordId}`} className="px-5 py-4 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="break-words text-xs font-medium capitalize text-zinc-300">{detail.keyword}</p>
              {detail.articleId && <p className="mt-1 font-mono text-[9px] text-zinc-700">Article {detail.articleId}</p>}
            </div>
            <ResultBadge status={detail.status} />
          </div>
          {detail.error && <p className="mt-2 break-words text-[11px] leading-5 text-red-300/75">{detail.error}</p>}
        </div>
      ))}
    </div>
  );
}

export function AutomationView({
  keywords,
  runs,
  capabilities,
  isLoading,
  onRefreshRuns,
  onRefreshCapabilities,
  onRefreshKeywords,
  onRefreshArticles,
  onNotify,
}: AutomationViewProps) {
  const [batchSize, setBatchSize] = useState(1);
  const [cronSecret, setCronSecret] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<AutomationRun | null>(null);

  const counts = useMemo(() => {
    const now = Date.now();
    return keywords.reduce((summary, keyword) => {
      if (keyword.status === 'failed') summary.failed += 1;
      if (keyword.status === 'pending' && !keyword.articleId && keyword.attempts < keyword.maxAttempts) {
        if (keyword.scheduledFor && Date.parse(keyword.scheduledFor) > now) summary.scheduled += 1;
        else summary.due += 1;
      }
      return summary;
    }, { due: 0, scheduled: 0, failed: 0 });
  }, [keywords]);

  const refresh = async (notify = true) => {
    setIsRefreshing(true);
    const results = await Promise.allSettled([
      onRefreshRuns(),
      onRefreshKeywords(),
      onRefreshArticles(),
      onRefreshCapabilities(),
    ]);
    setIsRefreshing(false);
    const failure = results.find((result) => result.status === 'rejected');
    if (failure?.status === 'rejected') {
      const message = errorMessage(failure.reason);
      if (notify) onNotify(message, 'error');
      return false;
    }
    if (notify) onNotify('Automation data refreshed.');
    return true;
  };

  const runManually = async (event: FormEvent) => {
    event.preventDefault();
    if (isRunning || !Number.isInteger(batchSize) || batchSize < 1 || batchSize > 25) return;
    setIsRunning(true);
    setError(null);
    try {
      const run = await api.runAutomation({ batchSize }, cronSecret.trim() || undefined);
      setLastRun(run);
      setCronSecret('');
      const refreshed = await refresh(false);
      if (refreshed) {
        onNotify(`Run complete: ${run.succeeded} succeeded, ${run.failed} failed, ${run.skipped} deferred.`);
      } else {
        onNotify('The run finished, but some workspace data could not be refreshed.', 'error');
      }
    } catch (runError) {
      setError(errorMessage(runError));
    } finally {
      // Credentials are never persisted in local storage or workspace state.
      setCronSecret('');
      setIsRunning(false);
    }
  };

  const stats = [
    { label: 'Due now', value: counts.due, icon: Zap, style: 'text-amber-300 border-amber-400/15 bg-amber-400/[0.06]' },
    { label: 'Future scheduled', value: counts.scheduled, icon: CalendarClock, style: 'text-sky-300 border-sky-400/15 bg-sky-400/[0.06]' },
    { label: 'Needs retry', value: counts.failed, icon: AlertCircle, style: 'text-red-300 border-red-400/15 bg-red-400/[0.06]' },
    { label: 'Recent runs', value: runs.length, icon: History, style: 'text-violet-300 border-accent/15 bg-accent/[0.06]' },
  ];

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">
            <Bot className="h-3.5 w-3.5" /> Autopilot control center
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] text-zinc-50 sm:text-[36px]">Automation</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-500">Run a bounded batch manually or inspect scheduled activity. Every attempt is sequential, observable, and retry-safe.</p>
        </div>
        <Button variant="secondary" onClick={() => void refresh()} isLoading={isRefreshing} disabled={isRunning}>
          {!isRefreshing && <RefreshCw className="h-4 w-4" />} Refresh activity
        </Button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className={cn('rounded-2xl border p-4 sm:p-5', stat.style)}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-medium text-zinc-500">{stat.label}</p>
                <Icon className="h-4 w-4 opacity-70" />
              </div>
              <p className="mt-3 font-display text-3xl font-semibold tabular-nums text-zinc-100">{stat.value}</p>
            </div>
          );
        })}
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.75fr)]">
        <section className="rounded-2xl border border-line bg-panel p-5 shadow-panel sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent-light"><Play className="h-4 w-4" /></div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-200">Run a manual batch</h2>
              <p className="mt-1 text-xs leading-5 text-zinc-600">Process due keywords now, independently of the cron enablement flag.</p>
            </div>
          </div>
          <form onSubmit={(event) => void runManually(event)} className="mt-6 grid items-end gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="automation-batch-size" className="mb-2 block text-xs font-medium text-zinc-400">Batch size</label>
              <input
                id="automation-batch-size"
                type="number"
                min={1}
                max={25}
                step={1}
                value={batchSize}
                onChange={(event) => setBatchSize(Number(event.target.value))}
                className={inputClass}
                required
                disabled={isRunning}
              />
              <p className="mt-2 text-[10px] text-zinc-600">Whole number from 1 to 25.</p>
            </div>
            <div>
              <label htmlFor="automation-cron-secret" className="mb-2 block text-xs font-medium text-zinc-400">Cron secret <span className="font-normal text-zinc-600">(if required)</span></label>
              <input
                id="automation-cron-secret"
                type="password"
                value={cronSecret}
                onChange={(event) => setCronSecret(event.target.value)}
                className={inputClass}
                placeholder="Only when CRON_SECRET is set"
                autoComplete="off"
                spellCheck={false}
                disabled={isRunning}
              />
              <p className="mt-2 text-[10px] text-zinc-600">Sent as X-Cron-Secret for this request only; never saved.</p>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" size="lg" isLoading={isRunning} disabled={!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 25} className="w-full sm:w-auto">
                {!isRunning && <Play className="h-4 w-4" />} {isRunning ? 'Processing batch…' : 'Run due keywords'}
              </Button>
            </div>
          </form>
          {error && (
            <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/[0.07] p-3 text-xs leading-5 text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}{error.includes('X-Cron-Secret') && ' Enter the server’s cron secret above and try again.'}</span>
            </div>
          )}
          {lastRun && (
            <div className="mt-5 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.045] p-4" aria-live="polite">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Latest manual run finished</div>
              <p className="mt-2 text-[11px] leading-5 text-zinc-500">
                {lastRun.processed} processed · {lastRun.succeeded} succeeded · {lastRun.failed} failed · {lastRun.skipped} future-scheduled deferred
              </p>
            </div>
          )}
        </section>

        <aside className="rounded-2xl border border-line bg-panel p-5 shadow-panel sm:p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200"><ShieldCheck className="h-4 w-4 text-accent-light" /> Safe by default</div>
          <div className="mt-5 space-y-4 text-[11px] leading-5 text-zinc-500">
            <div className="flex gap-2.5"><Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-600" /><p><strong className="font-medium text-zinc-300">Cron is opt-in.</strong> Scheduled runs execute only when the Worker sets <code className="text-violet-300">AUTOPILOT_ENABLED=true</code>. The flag gates Worker cron events only; manual runs remain independent.</p></div>
            <div className="flex gap-2.5"><ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-600" /><p><strong className="font-medium text-zinc-300">No tight retry loop.</strong> A failed item waits for a later run. It becomes failed after its attempt budget is exhausted.</p></div>
            <div className="flex gap-2.5"><FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-600" /><p><strong className="font-medium text-zinc-300">Drafts are reused.</strong> Publishing retries keep the saved article instead of calling the model again.</p></div>
          </div>
          <SystemCapabilities capabilities={capabilities} />
          <p className="mt-5 border-t border-line/70 pt-4 text-[10px] leading-5 text-zinc-700">Run history follows the configured storage driver. Use MongoDB for durable history across Worker restarts.</p>
        </aside>
      </div>

      <section className="overflow-hidden rounded-2xl border border-line bg-panel shadow-panel">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-200"><History className="h-4 w-4 text-zinc-500" /> Run history</h2>
            <p className="mt-1 text-[11px] text-zinc-600">Newest first · up to 20 recent runs</p>
          </div>
          <span className="rounded-lg border border-line bg-black/20 px-2.5 py-1.5 text-[10px] tabular-nums text-zinc-600">{runs.length} loaded</span>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-5" aria-label="Loading automation runs" aria-busy="true">
            {[0, 1, 2].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-white/[0.025]" />)}
          </div>
        ) : runs.length === 0 ? (
          <EmptyState
            compact
            icon={History}
            title="No automation runs yet"
            description="Run a due batch above. Its summary and per-keyword results will appear here."
          />
        ) : (
          <div className="divide-y divide-line/70">
            {runs.map((run) => (
              <details key={run.id} className="group">
                <summary className="flex cursor-pointer list-none flex-col gap-4 px-5 py-5 transition-colors hover:bg-white/[0.018] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 sm:px-6 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border', run.failed > 0 ? 'border-red-400/15 bg-red-400/[0.06] text-red-300' : 'border-emerald-400/15 bg-emerald-400/[0.06] text-emerald-300')}>
                      {run.trigger === 'cron' ? <Clock3 className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-medium capitalize text-zinc-300">{run.trigger} run</p>
                        <span className={cn('rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-wider', run.failed > 0 ? 'border-red-400/15 text-red-300/70' : 'border-emerald-400/15 text-emerald-300/70')}>
                          {run.failed > 0 ? 'Completed with errors' : 'Completed'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[10px] text-zinc-600">{formatDateTime(run.startedAt)}{run.finishedAt ? ` – ${formatDateTime(run.finishedAt)}` : ''}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-4 text-center lg:min-w-[360px]">
                    {[['Processed', run.processed], ['Succeeded', run.succeeded], ['Failed', run.failed], ['Deferred', run.skipped]].map(([label, value]) => (
                      <div key={label}>
                        <p className="text-sm font-semibold tabular-nums text-zinc-300">{value}</p>
                        <p className="mt-1 text-[9px] uppercase tracking-wider text-zinc-700">{label}</p>
                      </div>
                    ))}
                  </div>
                  <ChevronDown className="hidden h-4 w-4 shrink-0 text-zinc-600 transition-transform group-open:rotate-180 lg:block" />
                </summary>
                <RunDetails run={run} />
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
