import { normalizeEditorialDefaults } from '@ai-blog/shared';
import { AppError } from '../lib/errors';
import { assertEncryptionKey, decryptSecret, encryptSecret } from '../lib/encryption';
import { SETTINGS_ID } from '../repositories/constants';
import type { Repository } from '../repositories/Repository';
import type {
  ConnectionTestResult,
  Env,
  PublicSettings,
  Settings,
  Site,
  UpdateSettingsInput,
} from '../types';
import { base64Encode } from './adapters/helpers';
import { WordPressPublisher } from './adapters/WordPressPublisher';

export const SETTINGS_SECRET_MASK = '••••••••';

export function defaultSettings(timestamp = new Date().toISOString()): Settings {
  return {
    id: SETTINGS_ID,
    wordpress: {
      siteUrl: '',
      username: '',
      defaultStatus: 'draft',
    },
    editorial: normalizeEditorialDefaults(),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/** Merge legacy/partial documents with current non-secret defaults. */
export async function getSettingsOrDefaults(repository: Repository): Promise<Settings> {
  const stored = await repository.getSettings();
  if (!stored) return defaultSettings();
  const defaults = defaultSettings(stored.createdAt);
  return {
    ...defaults,
    ...stored,
    wordpress: { ...defaults.wordpress, ...stored.wordpress },
    ...(stored.webhook ? { webhook: { ...stored.webhook } } : {}),
    editorial: normalizeEditorialDefaults(stored.editorial),
    updatedAt: stored.updatedAt ?? defaults.updatedAt,
  };
}

/** Map internal ciphertext to fixed masks and boolean indicators only. */
export function toPublicSettings(settings: Settings | undefined): PublicSettings {
  const value = settings ?? defaultSettings();
  const hasApplicationPassword = Boolean(value.wordpress.applicationPassword);
  const hasWebhookSecret = Boolean(value.webhook?.authSecret);
  return {
    wordpress: {
      siteUrl: value.wordpress.siteUrl,
      username: value.wordpress.username,
      defaultStatus: value.wordpress.defaultStatus,
      applicationPassword: hasApplicationPassword ? SETTINGS_SECRET_MASK : null,
      hasApplicationPassword,
    },
    webhook: value.webhook ? {
      apiUrl: value.webhook.apiUrl,
      authSecret: hasWebhookSecret ? SETTINGS_SECRET_MASK : null,
      hasSecret: hasWebhookSecret,
    } : null,
    editorial: normalizeEditorialDefaults(value.editorial),
    createdAt: settings ? value.createdAt : null,
    updatedAt: settings ? value.updatedAt : null,
  };
}

export async function getPublicSettings(repository: Repository): Promise<PublicSettings> {
  return toPublicSettings(await repository.getSettings());
}

export async function updateSettings(
  repository: Repository,
  input: UpdateSettingsInput,
  env: Env,
): Promise<PublicSettings> {
  // Settings writes always require a valid key, including editorial-only writes,
  // so a production environment cannot accidentally save secrets without it.
  assertEncryptionKey(env);
  const current = await getSettingsOrDefaults(repository);
  const next: Settings = {
    ...current,
    wordpress: { ...current.wordpress },
    ...(current.webhook ? { webhook: { ...current.webhook } } : {}),
    editorial: { ...current.editorial },
    updatedAt: new Date().toISOString(),
  };

  if (input.wordpress) {
    if (input.wordpress.siteUrl !== undefined) next.wordpress.siteUrl = input.wordpress.siteUrl.trim();
    if (input.wordpress.username !== undefined) next.wordpress.username = input.wordpress.username.trim();
    if (input.wordpress.defaultStatus !== undefined) next.wordpress.defaultStatus = input.wordpress.defaultStatus;
    if (input.wordpress.applicationPassword === null) {
      delete next.wordpress.applicationPassword;
    } else if (input.wordpress.applicationPassword?.trim()) {
      next.wordpress.applicationPassword = await encryptSecret(input.wordpress.applicationPassword.trim(), env);
    }
  }

  if (input.webhook === null) {
    delete next.webhook;
  } else if (input.webhook) {
    const existing = next.webhook;
    const apiUrl = input.webhook.apiUrl !== undefined ? input.webhook.apiUrl.trim() : existing?.apiUrl ?? '';
    const replacementSecret = input.webhook.authSecret?.trim();
    if (!apiUrl && (replacementSecret || existing?.authSecret)) {
      throw new AppError(400, 'WEBHOOK_URL_REQUIRED', 'A webhook URL is required when a webhook secret is configured. Send webhook: null to remove the configuration.');
    }
    if (!apiUrl) {
      delete next.webhook;
    } else {
      const webhook = { apiUrl, ...(existing?.authSecret ? { authSecret: existing.authSecret } : {}) };
      if (input.webhook.authSecret === null) delete webhook.authSecret;
      else if (replacementSecret) webhook.authSecret = await encryptSecret(replacementSecret, env);
      next.webhook = webhook;
    }
  }

  if (input.editorial) {
    next.editorial = normalizeEditorialDefaults({ ...current.editorial, ...input.editorial });
  }

  return toPublicSettings(await repository.saveSettings(next));
}

function redactSettingsSecrets(message: string, secrets: Array<string | undefined>): string {
  let safe = message.slice(0, 1_000);
  for (const secret of secrets) {
    if (!secret) continue;
    for (const candidate of new Set([secret, base64Encode(secret)])) {
      safe = safe.split(candidate).join('[redacted]');
    }
  }
  return safe
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9+/_=.:-]+/gi, '$1 [redacted]')
    .replace(/((?:api[_-]?key|token|password|secret)\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]')
    .slice(0, 1_000);
}

export async function testWordPressSettings(
  repository: Repository,
  env: Env,
): Promise<ConnectionTestResult> {
  assertEncryptionKey(env);
  const settings = await getSettingsOrDefaults(repository);
  const { siteUrl, username, applicationPassword, defaultStatus } = settings.wordpress;
  if (!siteUrl || !username || !applicationPassword) {
    throw new AppError(
      400,
      'WORDPRESS_SETTINGS_INCOMPLETE',
      'Save a WordPress site URL, username, and application password before testing the connection.',
    );
  }

  const password = await decryptSecret(applicationPassword, env);
  const authSecret = `${username}:${password}`;
  const site: Site = {
    id: 'settings-wordpress-test',
    name: 'WordPress settings test',
    platform: 'wordpress',
    apiUrl: siteUrl,
    authSecret,
    defaultTone: 'Professional',
    language: settings.editorial.defaultLanguage,
    defaultStatus,
    createdAt: settings.createdAt,
  };
  const result = await new WordPressPublisher().testConnection(site);
  return {
    ...result,
    message: redactSettingsSecrets(result.message, [password, authSecret, env.ENCRYPTION_KEY]),
  };
}
