import type { PublicSite, Site } from '../types';

export const AUTH_SECRET_MASK = '••••••••';

/** Convert an internal entity to a response DTO without leaking credentials. */
export function toPublicSite(site: Site): PublicSite {
  const { authSecret, ...safeSite } = site;
  const hasSecret = Boolean(authSecret);
  return {
    ...safeSite,
    defaultStatus: safeSite.defaultStatus ?? 'draft',
    authSecret: hasSecret ? AUTH_SECRET_MASK : null,
    hasSecret,
  };
}
