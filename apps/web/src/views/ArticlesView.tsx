import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  ChevronDown,
  Clock3,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { errorMessage, formatDate, readingTime, safeHttpUrl } from '../lib/utils';
import type { Article, ArticleStatus, Keyword, Site } from '../types';
import { ArticlePreview } from '../components/article/ArticlePreview';
import { Button } from '../components/ui/Button';
import { StatusBadge, Tag } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';

interface ArticlesViewProps {
  articles: Article[];
  keywords: Keyword[];
  sites: Site[];
  isLoading: boolean;
  onRefresh: () => Promise<Article[]>;
  onArticleUpdated: (article: Article) => void;
  onNavigateToGenerator: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type Filter = 'all' | ArticleStatus;

export function ArticlesView({
  articles,
  keywords,
  sites,
  isLoading,
  onRefresh,
  onArticleUpdated,
  onNavigateToGenerator,
  onNotify,
}: ArticlesViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const filteredArticles = useMemo(() => {
    const query = search.trim().toLowerCase();
    return articles.filter((article) => {
      const matchesStatus = filter === 'all' || article.status === filter;
      const matchesSearch =
        !query ||
        [article.title, article.slug, article.metaDescription, ...article.tags]
          .join(' ')
          .toLowerCase()
          .includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [articles, filter, search]);

  const selectedArticle = articles.find((article) => article.id === selectedId) ?? null;

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefresh();
      onNotify('Article library refreshed.');
    } catch (refreshError) {
      onNotify(errorMessage(refreshError), 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  if (selectedArticle) {
    return (
      <div className="mx-auto max-w-[1200px] animate-fade-up">
        <ArticlePreview
          article={selectedArticle}
          sites={sites}
          onArticleUpdated={onArticleUpdated}
          onBack={() => setSelectedId(null)}
          onNotify={onNotify}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] animate-fade-up">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">
            <BookOpenText className="h-3.5 w-3.5" /> Your content collection
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] text-zinc-50 sm:text-[36px]">Articles library</h1>
          <p className="mt-3 text-sm leading-6 text-zinc-500">Review, search, and export every article you have generated.</p>
        </div>
        <Button onClick={onNavigateToGenerator}><Sparkles className="h-4 w-4" /> New article</Button>
      </div>

      <section className="overflow-hidden rounded-2xl border border-line bg-panel shadow-panel">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search titles, slugs, or tags…"
              aria-label="Search articles"
              className="w-full rounded-xl border border-line bg-black/25 py-2.5 pl-10 pr-4 text-sm text-zinc-200 outline-none transition-all placeholder:text-zinc-700 hover:border-zinc-700 focus:border-accent/60 focus:ring-2 focus:ring-accent/10"
            />
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value as Filter)}
                aria-label="Filter articles by status"
                className="appearance-none rounded-xl border border-line bg-black/25 py-2.5 pl-3.5 pr-9 text-xs text-zinc-400 outline-none transition-colors hover:border-zinc-700 focus:border-accent/60"
              >
                <option value="all">All statuses</option>
                <option value="draft">Drafts</option>
                <option value="published">Published</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
            </div>
            <Button variant="secondary" size="md" onClick={() => void refresh()} isLoading={isRefreshing} aria-label="Refresh articles">
              {!isRefreshing && <RefreshCw className="h-4 w-4" />}
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </div>
        </div>

        {!isLoading && articles.length > 0 && (
          <div className="flex items-center justify-between border-b border-line bg-black/10 px-5 py-3 text-[11px] text-zinc-600 sm:px-6">
            <span>Showing <strong className="font-medium text-zinc-400">{filteredArticles.length}</strong> of {articles.length} articles</span>
            <span className="hidden sm:inline">Click an article to open the full preview</span>
          </div>
        )}

        {isLoading ? (
          <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 xl:grid-cols-3" aria-label="Loading articles" aria-busy="true">
            {[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="h-64 animate-pulse rounded-xl border border-line bg-white/[0.025]" />)}
          </div>
        ) : filteredArticles.length === 0 ? (
          <EmptyState
            icon={articles.length === 0 ? BookOpenText : Search}
            title={articles.length === 0 ? 'Your library starts with one idea' : 'No articles match your search'}
            description={articles.length === 0 ? 'Generate your first SEO article and it will be saved here automatically.' : 'Try a different keyword, tag, or status filter.'}
            action={articles.length === 0 ? (
              <Button onClick={onNavigateToGenerator}><Sparkles className="h-4 w-4" /> Generate your first article</Button>
            ) : (
              <Button variant="secondary" onClick={() => { setSearch(''); setFilter('all'); }}>Clear filters</Button>
            )}
          />
        ) : (
          <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 xl:grid-cols-3">
            {filteredArticles.map((article) => {
              const keyword = keywords.find((item) => item.id === article.keywordId)?.keyword;
              const site = sites.find((item) => item.id === article.siteId)?.name;
              const featuredImageUrl = safeHttpUrl(article.featuredImage?.url);
              return (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => { setSelectedId(article.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="group flex min-h-[280px] flex-col rounded-xl border border-line bg-black/20 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/30 hover:bg-accent/[0.025] hover:shadow-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className="relative flex h-9 w-12 shrink-0 items-center justify-center rounded-lg border border-line bg-raised text-zinc-500 transition-colors group-hover:border-accent/20 group-hover:text-accent-light"
                      title={article.featuredImage ? `Featured image${article.featuredImage.creditName ? ` · Photo by ${article.featuredImage.creditName}` : ''}` : undefined}
                    >
                      <FileText className="h-4 w-4" />
                      {featuredImageUrl && (
                        <img
                          src={featuredImageUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={(event) => { event.currentTarget.style.display = 'none'; }}
                          className="absolute inset-0 h-full w-full rounded-[7px] object-cover"
                        />
                      )}
                      {article.featuredImage && (
                        <span className="absolute -bottom-1 -right-1 rounded-full border border-accent/25 bg-[#17131f] p-1 text-violet-300 shadow-md" aria-label="Has featured image">
                          <ImageIcon className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </div>
                    <StatusBadge status={article.status} />
                  </div>
                  <h2 className="mt-5 line-clamp-2 font-display text-lg font-semibold leading-6 tracking-[-0.02em] text-zinc-100 transition-colors group-hover:text-white">
                    {article.title}
                  </h2>
                  <p className="mt-2.5 line-clamp-2 text-xs leading-5 text-zinc-600">{article.metaDescription}</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {article.tags.slice(0, 3).map((tag) => <Tag key={tag}>{tag}</Tag>)}
                    {article.tags.length > 3 && <span className="px-1 py-1 text-[10px] text-zinc-600">+{article.tags.length - 3}</span>}
                  </div>
                  <div className="mt-auto border-t border-line/70 pt-4">
                    <div className="flex items-center justify-between gap-3 text-[10px] text-zinc-600">
                      <span className="truncate">{keyword ?? site ?? 'Generated article'}</span>
                      <span className="inline-flex shrink-0 items-center gap-1"><Clock3 className="h-3 w-3" />{readingTime(article.contentHtml)} min</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[10px] text-zinc-700">
                      <span>{formatDate(article.createdAt)}</span>
                      <span className="inline-flex items-center gap-1 font-medium text-zinc-500 transition-colors group-hover:text-accent-light">Read article <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" /></span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
