import { readRecords } from './release-evidence.js';
import { acceptedRouteRequests, publicAlias, sameRoute } from './route-commitment.js';
import { siteNotice } from './site-notice-store.js';

const READER_PATH = '/release-notice.html';
const ALIAS_RULE = '别名映射';
const RETIREMENTS = 'release-verify-desk:reader-entry-retirements';
const RETIREMENTS_API = '/reader-entry-retirements';
const SCOPE = /^\/([\w-]+)\/release-notice\.html\/?$/;

// Retirements reported by the deployment service are merged with records kept
// by the coordinator tab. The service is authoritative for new windows (it
// answers 410), while the local record also lets an already-open reader page
// stop issuing new confirmations.
let servedRetirements = new Map();
let syncAttempt;

export function readerScope(path) {
  if (!publicAlias(path)) return undefined;
  const [, scope, ...segments] = path.split('/');
  return segments.some(Boolean) ? scope : undefined;
}

export function readerAliasRows() {
  const rows = readRecords('release-verify-desk:entries').public_path;
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => row && row['原始路径'] === READER_PATH && row['映射规则'] === ALIAS_RULE
    && publicAlias(row['公开路径']));
}

/** Whether this invitation belongs to a site whose original entry is tracked. */
export function invitationEntryTracked(invitation) {
  if (!invitation) return false;
  const tracked = new Set(readerAliasRows().map(row => row['公开路径']));
  for (const record of localRetirements()) tracked.add(record.path);
  for (const path of servedRetirements.keys()) tracked.add(path);
  for (const request of acceptedRouteRequests()) {
    if (request.site === invitation.site) tracked.add(request.path);
  }
  return tracked.has(invitation.path);
}

function localRetirements() {
  return Object.values(readRecords(RETIREMENTS)).filter(record => record && publicAlias(record.path)
    && typeof record.deactivatedAt === 'string' && Number.isFinite(Date.parse(record.deactivatedAt)));
}

export function retiredReaderEntries() {
  return [...localRetirements(), ...servedRetirements.values()]
    .sort((first, second) => second.deactivatedAt.localeCompare(first.deactivatedAt));
}

/** Earliest known deactivation time for an entry, if it has been deactivated. */
export function entryRetiredAt(path) {
  const times = [];
  for (const record of localRetirements()) if (record.path === path) times.push(record.deactivatedAt);
  const served = servedRetirements.get(path);
  if (served) times.push(served.deactivatedAt);
  if (!times.length) return undefined;
  // Use the earliest deactivation: an already-open page must not be able to
  // outlive the moment the coordinator recorded the deactivation.
  return times.sort()[0];
}

/**
 * An entry can issue new confirmations only while its alias row is still
 * marked confirmed and no deactivation has been recorded for it.
 */
export function entryAvailability(path) {
  if (!publicAlias(path)) return { active: false, reason: '入口地址无效。' };
  const deactivatedAt = entryRetiredAt(path);
  if (deactivatedAt) return { active: false, retired: true, deactivatedAt, reason: '入口已停用。' };
  const row = readerAliasRows().find(item => item['公开路径'] === path);
  if (row && row.status !== '已确认') {
    return { active: false, retired: true, reason: '入口已停用。' };
  }
  return { active: true, retired: false };
}

export function applyServerRetirements(list) {
  const next = new Map();
  for (const record of Array.isArray(list) ? list : []) {
    if (!record || !publicAlias(record.path) || typeof record.deactivatedAt !== 'string'
        || !Number.isFinite(Date.parse(record.deactivatedAt))) continue;
    const prior = next.get(record.path);
    if (prior && Date.parse(prior.deactivatedAt) <= Date.parse(record.deactivatedAt)) continue;
    next.set(record.path, {
      type: 'reader-entry-retirement',
      formatVersion: 1,
      path: record.path,
      deactivatedAt: record.deactivatedAt,
      ...(typeof record.reason === 'string' && record.reason ? { reason: record.reason } : {}),
    });
  }
  servedRetirements = next;
  return retiredReaderEntries();
}

