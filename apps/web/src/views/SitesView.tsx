import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Globe2,
  KeyRound,
  PlugZap,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { SiteFormModal } from '../components/sites/SiteFormModal';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { api } from '../lib/api';
import { cn, errorMessage, formatDate } from '../lib/utils';
import type { ConnectionTestResult, Site, SitePlatform } from '../types';

interface SitesViewProps {
  sites: Site[];
  isLoading: boolean;
  onRefresh: () => Promise<Site[]>;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const platformLabels: Record<SitePlatform, string> = {
  webhook: 'Webhook',
  wordpress: 'WordPress',
  github: 'GitHub',
};

function PlatformBadge({ platform }: { platform: SitePlatform }) {
  return (
    <span className={cn(
      'inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold',
      platform === 'wordpress' && 'border-sky-400/20 bg-sky-400/10 text-sky-300',
      platform === 'webhook' && 'border-violet-400/20 bg-violet-400/10 text-violet-300',
      platform === 'github' && 'border-zinc-500/30 bg-zinc-500/10 text-zinc-300',
    )}>
      {platformLabels[platform]}
    </span>
  );
}

export function SitesView({ sites, isLoading, onRefresh, onNotify }: SitesViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<Site | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, ConnectionTestResult>>({});
  const [isDeleting, setIsDeleting] = useState(false);

  const openCreate = () => {
    setEditingSite(null);
    setFormOpen(true);
  };
  const openEdit = (site: Site) => {
    setEditingSite(site);
    setFormOpen(true);
  };

  const testConnection = async (site: Site) => {
    setTestingId(site.id);
    try {
      const result = await api.testSite(site.id);
      setTestResults((current) => ({ ...current, [site.id]: result }));
    } catch (error) {
      setTestResults((current) => ({
        ...current,
        [site.id]: { ok: false, message: errorMessage(error) },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const deleteSite = async () => {
    if (!deleteCandidate) return;
    setIsDeleting(true);
    try {
      await api.deleteSite(deleteCandidate.id);
      await onRefresh();
      onNotify(`${deleteCandidate.name} was disconnected. Existing articles were kept.`);
      setDeleteCandidate(null);
    } catch (error) {
      onNotify(errorMessage(error), 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] animate-fade-up">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">
            <Globe2 className="h-3.5 w-3.5" /> Publishing connections
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] text-zinc-50 sm:text-[36px]">Sites</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-500">Manage where your articles go, test credentials, and choose sensible publishing defaults.</p>
        </div>
        <Button onClick={openCreate}><Plus className="h-4 w-4" /> Add site</Button>
      </div>

      <div className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.035] p-4">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div>
          <p className="text-xs font-medium text-emerald-200">Credentials are write-only</p>
          <p className="mt-1 text-[11px] leading-5 text-zinc-500">Secrets are stored for server-side publishing and always returned as a fixed mask. Leaving the credential blank while editing preserves it.</p>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-5 lg:grid-cols-2" aria-label="Loading sites" aria-busy="true">
          {[0, 1].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl border border-line bg-panel" />)}
        </div>
      ) : sites.length === 0 ? (
        <section className="rounded-2xl border border-line bg-panel shadow-panel">
          <EmptyState icon={Globe2} title="Connect your first publishing destination" description="Add a custom webhook or WordPress site. You can test the connection before publishing an article." action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> Add your first site</Button>} />
        </section>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          {sites.map((site) => {
            const result = testResults[site.id];
            return (
              <section key={site.id} className="overflow-hidden rounded-2xl border border-line bg-panel shadow-panel transition-colors hover:border-zinc-700">
                <div className="p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent-light"><Globe2 className="h-5 w-5" /></div>
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-lg font-semibold text-zinc-100" title={site.name}>{site.name}</h2>
                        <p className="mt-1 text-[10px] text-zinc-600">Connected {formatDate(site.createdAt)}</p>
                      </div>
                    </div>
                    <PlatformBadge platform={site.platform} />
                  </div>

                  <div className="mt-5 rounded-xl border border-line bg-black/20 p-3.5">
                    <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-zinc-700">API endpoint</p>
                    <p className="break-all font-mono text-[11px] leading-5 text-zinc-400">{site.apiUrl}</p>
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-3">
                    <div><p className="text-[9px] uppercase tracking-wider text-zinc-700">Default tone</p><p className="mt-1.5 truncate text-xs font-medium text-zinc-300" title={site.defaultTone}>{site.defaultTone}</p></div>
                    <div><p className="text-[9px] uppercase tracking-wider text-zinc-700">Language</p><p className="mt-1.5 truncate text-xs font-medium text-zinc-300">{site.language}</p></div>
                    <div><p className="text-[9px] uppercase tracking-wider text-zinc-700">Default status</p><p className="mt-1.5 text-xs font-medium capitalize text-zinc-300">{site.defaultStatus}</p></div>
                  </div>

                  <div className="mt-5 flex items-center gap-2 text-[11px] text-zinc-500">
                    <KeyRound className={cn('h-3.5 w-3.5', site.hasSecret ? 'text-emerald-400' : 'text-zinc-600')} />
                    {site.hasSecret ? 'Credential saved · masked' : 'No credential configured'}
                  </div>

                  {result && (
                    <div role="status" className={cn('mt-4 flex items-start gap-2 rounded-xl border p-3 text-xs leading-5', result.ok ? 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-300' : 'border-red-500/20 bg-red-500/[0.06] text-red-300')}>
                      {result.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
                      {result.message}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-line bg-black/10 px-5 py-4 sm:px-6">
                  <Button variant="secondary" size="sm" onClick={() => void testConnection(site)} isLoading={testingId === site.id} disabled={site.platform === 'github'}>
                    {testingId !== site.id && <PlugZap className="h-3.5 w-3.5" />} Test connection
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => openEdit(site)}><Edit3 className="h-3.5 w-3.5" /> Edit</Button>
                  <Button variant="ghost" size="sm" onClick={() => setDeleteCandidate(site)} className="ml-auto text-red-400 hover:bg-red-500/10 hover:text-red-300"><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {formOpen && (
        <SiteFormModal
          key={editingSite?.id ?? 'new-site'}
          site={editingSite}
          onClose={() => setFormOpen(false)}
          onSaved={onRefresh}
          onNotify={onNotify}
        />
      )}

      {deleteCandidate && (
        <Modal title="Disconnect this site?" description="This cannot be undone." onClose={() => setDeleteCandidate(null)} className="max-w-md">
          <div className="p-6">
            <p className="text-sm leading-6 text-zinc-400"><strong className="font-medium text-zinc-200">{deleteCandidate.name}</strong> will be removed from your publishing destinations. Existing articles and keywords are kept, but this site will no longer appear in the Publish bar.</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDeleteCandidate(null)} disabled={isDeleting}>Cancel</Button>
              <Button variant="danger" onClick={() => void deleteSite()} isLoading={isDeleting}><Trash2 className="h-4 w-4" /> Delete site</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
