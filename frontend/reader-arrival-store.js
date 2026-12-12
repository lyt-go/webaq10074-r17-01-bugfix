import { readRecords } from './release-evidence.js';
import { publicAlias, sameRoute } from './route-commitment.js';
import { siteNotice } from './site-notice-store.js';
import {
  entryApprovedFor, entryRetiredAt, entryUrl, invitationEntryTracked, readerEntryPath, syncServerRetirements,
} from './reader-entry-store.js';

const ARRIVAL = 'release-verify-desk:reader-arrival:';
const CONFIRMATIONS = 'release-verify-desk:reader-arrival-confirmations:';
const ARRIVAL_TYPE = 'public-reader-arrival';
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const BUILD = /^[a-f0-9]{64}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;
const RETIRED = '本次到访邀请的原入口已经停用，不能在本页确认。请向北岭柜台申请新核准的入口。';

function checkedInvitation(item) {
  if (!ID.test(item?.id ?? '') || !ID.test(item.requestId ?? '') || !publicAlias(item.path) ||
      !VERSION.test(item.version ?? '') || !BUILD.test(item.buildId ?? '') ||
      !Number.isFinite(Date.parse(item.publishedAt)) || typeof item.site !== 'string' ||
      !item.site.trim() || item.site.length > 80) {
    throw new Error('没有可办理的本站到访邀请。');
  }
  const { id, requestId, site, path, version, buildId, publishedAt } = item;
  return { id, requestId, site, path, version, buildId, publishedAt };
}

function serialize(key, action) {
  return navigator.locks ? navigator.locks.request(key, action) : action();
}

export function createInvitation(site, directions = '') {
  const shift = siteNotice(site);
  if (!shift?.readerRoute) throw new Error('请先按站点申请领取并启用正式读者指引。');
  const invitation = checkedInvitation({ ...shift, ...shift.readerRoute, id: crypto.randomUUID() });
  const record = { ...invitation, directions, issuedAt: new Date().toISOString(), activatedAt: shift.activatedAt };
  localStorage.setItem(ARRIVAL + invitation.id, JSON.stringify(record));
  return { record, url: entryUrl(record, invitation.path, directions) };
}

export function stationInvitation(site, id) {
  const record = readRecords(ARRIVAL + id);
  return record.id === id && record.site === site ? record : undefined;
}

/** Every invitation this station has issued, newest first. */
export function stationInvitations(site) {
  return Object.keys(localStorage)
    .filter(key => key.startsWith(ARRIVAL))
    .map(key => readRecords(key))
    .filter(record => record.site === site && typeof record.id === 'string' && ID.test(record.id))
    .sort((first, second) => String(second.issuedAt).localeCompare(String(first.issuedAt)));
}

export function readInvitation(fragment) {
  const fields = new URLSearchParams(fragment);
  if (!fields.has('id')) return;
  return checkedInvitation(Object.fromEntries(fields));
}

/** The durable first confirmation of an invitation, if one was ever written. */
export function readConfirmation(invitation) {
  if (!invitation) return undefined;
  const record = readRecords(CONFIRMATIONS + invitation.id);
  if (!record || record.id !== invitation.id || record.site !== invitation.site
      || !publicAlias(record.entry) || !Number.isFinite(Date.parse(record.confirmedAt))
      || record.version !== invitation.version || record.buildId !== invitation.buildId
      || record.publishedAt !== invitation.publishedAt) return undefined;
  return record;
}

/**
 * A confirmation only counts once the entry it was made on was formally
 * approved and had not been deactivated at that moment.
 */
export function confirmationEffective(record) {
  if (!record || record.admitted?.kind === 'recheck') return false;
  const retiredAt = entryRetiredAt(record.entry);
  return !retiredAt || Date.parse(record.confirmedAt) < Date.parse(retiredAt);
}