/** Best-effort read of the deployment service's retirement ledger. */
export async function syncServerRetirements({ force = false } = {}) {
  if (typeof fetch !== 'function') return false;
  if (!force && syncAttempt) return syncAttempt;
  syncAttempt = (async () => {
    try {
      const response = await fetch(RETIREMENTS_API, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      // The deployment service only publishes this ledger when it keeps one.
      // A page served by an older deployment (no ledger) is not a failure.
      if (!response.ok) return false;
      const value = await response.json();
      if (value?.type !== 'reader-entry-retirements' || !Array.isArray(value.retirements)) return false;
      applyServerRetirements(value.retirements);
      return true;
    } catch {
      return false;
    } finally {
      syncAttempt = undefined;
    }
  })();
  return syncAttempt;
}

async function publishServerRetirement(record) {
  if (typeof fetch !== 'function') return false;
  try {
    const response = await fetch(RETIREMENTS_API, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ path: record.path, reason: record.reason, deactivatedAt: record.deactivatedAt }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function withdrawServerRetirement(path) {
  if (typeof fetch !== 'function') return false;
  try {
    const url = new URL(RETIREMENTS_API, location.origin);
    url.searchParams.set('path', path);
    const response = await fetch(url, { method: 'DELETE', cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

export async function retireReaderEntry(path, reason = '') {
  if (!publicAlias(path)) throw new Error('请选择已确认的读者入口地址。');
  if (!entryAvailability(path).active) throw new Error('该读者入口已经停用。');
  // Take the same lock a reader confirmation takes. If a confirmation is
  // already committing, it wins and its confirmedAt stays before deactivatedAt;
  // otherwise the deactivation wins and the page can no longer confirm.
  const retire = async () => {
    const records = readRecords(RETIREMENTS);
    const record = {
      type: 'reader-entry-retirement',
      formatVersion: 1,
      path,
      reason: typeof reason === 'string' ? reason.trim().slice(0, 200) : '',
      deactivatedAt: new Date().toISOString(),
    };
    // Record locally before contacting the service so an already-open reader
    // page sees the same deactivation time as the service answering 410.
    localStorage.setItem(RETIREMENTS, JSON.stringify({ ...records, [path]: record }));
    servedRetirements.set(path, record);
    await publishServerRetirement(record);
    return record;
  };
  return navigator.locks
    ? navigator.locks.request('reader-arrival-entry:' + path, retire)
    : retire();
}

export async function restoreReaderEntry(path) {
  const records = readRecords(RETIREMENTS);
  if (Object.hasOwn(records, path)) {
    delete records[path];
    localStorage.setItem(RETIREMENTS, JSON.stringify(records));
  }
  servedRetirements.delete(path);
  await withdrawServerRetirement(path);
  return true;
}

function samePublication(first, second) {
  return Boolean(first && second && first.version === second.version && first.buildId === second.buildId
    && first.publishedAt === second.publishedAt);
}

/**
 * Whether an entry is/was a formally approved reader entrance for this
 * invitation's site and publication. Retirement is checked separately; a
 * voucher confirmed before the deactivation time stays redeemable.
 */
export function entryApprovedFor(invitation, path) {
  if (!invitation || !publicAlias(path)) return false;
  // The station issued this invitation against `invitation.path`, so on a
  // reader device that holds only the publication (no coordinator ledger) that
  // address is approved until it is retired. Retirement is checked separately.
  if (path === invitation.path) return true;
  // Another entry must be one the coordinator actually approved for this site
  // and publication.
  const requests = acceptedRouteRequests().filter(request => request.site === invitation.site
    && samePublication(request, invitation));
  if (requests.some(request => request.path === path)) return true;
  const active = siteNotice(invitation.site);
  if (active && samePublication(active, invitation) && active.readerRoute
      && active.readerRoute.path === path && sameRoute(active, active.readerRoute)) return true;
  if (!requests.length) {
    return readerAliasRows().some(row => row['公开路径'] === path && row.status === '已确认');
  }
  return false;
}

/** Active, formally approved entries that can serve this invitation again. */
export function approvedEntriesFor(invitation) {
  if (!invitation) return [];
  const paths = new Set();
  if (entryAvailability(invitation.path).active) paths.add(invitation.path);
  for (const request of acceptedRouteRequests()) {
    if (request.site === invitation.site && samePublication(request, invitation)
        && entryAvailability(request.path).active) paths.add(request.path);
  }
  const active = siteNotice(invitation.site);
  if (active && samePublication(active, invitation) && active.readerRoute?.path
      && entryAvailability(active.readerRoute.path).active) {
    paths.add(active.readerRoute.path);
  }
  return [...paths].filter(path => entryApprovedFor(invitation, path));
}

/**
 * The entry the current page was actually served from. The deployment service
 * appends `entry` when it redirects an alias. A page that was opened before a
 * deactivation keeps that value, so it cannot resolve to a newly approved
 * entry merely because the ledger changed.
 */
export function readerEntryPath(invitation, page = location) {
  if (!invitation) return undefined;
  const pathname = page.pathname ?? '';
  const scope = SCOPE.exec(pathname)?.[1];
  let requested;
  try {
    requested = new URL(page.href).searchParams.get('entry');
  } catch {
    requested = new URLSearchParams(page.search ?? '').get('entry');
  }
  if (requested && publicAlias(requested) && (!scope || readerScope(requested) === scope)) return requested;
  if (scope) {
    if (readerScope(invitation.path) === scope) return invitation.path;
    const inScope = readerAliasRows().filter(row => readerScope(row['公开路径']) === scope);
    const active = inScope.find(row => row.status === '已确认' && entryAvailability(row['公开路径']).active);
    if (active) return active['公开路径'];
  }
  return invitation.path;
}

export function entryUrl(invitation, path, directions = '') {
  const url = new URL(path, location.origin);
  url.searchParams.set('version', invitation.version);
  url.searchParams.set('entry', path);
  url.hash = new URLSearchParams({
    id: invitation.id,
    requestId: invitation.requestId,
    site: invitation.site,
    path: invitation.path,
    version: invitation.version,
    buildId: invitation.buildId,
    publishedAt: invitation.publishedAt,
    directions: directions ?? invitation.directions ?? '',
  }).toString();
  return url;
}
