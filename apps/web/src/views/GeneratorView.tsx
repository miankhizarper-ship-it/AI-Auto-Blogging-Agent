import { useState } from 'react';
import { ArrowUpRight, BookOpenText, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';
import type { Article, GenerateArticleRequest, PublicSettings, Site, SystemCapabilities, View } from '../types';
import { GeneratorForm } from './GeneratorForm';
import { ArticlePreview, ArticlePreviewSkeleton } from '../components/article/ArticlePreview';
import { PreviewPlaceholder } from '../components/article/PreviewPlaceholder';
import { Button } from '../components/ui/Button';

interface GeneratorViewProps {
  sites: Site[];
  capabilities: SystemCapabilities | null;
  settings: PublicSettings | null;
  articleCount: number;
  onGenerated: (article: Article) => void;
  onArticleUpdated: (article: Article) => void;
  onNavigate: (view: View) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function GeneratorView({
  sites,
  capabilities,
  settings,
  articleCount,
  onGenerated,
  onArticleUpdated,
  onNavigate,
  onNotify,
}: GeneratorViewProps) {
  const [article, setArticle] = useState<Article | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async (input: GenerateArticleRequest) => {
    setIsGenerating(true);
    setError(null);
    try {
      const generated = await api.generateArticle(input);
      setArticle(generated);
      onGenerated(generated);
      onNotify('Your SEO article is ready to review.');
      if (window.innerWidth < 1280) {
        setTimeout(() => document.getElementById('article-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
      }
    } catch (generationError) {
      setError(errorMessage(generationError));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/[0.07] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-300">
            <Sparkles className="h-3 w-3" /> AI content generator
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] text-zinc-50 sm:text-[38px] sm:leading-tight">
            Create your next great article.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-500">
            From a single keyword to a structured, search-ready draft—complete with metadata, tags, and FAQs.
          </p>
        </div>
        {articleCount > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onNavigate('articles')} className="self-start sm:self-auto">
            <BookOpenText className="h-3.5 w-3.5" /> View library
            <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-500">{articleCount}</span>
            <ArrowUpRight className="h-3 w-3" />
          </Button>
        )}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="xl:sticky xl:top-[89px]">
          <GeneratorForm sites={sites} settings={settings} isGenerating={isGenerating} error={error} onGenerate={generate} />
        </div>
        <div id="article-result" className="min-w-0 scroll-mt-24">
          {isGenerating ? (
            <ArticlePreviewSkeleton capabilities={capabilities} />
          ) : article ? (
            <ArticlePreview
              key={article.id}
              article={article}
              sites={sites}
              onArticleUpdated={(updated) => {
                setArticle(updated);
                onArticleUpdated(updated);
              }}
              onNotify={onNotify}
            />
          ) : (
            <PreviewPlaceholder />
          )}
        </div>
      </div>
    </div>
  );
}
