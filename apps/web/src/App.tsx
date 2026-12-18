import { useCallback, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { Toast } from './components/ui/Toast';
import type { ToastMessage } from './components/ui/Toast';
import { Button } from './components/ui/Button';
import { GeneratorView } from './views/GeneratorView';
import { KeywordsView } from './views/KeywordsView';
import { ArticlesView } from './views/ArticlesView';
import { SitesView } from './views/SitesView';
import { AutomationView } from './views/AutomationView';
import { SettingsView } from './views/SettingsView';
import { useWorkspace } from './hooks/useWorkspace';
import type { Article, Keyword, View } from './types';

export default function App() {
  const [activeView, setActiveView] = useState<View>('generator');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const workspace = useWorkspace();

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ id: Date.now(), message, type });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);

  const navigate = useCallback((view: View) => {
    setActiveView(view);
    setIsSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleGenerated = useCallback((article: Article) => {
    workspace.addArticle(article);
    void Promise.allSettled([workspace.refreshSites(), workspace.refreshKeywords()]);
  }, [workspace.addArticle, workspace.refreshKeywords, workspace.refreshSites]);

  const handleArticleUpdated = useCallback((article: Article) => {
    workspace.updateArticle(article);
    void workspace.refreshKeywords().catch((error: unknown) => {
      notify(error instanceof Error ? error.message : 'Could not refresh the keyword queue.', 'error');
    });
  }, [notify, workspace.refreshKeywords, workspace.updateArticle]);

  const handleKeywordAdded = useCallback((keyword: Keyword) => {
    workspace.addKeyword(keyword);
    void workspace.refreshSites().catch((error: unknown) => {
      notify(error instanceof Error ? error.message : 'Could not refresh sites.', 'error');
    });
  }, [notify, workspace.addKeyword, workspace.refreshSites]);

  return (
    <div className="min-h-screen bg-obsidian text-zinc-100">
      <a href="#main-content" className="fixed left-4 top-3 z-[110] -translate-y-20 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-transform focus:translate-y-0">Skip to content</a>
      <Sidebar
        activeView={activeView}
        onNavigate={navigate}
        articleCount={workspace.articles.length}
        keywordCount={workspace.keywords.length}
        siteCount={workspace.sites.length}
        capabilities={workspace.capabilities}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      <div className="min-h-screen lg:pl-[264px]">
        <Header
          activeView={activeView}
          apiStatus={workspace.apiStatus}
          capabilities={workspace.capabilities}
          onMenu={() => setIsSidebarOpen(true)}
          onCheckHealth={() => void workspace.checkHealth()}
        />

        <main id="main-content" className="p-5 sm:p-8 lg:p-10">
          {workspace.loadError && (
            <div role="alert" className="mx-auto mb-6 flex max-w-[1500px] flex-col gap-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4 text-xs text-amber-200 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-medium">Some workspace data could not be loaded.</p>
                  <p className="mt-1 leading-5 text-amber-200/60">{workspace.loadError}</p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void workspace.refreshAll()} className="shrink-0 border-amber-500/20 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"><RefreshCw className="h-3.5 w-3.5" /> Retry</Button>
            </div>
          )}

          {activeView === 'generator' && (
            <GeneratorView
              sites={workspace.sites}
              capabilities={workspace.capabilities}
              settings={workspace.settings}
              articleCount={workspace.articles.length}
              onGenerated={handleGenerated}
              onArticleUpdated={handleArticleUpdated}
              onNavigate={navigate}
              onNotify={notify}
            />
          )}
          {activeView === 'keywords' && (
            <KeywordsView
              keywords={workspace.keywords}
              sites={workspace.sites}
              isLoading={workspace.isLoading}
              onAdded={handleKeywordAdded}
              onRefresh={workspace.refreshKeywords}
              onNotify={notify}
            />
          )}
          {activeView === 'articles' && (
            <ArticlesView
              articles={workspace.articles}
              keywords={workspace.keywords}
              sites={workspace.sites}
              isLoading={workspace.isLoading}
              onRefresh={workspace.refreshArticles}
              onArticleUpdated={handleArticleUpdated}
              onNavigateToGenerator={() => navigate('generator')}
              onNotify={notify}
            />
          )}
          {activeView === 'sites' && (
            <SitesView
              sites={workspace.sites}
              isLoading={workspace.isLoading}
              onRefresh={workspace.refreshSites}
              onNotify={notify}
            />
          )}
          {activeView === 'automation' && (
            <AutomationView
              keywords={workspace.keywords}
              runs={workspace.automationRuns}
              capabilities={workspace.capabilities}
              isLoading={workspace.isLoading}
              onRefreshRuns={workspace.refreshAutomationRuns}
              onRefreshCapabilities={workspace.refreshCapabilities}
              onRefreshKeywords={workspace.refreshKeywords}
              onRefreshArticles={workspace.refreshArticles}
              onNotify={notify}
            />
          )}
          {activeView === 'settings' && (
            <SettingsView
              settings={workspace.settings}
              isLoading={workspace.isLoading}
              onRefresh={workspace.refreshSettings}
              onNotify={notify}
            />
          )}
        </main>

        <footer className="flex flex-col gap-1 border-t border-line/60 px-5 py-5 text-[10px] text-zinc-700 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
          <span>AutoBlog AI · {workspace.capabilities?.activeProvider ?? 'Runtime unavailable'}</span>
          <span className="sm:text-right" title={workspace.capabilities?.model ?? 'Model unavailable'}>
            {workspace.capabilities
              ? `${workspace.capabilities.model} · ${workspace.capabilities.storageDriver} storage · JSON ${workspace.capabilities.jsonMode ? 'on' : 'off'}`
              : 'Live runtime metadata unavailable'}
          </span>
        </footer>
      </div>

      <Toast toast={toast} onClose={closeToast} />
    </div>
  );
}
