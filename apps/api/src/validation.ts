import { z } from 'zod';
import { ARTICLE_STATUSES, SITE_PLATFORMS, TONES } from './types';

const keyword = z.string().trim().min(2, 'Keyword must be at least 2 characters.').max(200);
const siteId = z.string().trim().min(1, 'siteId cannot be empty.').max(200);
const language = z.string().trim().min(2, 'Language is required.').max(80);
const siteName = z.string().trim().min(2, 'Site name must be at least 2 characters.').max(120);
const sitePlatform = z.enum(SITE_PLATFORMS);
const tone = z.enum(TONES);
const articleStatus = z.enum(ARTICLE_STATUSES);
const authSecret = z.string().trim().max(4_096, 'authSecret is too long.');
// Require a real calendar date and an explicit timezone. Date.parse alone is
// insufficient because it normalizes impossible dates such as February 30.
const isoDateTime = z.string().trim().pipe(z.iso.datetime({ offset: true }));
const apiUrl = z
  .string()
  .trim()
  .url('apiUrl must be a valid URL.')
  .max(2_000)
  .refine((value) => /^https?:\/\//i.test(value), 'apiUrl must use HTTP or HTTPS.')
  .refine((value) => {
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  }, 'Credentials must be stored in authSecret, not embedded in apiUrl.');

export const createSiteSchema = z.object({
  name: siteName,
  platform: sitePlatform,
  apiUrl,
  authSecret: authSecret.optional(),
  defaultTone: tone.default('Professional'),
  language: language.default('English'),
  defaultStatus: articleStatus.default('draft'),
});

// Do not derive this with createSiteSchema.partial(): Zod defaults would still
// run for omitted fields and accidentally reset existing site preferences.
export const updateSiteSchema = z.object({
  name: siteName.optional(),
  platform: sitePlatform.optional(),
  apiUrl: apiUrl.optional(),
  authSecret: authSecret.nullable().optional(),
  defaultTone: tone.optional(),
  language: language.optional(),
  defaultStatus: articleStatus.optional(),
}).refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  'Provide at least one field to update.',
);

const optionalSettingsUrl = z
  .string()
  .trim()
  .max(2_000)
  .refine((value) => value === '' || apiUrl.safeParse(value).success, 'Must be empty or a valid HTTP(S) URL without embedded credentials.');

const wordpressSettingsUpdateSchema = z.object({
  siteUrl: optionalSettingsUrl.optional(),
  username: z.string().trim().max(200).optional(),
  applicationPassword: z.string().max(4_096).nullable().optional(),
  defaultStatus: articleStatus.optional(),
}).refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  'Provide at least one WordPress settings field.',
);

const webhookSettingsUpdateSchema = z.object({
  apiUrl: optionalSettingsUrl.optional(),
  authSecret: z.string().max(4_096).nullable().optional(),
}).refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  'Provide at least one webhook settings field.',
);

export const updateSettingsSchema = z.object({
  wordpress: wordpressSettingsUpdateSchema.optional(),
  webhook: webhookSettingsUpdateSchema.nullable().optional(),
  editorial: z.object({
    defaultTone: tone.optional(),
    defaultLanguage: language.optional(),
    defaultWordCount: z.number().int().min(300).max(5_000).optional(),
    rotateArchetypes: z.boolean().optional(),
    recentArticleLimit: z.number().int().min(1).max(12).optional(),
  }).refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Provide at least one editorial default.',
  ).optional(),
}).refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  'Provide at least one settings field to update.',
);

export const createKeywordSchema = z.object({
  keyword,
  siteId: siteId.optional(),
  scheduledFor: isoDateTime.optional(),
  maxAttempts: z.number().int().min(1).max(25).optional(),
});

export const automationRunSchema = z.object({
  batchSize: z.number().int().min(1).max(25).optional(),
}).optional();

export const automationRunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const generateArticleSchema = z.object({
  keyword,
  tone,
  language,
  wordCount: z
    .number({ error: 'wordCount must be a number.' })
    .int('wordCount must be a whole number.')
    .min(300, 'wordCount must be at least 300.')
    .max(5_000, 'wordCount cannot exceed 5,000.'),
  siteId: siteId.optional(),
});

export const publishArticleSchema = z.object({
  siteId,
  status: articleStatus.optional(),
});

export const generatedArticleContentSchema = z.object({
  title: z.string().trim().min(5).max(180),
  slug: z.string().trim().min(3).max(220),
  metaDescription: z.string().trim().min(20).max(320),
  contentHtml: z
    .string()
    .trim()
    .min(50)
    .max(100_000)
    .refine(
      (value) => !/<script|javascript:|on[a-z]+\s*=/i.test(value),
      'Generated HTML contains unsafe markup.',
    ),
  tags: z.array(z.string().trim().min(1).max(60)).min(1).max(12),
  faq: z
    .array(
      z.object({
        question: z.string().trim().min(5).max(300),
        answer: z.string().trim().min(5).max(5_000),
      }),
    )
    .min(1)
    .max(10),
});