export function confirmationVoucher(record) {
  return {
    type: ARRIVAL_TYPE,
    formatVersion: 2,
    id: record.id,
    requestId: record.requestId,
    site: record.site,
    path: record.path,
    version: record.version,
    buildId: record.buildId,
    publishedAt: record.publishedAt,
    entry: record.entry,
    confirmedAt: record.confirmedAt,
    admitted: record.admitted ?? { kind: 'approved' },
  };
}

/**
 * Confirm a first arrival. The confirmation is written durably before the
 * reader sees any result, so a window closed mid-flight can later be picked up
 * from a new approved entry. Confirming and deactivating the same entry share
 * one lock, so whichever commits first is the actual order of events.
 */
export async function arrive(invitation, notice, entry) {
  if (!invitation) throw new Error('没有可办理的本站到访邀请。');
  await syncServerRetirements({ force: true });
  const path = entry ?? readerEntryPath(invitation);
  const samePublication = notice && notice.version === invitation.version
    && notice.buildId === invitation.buildId && notice.publishedAt === invitation.publishedAt;
  if (!samePublication) throw new Error('当前简报与到访邀请不符。');
  return serialize('reader-arrival-entry:' + path, () => {
    const prior = readConfirmation(invitation);
    if (prior && confirmationEffective(prior)) return confirmationVoucher(prior);
    if (!entryApprovedFor(invitation, path) || entryRetiredAt(path)) {
      // A site whose entries are tracked must go through its currently approved
      // entry. Other sites keep the plain original-address flow.
      throw new Error(invitationEntryTracked(invitation) || path !== invitation.path
        ? RETIRED : '当前简报与到访邀请不符。');
    }
    const confirmedAt = new Date().toISOString();
    // The invitation number and its original path stay unchanged. `entry`
    // records which entry actually established this confirmation.
    const record = { ...invitation, entry: path, confirmedAt, admitted: { kind: 'approved' } };
    localStorage.setItem(CONFIRMATIONS + invitation.id, JSON.stringify(record));
    return confirmationVoucher(record);
  });
}

function checkedVoucher(raw) {
  if (raw?.type !== ARRIVAL_TYPE || ![1, 2].includes(raw.formatVersion)
      || !Number.isFinite(Date.parse(raw.confirmedAt))) {
    throw new Error('请选择读者确认并下载的到访凭据。');
  }
  const invitation = checkedInvitation(raw);
  const entry = raw.formatVersion === 2 ? raw.entry ?? raw.path : raw.path;
  if (!publicAlias(entry)) throw new Error('这份到访凭据缺少确认入口。');
  return { invitation, entry, confirmedAt: raw.confirmedAt, admitted: raw.admitted };
}

/**
 * Redemption keeps the one real confirmation of an invitation. A voucher for
 * another site or publication is refused, and so is one confirmed on an entry
 * only after that entry was deactivated. Re-importing the same original
 * voucher returns the first redemption instead of opening a second one.
 */
export async function redeemArrival(site, text) {
  const raw = JSON.parse(text);
  const { invitation, entry, confirmedAt, admitted } = checkedVoucher(raw);
  const key = ARRIVAL + invitation.id;
  return serialize(key, () => {
    const original = stationInvitation(site, invitation.id);
    if (!original || original.site !== invitation.site || original.requestId !== invitation.requestId
        || !sameRoute(original, invitation)) {
      throw new Error('该凭据与本站发出的到访邀请不符。');
    }
    if (original.redeemedAt) return original;
    const retiredAt = entryRetiredAt(entry);
    const sealed = Boolean(original.confirmedAt) || Boolean(original.redeemedAt);
    if (admitted?.kind === 'recheck' || (!sealed && !entryApprovedFor(invitation, entry))
        || (retiredAt && Date.parse(confirmedAt) >= Date.parse(retiredAt))) {
      throw new Error('该凭据没有在入口停用前确立正式确认，不能在本站核销。');
    }
    const result = {
      ...original,
      confirmedAt,
      redeemedAt: new Date().toISOString(),
      entry,
      admitted: { kind: 'approved' },
    };
    localStorage.setItem(key, JSON.stringify(result));
    return result;
  });
}
