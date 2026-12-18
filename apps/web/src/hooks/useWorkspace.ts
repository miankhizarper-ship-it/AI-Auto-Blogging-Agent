import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';
import type { ApiStatus, Article, AutomationRun, Keyword, PublicSettings, Site, SystemCapabilities } from '../types';

export function useWorkspace() {
  const [sites, setSites] = useState<Site[]>([]);
  const [keywords, setKeywords] = useState<Keyword[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [automationRuns, setAutomationRuns] = useState<AutomationRun[]>([]);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking');

  const checkHealth = useCallback(async () => {
    setApiStatus('checking');
    try {
      const health = await api.health();
      setCapabilities(health);
      setApiStatus('online');
      return true;
    } catch {
      setApiStatus('offline');
      return false;
    }
  }, []);

  const refreshSites = useCallback(async () => {
    const data = await api.listSites();
    setSites(data);
    return data;
  }, []);

  const refreshKeywords = useCallback(async () => {
    const data = await api.listKeywords();
    setKeywords(data);
    return data;
  }, []);

  const refreshArticles = useCallback(async () => {
    const data = await api.listArticles();
    setArticles(data);
    return data;
  }, []);

  const refreshAutomationRuns = useCallback(async () => {
    const data = await api.listAutomationRuns();
    setAutomationRuns(data);
    return data;
  }, []);

  const refreshCapabilities = useCallback(async () => {
    const data = await api.getSystemCapabilities();
    setCapabilities(data);
    return data;
  }, []);

  const refreshSettings = useCallback(async () => {
    const data = await api.getSettings();
    setSettings(data);
    return data;
  }, []);

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const results = await Promise.allSettled([
      refreshSites(),
      refreshKeywords(),
      refreshArticles(),
      refreshAutomationRuns(),
      refreshCapabilities(),
      refreshSettings(),
      checkHealth(),
    ]);

    const failure = results.find((result) => result.status === 'rejected');
    if (failure?.status === 'rejected') {
      setLoadError(errorMessage(failure.reason));
    }
    setIsLoading(false);
    return !failure;
  }, [checkHealth, refreshArticles, refreshAutomationRuns, refreshCapabilities, refreshKeywords, refreshSettings, refreshSites]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const addArticle = useCallback((article: Article) => {
    setArticles((current) => [article, ...current.filter((item) => item.id !== article.id)]);
  }, []);

  const addKeyword = useCallback((keyword: Keyword) => {
    setKeywords((current) => [keyword, ...current.filter((item) => item.id !== keyword.id)]);
  }, []);

  const updateArticle = useCallback((article: Article) => {
    setArticles((current) => {
      const exists = current.some((item) => item.id === article.id);
      return exists
        ? current.map((item) => item.id === article.id ? article : item)
        : [article, ...current];
    });
  }, []);

  return {
    sites,
    keywords,
    articles,
    automationRuns,
    capabilities,
    settings,
    isLoading,
    loadError,
    apiStatus,
    addArticle,
    addKeyword,
    updateArticle,
    refreshAll,
    refreshSites,
    refreshKeywords,
    refreshArticles,
    refreshAutomationRuns,
    refreshCapabilities,
    refreshSettings,
    checkHealth,
  };
}
