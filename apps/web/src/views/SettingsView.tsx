import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Globe2,
  KeyRound,
  PlugZap,
  Save,
  Settings2,
  ShieldCheck,
  Webhook,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { api } from '../lib/api';
import { cn, errorMessage } from '../lib/utils';
import { LANGUAGES, TONES } from '../types';
import type {
  ArticleStatus,
  ConnectionTestResult,
  PublicSettings,
  Tone,
  UpdateSettingsRequest,
} from '../types';

interface SettingsViewProps {
  settings: PublicSettings | null;
  isLoading: boolean;
  onRefresh: () => Promise<PublicSettings>;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const inputClass = 'w-full rounded-xl border border-line bg-black/25 px-3.5 py-3 text-sm text-zinc-100 outline-none transition-all placeholder:text-zinc-700 hover:border-zinc-700 focus:border-accent/60 focus:ring-2 focus:ring-accent/10';

export function SettingsView({ settings, isLoading, onRefresh, onNotify }: SettingsViewProps) {
  const [siteUrl, setSiteUrl] = useState('');
  const [username, setUsername] = useState('');
  const [applicationPassword, setApplicationPassword] = useState('');
  const [defaultStatus, setDefaultStatus] = useState<ArticleStatus>('draft');
  const [removePassword, setRemovePassword] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [removeWebhook, setRemoveWebhook] = useState(false);
  const [removeWebhookSecret, setRemoveWebhookSecret] = useState(false);
  const [defaultTone, setDefaultTone] = useState<Tone>('Professional');
  const [defaultLanguage, setDefaultLanguage] = useState('English');
  const [defaultWordCount, setDefaultWordCount] = useState(1200);
  const [rotateArchetypes, setRotateArchetypes] = useState(true);
  const [recentArticleLimit, setRecentArticleLimit] = useState(6);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (!settings) return;
    setSiteUrl(settings.wordpress.siteUrl);
    setUsername(settings.wordpress.username);
    setDefaultStatus(settings.wordpress.defaultStatus);
    setWebhookUrl(settings.webhook?.apiUrl ?? '');
    setDefaultTone(TONES.includes(settings.editorial.defaultTone as Tone)
      ? settings.editorial.defaultTone as Tone
      : 'Professional');
    setDefaultLanguage(settings.editorial.defaultLanguage);
    setDefaultWordCount(settings.editorial.defaultWordCount);
    setRotateArchetypes(settings.editorial.rotateArchetypes);
    setRecentArticleLimit(settings.editorial.recentArticleLimit);
    setApplicationPassword('');
    setWebhookSecret('');
    setRemovePassword(false);
    setRemoveWebhook(false);
    setRemoveWebhookSecret(false);
  }, [settings]);

  const languageOptions = useMemo(() => [...new Set([
    ...LANGUAGES,
    ...(settings?.editorial.defaultLanguage ? [settings.editorial.defaultLanguage] : []),
  ])], [settings?.editorial.defaultLanguage]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setTestResult(null);
    if (settings?.webhook && !webhookUrl.trim() && !removeWebhook) {
      setError('Enter a webhook URL or select “Remove webhook configuration” before saving.');
      return;
    }

    setIsSaving(true);
    try {
      const wordpress: NonNullable<UpdateSettingsRequest['wordpress']> = {
        siteUrl: siteUrl.trim(),
        username: username.trim(),
        defaultStatus,
      };
      if (applicationPassword.trim()) wordpress.applicationPassword = applicationPassword.trim();
      else if (removePassword) wordpress.applicationPassword = null;

      let webhook: UpdateSettingsRequest['webhook'] = null;
      if (!removeWebhook && (webhookUrl.trim() || settings?.webhook)) {
        const value: { apiUrl: string; authSecret?: string | null } = { apiUrl: webhookUrl.trim() };
        if (webhookSecret.trim()) value.authSecret = webhookSecret.trim();
        else if (removeWebhookSecret) value.authSecret = null;
        webhook = value;
      }

      await api.updateSettings({
        wordpress,
        webhook,
        editorial: {
          defaultTone,
          defaultLanguage: defaultLanguage.trim(),
          defaultWordCount,
          rotateArchetypes,
          recentArticleLimit,
        },
      });
      await onRefresh();
      setApplicationPassword('');
      setWebhookSecret('');
      onNotify('Settings saved. Credentials remain encrypted and masked.');
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const testWordPress = async () => {
    setIsTesting(true);
    setError(null);
    try {
      setTestResult(await api.testWordPressSettings());
    } catch (testError) {
      setTestResult({ ok: false, message: errorMessage(testError) });
    } finally {
      setIsTesting(false);
    }
  };

  if (isLoading && !settings) {
    return (
      <div className="mx-auto max-w-[1100px] animate-pulse space-y-5" aria-label="Loading settings" aria-busy="true">
        <div className="h-24 rounded-2xl border border-line bg-panel" />
        <div className="h-96 rounded-2xl border border-line bg-panel" />
        <div className="h-80 rounded-2xl border border-line bg-panel" />
      </div>
    );
  }

  if (!settings) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-line bg-panel p-8 text-center">
        <AlertCircle className="mx-auto h-7 w-7 text-amber-400" />
        <h1 className="mt-4 font-display text-2xl text-zinc-100">Settings unavailable</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-500">The API could not load the settings document. No credential data was received.</p>
        <Button className="mt-5" variant="secondary" onClick={() => void onRefresh().catch((refreshError: unknown) => setError(errorMessage(refreshError)))}>Retry</Button>
        {error && <p role="alert" className="mt-4 text-xs text-red-300">{error}</p>}
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px] animate-fade-up">
      <div className="mb-8">
        <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">
          <Settings2 className="h-3.5 w-3.5" /> Workspace configuration
        </div>
        <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] text-zinc-50 sm:text-[36px]">Settings</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-500">Manage encrypted publishing credentials and the editorial defaults used by new generation runs.</p>
      </div>

      <div className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.035] p-4">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div>
          <p className="text-xs font-medium text-emerald-200">AES-GCM encrypted, write-only secrets</p>
          <p className="mt-1 text-[11px] leading-5 text-zinc-500">Application passwords and webhook secrets are encrypted before storage. API responses contain fixed masks and boolean indicators only. Blank fields preserve saved secrets.</p>
        </div>
      </div>

      <form onSubmit={(event) => void save(event)} className="space-y-6">
        <section className="rounded-2xl border border-line bg-panel shadow-panel">
          <div className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
            <Globe2 className="h-4 w-4 text-accent-light" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-200">WordPress credentials</h2>
              <p className="mt-0.5 text-[11px] text-zinc-600">Stored in the global settings document for connection testing.</p>
            </div>
          </div>
          <div className="space-y-5 p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Site URL" htmlFor="settings-wordpress-url">
                <input id="settings-wordpress-url" type="url" value={siteUrl} onChange={(event) => setSiteUrl(event.target.value)} className={cn(inputClass, 'font-mono text-xs')} placeholder="https://example.com" disabled={isSaving} />
              </Field>
              <Field label="Username" htmlFor="settings-wordpress-username">
                <input id="settings-wordpress-username" value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} placeholder="WordPress username" autoComplete="off" disabled={isSaving} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
              <Field label="Application password" htmlFor="settings-wordpress-password" hint={settings.wordpress.hasApplicationPassword ? 'Saved · blank keeps it' : 'Write-only'}>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
                  <input id="settings-wordpress-password" type="password" value={applicationPassword} onChange={(event) => setApplicationPassword(event.target.value)} className={cn(inputClass, 'pl-10')} placeholder={settings.wordpress.hasApplicationPassword ? '••••••••' : 'Application password'} autoComplete="new-password" disabled={isSaving || removePassword} />
                </div>
              </Field>
              <Field label="Default status" htmlFor="settings-wordpress-status">
                <select id="settings-wordpress-status" value={defaultStatus} onChange={(event) => setDefaultStatus(event.target.value as ArticleStatus)} className={inputClass} disabled={isSaving}>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </Field>
            </div>
            {settings.wordpress.hasApplicationPassword && (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-400">
                <input type="checkbox" checked={removePassword} onChange={(event) => { setRemovePassword(event.target.checked); if (event.target.checked) setApplicationPassword(''); }} className="h-4 w-4 accent-violet-500" disabled={isSaving} />
                Remove the saved application password when saving
              </label>
            )}
            <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center">
              <Button variant="secondary" size="sm" onClick={() => void testWordPress()} isLoading={isTesting} disabled={isSaving || removePassword || !settings.wordpress.hasApplicationPassword}>
                {isTesting ? 'Testing saved credentials…' : <><PlugZap className="h-3.5 w-3.5" /> Test WordPress Connection</>}
              </Button>
              <p className="text-[11px] leading-5 text-zinc-600">
                {settings.wordpress.hasApplicationPassword ? 'Tests the last saved credentials. Save any edits first.' : 'Save a site URL, username, and application password to enable testing.'}
              </p>
            </div>
            {testResult && (
              <div role="status" className={cn('flex items-start gap-2 rounded-xl border p-3 text-xs leading-5', testResult.ok ? 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-300' : 'border-red-500/20 bg-red-500/[0.06] text-red-300')}>
                {testResult.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
                {testResult.message}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel shadow-panel">
          <div className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
            <Webhook className="h-4 w-4 text-accent-light" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-200">Optional webhook configuration</h2>
              <p className="mt-0.5 text-[11px] text-zinc-600">Store a global endpoint and encrypted shared secret.</p>
            </div>
          </div>
          <div className="space-y-5 p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Webhook URL" htmlFor="settings-webhook-url">
                <input id="settings-webhook-url" type="url" value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} className={cn(inputClass, 'font-mono text-xs')} placeholder="https://hooks.example.com/autoblog" disabled={isSaving || removeWebhook} />
              </Field>
              <Field label="Shared secret" htmlFor="settings-webhook-secret" hint={settings.webhook?.hasSecret ? 'Saved · blank keeps it' : 'Optional'}>
                <input id="settings-webhook-secret" type="password" value={webhookSecret} onChange={(event) => setWebhookSecret(event.target.value)} className={inputClass} placeholder={settings.webhook?.hasSecret ? '••••••••' : 'Shared webhook secret'} autoComplete="new-password" disabled={isSaving || removeWebhook || removeWebhookSecret} />
              </Field>
            </div>
            {settings.webhook?.hasSecret && (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-400">
                <input type="checkbox" checked={removeWebhookSecret} onChange={(event) => { setRemoveWebhookSecret(event.target.checked); if (event.target.checked) setWebhookSecret(''); }} className="h-4 w-4 accent-violet-500" disabled={isSaving || removeWebhook} />
                Remove only the saved webhook secret
              </label>
            )}
            {settings.webhook && (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-400">
                <input type="checkbox" checked={removeWebhook} onChange={(event) => setRemoveWebhook(event.target.checked)} className="h-4 w-4 accent-violet-500" disabled={isSaving} />
                Remove the entire webhook configuration when saving
              </label>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel shadow-panel">
          <div className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
            <BookOpenCheck className="h-4 w-4 text-accent-light" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-200">Editorial defaults</h2>
              <p className="mt-0.5 text-[11px] text-zinc-600">Used by autopilot and applied to the generator when settings load.</p>
            </div>
          </div>
          <div className="space-y-5 p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Default tone" htmlFor="settings-editorial-tone">
                <select id="settings-editorial-tone" value={defaultTone} onChange={(event) => setDefaultTone(event.target.value as Tone)} className={inputClass} disabled={isSaving}>
                  {TONES.map((tone) => <option key={tone}>{tone}</option>)}
                </select>
              </Field>
              <Field label="Default language" htmlFor="settings-editorial-language">
                <select id="settings-editorial-language" value={defaultLanguage} onChange={(event) => setDefaultLanguage(event.target.value)} className={inputClass} disabled={isSaving}>
                  {languageOptions.map((language) => <option key={language}>{language}</option>)}
                </select>
              </Field>
              <Field label="Default word count" htmlFor="settings-editorial-word-count">
                <input id="settings-editorial-word-count" type="number" min={300} max={5000} step={100} value={defaultWordCount} onChange={(event) => setDefaultWordCount(Number(event.target.value))} className={inputClass} required disabled={isSaving} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Recent articles to exclude" htmlFor="settings-recent-limit" hint="1–12">
                <input id="settings-recent-limit" type="number" min={1} max={12} value={recentArticleLimit} onChange={(event) => setRecentArticleLimit(Number(event.target.value))} className={inputClass} required disabled={isSaving} />
              </Field>
              <label className="flex cursor-pointer items-start gap-3 self-end rounded-xl border border-line bg-black/20 p-3.5 text-xs leading-5 text-zinc-400">
                <input type="checkbox" checked={rotateArchetypes} onChange={(event) => setRotateArchetypes(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-violet-500" disabled={isSaving} />
                <span><strong className="block font-medium text-zinc-300">Rotate article archetypes</strong>Advance the editorial structure between saved articles and across runs.</span>
              </label>
            </div>
          </div>
        </section>

        {error && <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-500/20 bg-red-500/[0.07] p-3.5 text-xs leading-5 text-red-300"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

        <div className="flex justify-end border-t border-line pt-5">
          <Button type="submit" size="lg" isLoading={isSaving}><Save className="h-4 w-4" /> Save settings</Button>
        </div>
      </form>
    </div>
  );
}
