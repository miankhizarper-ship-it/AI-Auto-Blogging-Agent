import {
  normalizeEditorialDefaults,
  retrieveEditorialContext,
  toRecentEditorialArticle,
  withEditorialMeta,
} from '@ai-blog/shared';
import { generateWithGroq } from '../lib/groq';
import type { Repository } from '../repositories/Repository';
import { TONES } from '../types';
import type {
  Env,
  GeneratedArticleContent,
  GenerateArticleInput,
  Tone,
} from '../types';

export interface EditorialGenerateInput {
  keyword: string;
  siteId?: string;
  tone?: Tone;
  language?: string;
  wordCount?: number;
}

export interface EditorialGenerateOptions {
  generate?: (input: GenerateArticleInput, env: Env) => Promise<GeneratedArticleContent>;
  /** Groups articles from one manual/autopilot run for correct rotation. */
  runId?: string;
  /** Advances archetypes within a multi-item autopilot run. */
  rotationOffset?: number;
}

function validTone(value: string): Tone {
  return (TONES as readonly string[]).includes(value) ? value as Tone : 'Professional';
}

/**
 * Resolve settings, retrieve editorial guidance, generate, and attach metadata.
 * The generator seam remains injectable for deterministic existing/new tests.
 */
export async function generateEditorialArticle(
  repository: Repository,
  env: Env,
  input: EditorialGenerateInput,
  options: EditorialGenerateOptions = {},
): Promise<GeneratedArticleContent> {
  const [storedSettings, articles] = await Promise.all([
    repository.getSettings(),
    repository.listArticles(),
  ]);
  const defaults = normalizeEditorialDefaults(storedSettings?.editorial);
  const resolvedInput: GenerateArticleInput = {
    keyword: input.keyword,
    tone: input.tone ?? validTone(defaults.defaultTone),
    language: input.language ?? defaults.defaultLanguage,
    wordCount: input.wordCount ?? defaults.defaultWordCount,
    ...(input.siteId ? { siteId: input.siteId } : {}),
  };
  const recentArticles = articles
    .slice(0, defaults.recentArticleLimit)
    .map(toRecentEditorialArticle);
  const runId = options.runId ?? crypto.randomUUID();
  const persistedRotations = articles.filter((article) => (
    article.editorialMeta && article.editorialMeta.runId !== runId
  )).length;
  const retrieval = retrieveEditorialContext(input.keyword, recentArticles, {
    runId,
    rotationIndex: persistedRotations + Math.max(0, Math.floor(options.rotationOffset ?? 0)),
    rotateArchetypes: defaults.rotateArchetypes,
    recentArticleLimit: defaults.recentArticleLimit,
  });
  const generate = options.generate ?? generateWithGroq;
  const generated = await generate({ ...resolvedInput, editorial: retrieval }, env);
  return withEditorialMeta(generated, retrieval);
}
