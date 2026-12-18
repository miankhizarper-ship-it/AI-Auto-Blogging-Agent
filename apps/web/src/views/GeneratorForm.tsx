import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Globe2,
  Languages,
  LockKeyhole,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { LANGUAGES, TONES } from '../types';
import type { GenerateArticleRequest, Language, PublicSettings, Site, Tone } from '../types';
import { Button } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { cn } from '../lib/utils';

interface GeneratorFormProps {
  sites: Site[];
  settings: PublicSettings | null;
  isGenerating: boolean;
  error: string | null;
  onGenerate: (input: GenerateArticleRequest) => Promise<void>;
}

const inputClass =
  'w-full rounded-xl border border-line bg-black/25 px-3.5 py-3 text-sm text-zinc-100 outline-none transition-all placeholder:text-zinc-700 hover:border-zinc-700 focus:border-accent/60 focus:ring-2 focus:ring-accent/10';

export function GeneratorForm({ sites, settings, isGenerating, error, onGenerate }: GeneratorFormProps) {
  const [keyword, setKeyword] = useState('');
  const [tone, setTone] = useState<Tone>('Professional');
  const [language, setLanguage] = useState<Language>('English');
  const [wordCount, setWordCount] = useState(1200);
  const [siteId, setSiteId] = useState('');
  const defaultsApplied = useRef(false);

  useEffect(() => {
    if (!settings || defaultsApplied.current) return;
    defaultsApplied.current = true;
    setTone(TONES.includes(settings.editorial.defaultTone as Tone)
      ? settings.editorial.defaultTone as Tone
      : 'Professional');
    setLanguage(LANGUAGES.includes(settings.editorial.defaultLanguage as Language)
      ? settings.editorial.defaultLanguage as Language
      : 'English');
    setWordCount(settings.editorial.defaultWordCount);
  }, [settings]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (keyword.trim().length < 2 || isGenerating) return;
    await onGenerate({
      keyword: keyword.trim(),
      tone,
      language,
      wordCount,
      ...(siteId ? { siteId } : {}),
    });
  };

  const handleKeyboardSubmit = (event: KeyboardEvent<HTMLFormElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-panel shadow-panel">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-accent-light" />
            <h2 className="text-sm font-semibold text-zinc-200">Article brief</h2>
          </div>
          <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-600">Step 1 of 1</span>
        </div>

        <form onSubmit={(event) => void submit(event)} onKeyDown={handleKeyboardSubmit} className="space-y-5 p-5">
          <Field label="Target keyword" htmlFor="keyword" hint="Required">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
              <input
                id="keyword"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                className={cn(inputClass, 'py-3.5 pl-10 pr-4')}
                placeholder="e.g. sustainable living on a budget"
                minLength={2}
                maxLength={200}
                required
                disabled={isGenerating}
                autoComplete="off"
              />
            </div>
          </Field>

          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
            <Field label="Tone" htmlFor="tone">
              <div className="relative">
                <select
                  id="tone"
                  value={tone}
                  onChange={(event) => setTone(event.target.value as Tone)}
                  className={cn(inputClass, 'appearance-none pr-8')}
                  disabled={isGenerating}
                >
                  {TONES.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
              </div>
            </Field>

            <Field label="Language" htmlFor="language">
              <div className="relative">
                <select
                  id="language"
                  value={language}
                  onChange={(event) => setLanguage(event.target.value as Language)}
                  className={cn(inputClass, 'appearance-none pr-8')}
                  disabled={isGenerating}
                >
                  {LANGUAGES.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
              </div>
            </Field>
          </div>

          <Field label="Target word count" htmlFor="wordCount" hint="300–5,000">
            <div className="relative">
              <input
                id="wordCount"
                type="number"
                min={300}
                max={5000}
                step={100}
                value={wordCount}
                onChange={(event) => setWordCount(Number(event.target.value))}
                className={cn(inputClass, 'pr-16 tabular-nums')}
                required
                disabled={isGenerating}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-zinc-600">words</span>
            </div>
            <div className="flex gap-2 pt-1">
              {[800, 1200, 1800].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setWordCount(count)}
                  disabled={isGenerating}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                    wordCount === count
                      ? 'border-accent/30 bg-accent/10 text-violet-300'
                      : 'border-line text-zinc-600 hover:border-zinc-600 hover:text-zinc-300',
                  )}
                >
                  {count.toLocaleString()}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Publishing site" htmlFor="site" hint="Optional">
            <div className="relative">
              <Globe2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
              <select
                id="site"
                value={siteId}
                onChange={(event) => setSiteId(event.target.value)}
                className={cn(inputClass, 'appearance-none pl-10 pr-8')}
                disabled={isGenerating}
              >
                <option value="">Default Site (auto-created)</option>
                {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
            </div>
          </Field>

          {error && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-500/20 bg-red-500/[0.07] p-3.5 text-xs leading-5 text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="border-t border-line pt-5">
            <Button type="submit" size="lg" className="w-full" isLoading={isGenerating} disabled={keyword.trim().length < 2}>
              {isGenerating ? (
                <>Generating your article…</>
              ) : (
                <><Sparkles className="h-4 w-4" /> Generate SEO Article</>
              )}
            </Button>
            <div className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-zinc-600">
              <LockKeyhole className="h-3 w-3" /> Your API key stays securely on the server
            </div>
          </div>
        </form>
      </section>

      <div className="flex items-start gap-3 rounded-xl border border-accent/10 bg-accent/[0.035] p-4">
        <Languages className="mt-0.5 h-4 w-4 shrink-0 text-accent-light/70" />
        <div>
          <p className="text-xs font-medium text-zinc-400">Specific briefs make better articles.</p>
          <p className="mt-1 text-[11px] leading-5 text-zinc-600">
            Try “beginner strength training at home” instead of just “fitness”. Press Ctrl/⌘ + Enter to generate.
          </p>
        </div>
      </div>
    </div>
  );
}
