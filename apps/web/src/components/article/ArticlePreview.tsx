import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  FileCode2,
  FileText,
  Link2,
  ListChecks,
} from 'lucide-react';
import type { Article, Site, SystemCapabilities } from '../../types';
import { articleToMarkdown, formatDate, readingTime } from '../../lib/utils';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';
import { Button } from '../ui/Button';
import { StatusBadge, Tag } from '../ui/Badge';
import { PublishBar } from './PublishBar';
import { FeaturedImage } from './FeaturedImage';

interface ArticlePreviewProps {
  article: Article;
  sites: Site[];
  onArticleUpdated: (article: Article) => void;
  onBack?: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function ArticlePreview({ article, sites, onArticleUpdated, onBack, onNotify }: ArticlePreviewProps) {
  const { copiedId, copy } = useCopyToClipboard();
  const sanitizedContent = useMemo(
    () =>
      DOMPurify.sanitize(article.contentHtml, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button'],
        FORBID_ATTR: ['style'],
      }),
    [article.contentHtml],
  );

  const handleCopy = async (id: 'html' | 'markdown') => {
    try {
      if (id === 'html') {
        await copy(id, sanitizedContent);
        onNotify('Article HTML copied to your clipboard.');
      } else {
        await copy(id, articleToMarkdown({ ...article, contentHtml: sanitizedContent }));
        onNotify('Article Markdown copied to your clipboard.');
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Could not copy the article.', 'error');
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-panel shadow-panel animate-fade-up">
      <div className="flex flex-col gap-3 border-b border-line bg-white/[0.015] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-line p-2 text-zinc-500 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              aria-label="Back to articles"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <FileText className="h-4 w-4 text-accent-light" />
          <h2 className="text-sm font-medium text-zinc-200">Article preview</h2>
          <StatusBadge status={article.status} />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void handleCopy('html')}>
            {copiedId === 'html' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <FileCode2 className="h-3.5 w-3.5" />}
            {copiedId === 'html' ? 'Copied' : 'Copy HTML'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleCopy('markdown')}>
            {copiedId === 'markdown' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedId === 'markdown' ? 'Copied' : 'Copy Markdown'}
          </Button>
        </div>
      </div>

      {article.featuredImage && <FeaturedImage image={article.featuredImage} />}

      <PublishBar
        key={article.id}
        article={article}
        sites={sites}
        onPublished={onArticleUpdated}
        onNotify={onNotify}
      />

      <article className="mx-auto max-w-4xl px-5 py-8 sm:px-10 sm:py-10 lg:px-12">
        <header className="border-b border-line pb-8">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">
            <span className="h-px w-6 bg-accent" />
            <span>SEO article</span>
            {article.editorialMeta && (
              <span
                className="rounded-full border border-accent/15 bg-accent/[0.06] px-2 py-1 text-[9px] font-medium normal-case tracking-normal text-violet-300/80"
                title={`${article.editorialMeta.hookPatternId} · ${article.editorialMeta.excludedArticleIds.length} recent exclusions`}
              >
                {article.editorialMeta.archetypeName}
              </span>
            )}
          </div>
          <h1 className="font-display text-3xl font-semibold leading-[1.15] tracking-[-0.035em] text-zinc-50 sm:text-4xl">
            {article.title}
          </h1>

          <div className="mt-5 flex min-w-0 items-center gap-2 text-xs text-zinc-500">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
            <span className="truncate font-mono text-[11px]">/blog/{article.slug}</span>
          </div>

          <div className="mt-6 rounded-xl border border-line bg-black/20 p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
                Meta description
              </span>
              <span className="text-[10px] tabular-nums text-zinc-700">
                {article.metaDescription.length} chars
              </span>
            </div>
            <p className="text-sm leading-6 text-zinc-400">{article.metaDescription}</p>
          </div>

          <div className="mt-5 flex flex-wrap gap-2" aria-label="Article tags">
            {article.tags.map((tag) => <Tag key={tag}>#{tag}</Tag>)}
          </div>
        </header>

        <div
          className="article-content mt-8"
          dangerouslySetInnerHTML={{ __html: sanitizedContent }}
        />

        {article.faq.length > 0 && (
          <section className="mt-12 border-t border-line pt-8" aria-labelledby="faq-heading">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent/20 bg-accent/10 text-accent-light">
                <ListChecks className="h-4 w-4" />
              </div>
              <div>
                <h2 id="faq-heading" className="font-display text-xl font-semibold text-zinc-100">
                  Frequently asked questions
                </h2>
                <p className="mt-0.5 text-xs text-zinc-600">Quick answers for your readers</p>
              </div>
            </div>
            <div className="space-y-3">
              {article.faq.map((item, index) => (
                <details
                  key={`${item.question}-${index}`}
                  className="group overflow-hidden rounded-xl border border-line bg-black/20 open:border-accent/25 open:bg-accent/[0.035]"
                  open={index === 0}
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-medium text-zinc-200 marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
                    <span>{item.question}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-zinc-600 transition-transform duration-200 group-open:rotate-180 group-open:text-accent-light" />
                  </summary>
                  <p className="border-t border-line/70 px-5 py-4 text-sm leading-7 text-zinc-400">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>
        )}

        <footer className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-5 text-[11px] text-zinc-600">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" /> {formatDate(article.createdAt)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="h-3.5 w-3.5" /> {readingTime(sanitizedContent)} min read
          </span>
          <span className="ml-auto font-mono text-[9px] text-zinc-700">ID · {article.id.slice(0, 8)}</span>
        </footer>
      </article>
    </section>
  );
}

export function ArticlePreviewSkeleton({ capabilities }: { capabilities: SystemCapabilities | null }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-panel shadow-panel" role="status" aria-label="Generating article" aria-busy="true">
      <div className="flex h-[57px] items-center justify-between border-b border-line px-6">
        <div className="flex items-center gap-2 text-sm text-zinc-300">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
          Crafting your article…
        </div>
        <span className="text-[10px] text-zinc-600">
          {capabilities ? `JSON mode ${capabilities.jsonMode ? 'enabled' : 'disabled'}` : 'Runtime metadata unavailable'}
        </span>
      </div>
      <div className="mx-auto max-w-3xl px-6 py-10 sm:px-10">
        <div className="h-3 w-24 rounded bg-zinc-800" />
        <div className="mt-5 h-10 w-11/12 rounded-lg bg-zinc-800/80" />
        <div className="mt-3 h-10 w-3/5 rounded-lg bg-zinc-800/80" />
        <div className="mt-6 h-20 rounded-xl border border-line bg-black/20" />
        <div className="mt-10 space-y-4">
          {[100, 96, 98, 88, 100, 92, 70].map((width, index) => (
            <div
              key={index}
              className="h-3.5 animate-shimmer rounded bg-[linear-gradient(90deg,#1c1c1f_25%,#29292e_50%,#1c1c1f_75%)] bg-[length:200%_100%]"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
        <div className="mt-8 h-6 w-2/5 rounded bg-zinc-800" />
        <div className="mt-5 space-y-4">
          {[98, 94, 100, 82].map((width, index) => (
            <div key={index} className="h-3.5 rounded bg-zinc-800/70" style={{ width: `${width}%` }} />
          ))}
        </div>
        <p className="mt-10 text-center text-xs leading-5 text-zinc-600">
          {capabilities?.activeProvider ?? 'The active provider'} is researching, structuring, and writing your draft.
          <br />This usually takes 10–30 seconds.
        </p>
      </div>
    </section>
  );
}
