import { useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { cn, errorMessage } from '../../lib/utils';
import { LANGUAGES, TONES } from '../../types';
import type {
  ArticleStatus,
  CreateSiteRequest,
  Language,
  Site,
  SitePlatform,
  Tone,
  UpdateSiteRequest,
} from '../../types';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';

interface SiteFormModalProps {
  site: Site | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const inputClass = 'w-full rounded-xl border border-line bg-black/25 px-3.5 py-3 text-sm text-zinc-100 outline-none transition-all placeholder:text-zinc-700 hover:border-zinc-700 focus:border-accent/60 focus:ring-2 focus:ring-accent/10';

export function SiteFormModal({ site, onClose, onSaved, onNotify }: SiteFormModalProps) {
  const [name, setName] = useState(site?.name ?? '');
  const [platform, setPlatform] = useState<SitePlatform>(site?.platform ?? 'webhook');
  const [apiUrl, setApiUrl] = useState(site?.apiUrl ?? '');
  const [authSecret, setAuthSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [removeSecret, setRemoveSecret] = useState(false);
  const [defaultTone, setDefaultTone] = useState<Tone>(site?.defaultTone ?? 'Professional');
  const [language, setLanguage] = useState<Language>(
    LANGUAGES.includes(site?.language as Language) ? site?.language as Language : 'English',
  );
  const [defaultStatus, setDefaultStatus] = useState<ArticleStatus>(site?.defaultStatus ?? 'draft');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (platform === 'wordpress' && authSecret && !authSecret.includes(':')) {
      setError('WordPress credentials must use the format username:app_password.');
      return;
    }
    setIsSaving(true);
    const fields = {
      name: name.trim(),
      platform,
      apiUrl: apiUrl.trim(),
      defaultTone,
      language,
      defaultStatus,
    };
    try {
      if (site) {
        const update: UpdateSiteRequest = { ...fields };
        if (authSecret.trim()) update.authSecret = authSecret.trim();
        else if (removeSecret || platform !== site.platform) update.authSecret = null;
        await api.updateSite(site.id, update);
      } else {
        const create: CreateSiteRequest = {
          ...fields,
          ...(authSecret.trim() ? { authSecret: authSecret.trim() } : {}),
        };
        await api.createSite(create);
      }
      await onSaved();
      onNotify(site ? 'Site settings updated securely.' : 'Publishing site connected.');
      onClose();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const secretLabel = platform === 'wordpress' ? 'Username + Application Password' : 'Auth Secret';

  return (
    <Modal
      title={site ? 'Edit publishing site' : 'Connect a publishing site'}
      description="Credentials are write-only. The API always returns a fixed mask, never the saved secret."
      onClose={onClose}
    >
      <form onSubmit={(event) => void save(event)} className="max-h-[calc(90vh-89px)] space-y-5 overflow-y-auto p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Platform" htmlFor="site-platform">
            <select id="site-platform" value={platform} onChange={(event) => setPlatform(event.target.value as SitePlatform)} className={inputClass} disabled={isSaving} data-autofocus>
              <option value="webhook">Custom Webhook</option>
              <option value="wordpress">WordPress</option>
              <option value="github" disabled={platform !== 'github'}>GitHub (coming soon)</option>
            </select>
          </Field>
          <Field label="Site name" htmlFor="site-name">
            <input id="site-name" value={name} onChange={(event) => setName(event.target.value)} className={inputClass} placeholder="My content blog" minLength={2} maxLength={120} required disabled={isSaving} />
          </Field>
        </div>

        {site && platform !== site.platform && (
          <p className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3 text-[11px] leading-5 text-amber-200/70">
            Changing platforms clears the saved credential unless you enter a replacement below.
          </p>
        )}

        <Field label={platform === 'wordpress' ? 'WordPress site or REST API URL' : 'Webhook endpoint URL'} htmlFor="site-api-url" hint="HTTP(S)">
          <input id="site-api-url" type="url" value={apiUrl} onChange={(event) => setApiUrl(event.target.value)} className={cn(inputClass, 'font-mono text-xs')} placeholder={platform === 'wordpress' ? 'https://example.com' : 'https://hooks.example.com/autoblog'} required disabled={isSaving} />
          <p className="text-[11px] leading-5 text-zinc-600">
            {platform === 'wordpress'
              ? 'Use your site origin, /wp-json base, or full /wp-json/wp/v2/posts URL. The adapter normalizes it.'
              : 'The adapter sends article JSON to this exact endpoint.'}
          </p>
        </Field>

        <Field
          label={secretLabel}
          htmlFor="site-auth-secret"
          hint={site?.hasSecret && !removeSecret ? 'Saved · leave blank to keep' : platform === 'webhook' ? 'Optional' : 'Required to publish'}
        >
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
            <input
              id="site-auth-secret"
              type={showSecret ? 'text' : 'password'}
              value={authSecret}
              onChange={(event) => setAuthSecret(event.target.value)}
              className={cn(inputClass, 'pl-10 pr-11')}
              placeholder={platform === 'wordpress' ? 'username:app_password' : site?.hasSecret ? '••••••••' : 'Shared webhook secret'}
              autoComplete="new-password"
              disabled={isSaving || removeSecret}
            />
            <button type="button" onClick={() => setShowSecret((value) => !value)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-zinc-600 hover:bg-white/5 hover:text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={showSecret ? 'Hide credential' : 'Show credential'} disabled={isSaving || removeSecret}>
              {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="flex items-start gap-1.5 text-[11px] leading-5 text-zinc-600">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500/70" />
            {platform === 'wordpress'
              ? 'Format: username:app_password. Create an Application Password in WordPress Users → Profile; your normal login password will not work.'
              : 'Sent as X-AutoBlog-Secret. Leave blank only if your receiver does not require authentication.'}
          </p>
        </Field>

        {site?.hasSecret && (
          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-400">
            <input type="checkbox" checked={removeSecret} onChange={(event) => { setRemoveSecret(event.target.checked); if (event.target.checked) setAuthSecret(''); }} className="h-4 w-4 rounded border-line accent-violet-500" disabled={isSaving} />
            Remove the saved credential when saving
          </label>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Default tone" htmlFor="site-default-tone">
            <select id="site-default-tone" value={defaultTone} onChange={(event) => setDefaultTone(event.target.value as Tone)} className={inputClass} disabled={isSaving}>
              {TONES.map((tone) => <option key={tone}>{tone}</option>)}
            </select>
          </Field>
          <Field label="Language" htmlFor="site-language">
            <select id="site-language" value={language} onChange={(event) => setLanguage(event.target.value as Language)} className={inputClass} disabled={isSaving}>
              {LANGUAGES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Default status" htmlFor="site-default-status">
            <select id="site-default-status" value={defaultStatus} onChange={(event) => setDefaultStatus(event.target.value as ArticleStatus)} className={inputClass} disabled={isSaving}>
              <option value="draft">Draft</option>
              <option value="published">Publish</option>
            </select>
          </Field>
        </div>

        {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/[0.07] p-3 text-xs leading-5 text-red-300"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

        <div className="flex items-center justify-end gap-2 border-t border-line pt-5">
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="submit" isLoading={isSaving}>{site ? 'Save changes' : 'Connect site'}</Button>
        </div>
      </form>
    </Modal>
  );
}
