import { buildEditorialPrompt, withEditorialMeta } from '@ai-blog/shared';
import type {
  Env,
  GeneratedArticleContent,
  GenerateArticleInput,
} from '../types';
import { generatedArticleContentSchema } from '../validation';
import { AppError } from './errors';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
const PLACEHOLDER_KEY = 'your_groq_api_key_here';

interface GroqResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
}

export function assertGroqConfigured(env: Env): string {
  const apiKey = env.GROQ_API_KEY?.trim();
  if (!apiKey || apiKey === PLACEHOLDER_KEY) {
    throw new AppError(
      503,
      'GROQ_NOT_CONFIGURED',
      'GROQ_API_KEY is missing. Add it to apps/api/.dev.vars and restart the API.',
    );
  }
  return apiKey;
}

function buildSystemPrompt(input: GenerateArticleInput): string {
  const editorialPrompt = input.editorial ? `\n\n${buildEditorialPrompt(input.editorial)}` : '';
  return `You are an expert SEO content strategist and senior editorial writer. Create an original, useful article that satisfies search intent without keyword stuffing or fabricated facts.

Return ONLY one valid JSON object. Do not use Markdown fences or add commentary. The object must have exactly these fields:
{
  "title": "compelling, accurate title (50-65 characters when possible)",
  "slug": "lowercase-kebab-case-url-slug",
  "metaDescription": "specific, compelling meta description (150-160 characters when possible)",
  "contentHtml": "complete article body as semantic HTML",
  "tags": ["5-8 relevant, lowercase tags"],
  "faq": [{"question": "a real reader question", "answer": "a concise, useful answer"}]
}

Article requirements:
- Write in ${input.language} with a ${input.tone} tone.
- Target approximately ${input.wordCount} words in contentHtml, excluding the FAQ.
- Focus on the keyword: "${input.keyword}". Use it naturally in the title, introduction, and relevant headings; prioritize readability over exact-match repetition.
- contentHtml must contain only the article body: semantic <h2> and <h3> headings, <p> paragraphs, and <ul>/<ol> with <li> where useful. <strong>, <em>, and <blockquote> are allowed.
- Do not include <html>, <head>, <body>, <h1>, Markdown, scripts, inline event handlers, external images, or unsupported claims.
- Start with a strong introduction, follow a logical H2/H3 hierarchy, and end with a useful conclusion.
- Include 3-5 FAQ items with distinct questions and direct answers. FAQ answers must be plain text, not HTML.
- Do not wrap the JSON in quotes and do not omit any required field.${editorialPrompt}`;
}

function parseJsonContent(content: string): unknown {
  // Groq's JSON mode should return raw JSON. Removing an accidental code fence
  // gives a clearer recovery path while still rejecting every malformed payload.
  const normalized = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(normalized) as unknown;
  } catch {
    throw new AppError(
      502,
      'INVALID_AI_JSON',
      'Groq returned malformed JSON. No article was saved; please try again.',
    );
  }
}

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 220);
}

export async function generateWithGroq(
  input: GenerateArticleInput,
  env: Env,
): Promise<GeneratedArticleContent> {
  const apiKey = assertGroqConfigured(env);
  const model = env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;

  let response: Response;
  try {
    response = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: buildSystemPrompt(input) },
          {
            role: 'user',
            content: `Create the SEO article now. Keyword: ${input.keyword}. Language: ${input.language}. Tone: ${input.tone}. Target word count: ${input.wordCount}.`,
          },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.7,
        max_tokens: Math.min(16_000, Math.max(3_000, input.wordCount * 3)),
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
    throw new AppError(
      timedOut ? 504 : 502,
      timedOut ? 'GROQ_TIMEOUT' : 'GROQ_NETWORK_ERROR',
      timedOut
        ? 'Groq took too long to respond. Please try again with a shorter word count.'
        : 'Could not reach Groq. Check your connection and try again.',
    );
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as GroqResponse | null;
    const detail = body?.error?.message?.slice(0, 300);
    throw new AppError(
      502,
      'GROQ_UPSTREAM_ERROR',
      `Groq request failed with status ${response.status}${detail ? `: ${detail}` : '.'}`,
    );
  }

  const payload = (await response.json().catch(() => null)) as GroqResponse | null;
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) {
    throw new AppError(
      502,
      'EMPTY_AI_RESPONSE',
      'Groq returned an empty response. No article was saved; please try again.',
    );
  }

  const parsed = generatedArticleContentSchema.safeParse(parseJsonContent(content));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError(
      502,
      'INVALID_AI_RESPONSE',
      `Groq returned an invalid article${issue ? ` (${issue.path.join('.')}: ${issue.message})` : ''}. Please try again.`,
    );
  }

  const normalized = {
    ...parsed.data,
    slug: slugify(parsed.data.slug) || slugify(parsed.data.title) || 'untitled-article',
    tags: [...new Set(parsed.data.tags.map((tag) => tag.toLowerCase()))],
  };
  return input.editorial ? withEditorialMeta(normalized, input.editorial) : normalized;
}
