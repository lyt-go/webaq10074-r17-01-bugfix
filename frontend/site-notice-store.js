import { readRecords } from './release-evidence.js';

export const SITE_NOTICES = 'release-verify-desk:active-site-notices';

export function siteNotice(site) {
  const records = readRecords(SITE_NOTICES);
  return Object.hasOwn(records, site) ? records[site] : undefined;
}

export function setSiteNotice(delivery) {
  const records = readRecords(SITE_NOTICES);
  const active = { ...delivery, activatedAt: new Date().toISOString() };
  localStorage.setItem(SITE_NOTICES, JSON.stringify({ ...records, [delivery.site]: active }));
}

export function clearSiteNotice(site, expected) {
  const records = readRecords(SITE_NOTICES);
  const active = records[site];
  if (expected && (!active || ['version', 'buildId', 'publishedAt', 'receivedAt', 'activatedAt']
    .some(field => active[field] !== expected[field]))) return false;
  delete records[site];
  localStorage.setItem(SITE_NOTICES, JSON.stringify(records));
  return true;
}
