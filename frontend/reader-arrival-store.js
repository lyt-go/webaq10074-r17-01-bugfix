import { readRecords } from './release-evidence.js';
import { publicAlias, sameRoute } from './route-commitment.js';
import { siteNotice } from './site-notice-store.js';

const ARRIVAL = 'release-verify-desk:reader-arrival:';
const ARRIVAL_TYPE = 'public-reader-arrival';
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const BUILD = /^[a-f0-9]{64}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;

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

export function createInvitation(site, directions = '') {
  const shift = siteNotice(site);
  if (!shift?.readerRoute) throw new Error('请先按站点申请领取并启用正式读者指引。');
  const invitation = checkedInvitation({ ...shift, ...shift.readerRoute, id: crypto.randomUUID() });
  const record = { ...invitation, directions, issuedAt: new Date().toISOString(), activatedAt: shift.activatedAt };
  localStorage.setItem(ARRIVAL + invitation.id, JSON.stringify(record));
  const url = new URL(invitation.path, location.origin);
  url.searchParams.set('version', invitation.version);
  url.hash = new URLSearchParams({ ...invitation, directions }).toString();
  return { record, url };
}

export function stationInvitation(site, id) {
  const record = readRecords(ARRIVAL + id);
  return record.id === id && record.site === site ? record : undefined;
}

export function readInvitation(fragment) {
  const fields = new URLSearchParams(fragment);
  if (!fields.has('id')) return;
  return checkedInvitation(Object.fromEntries(fields));
}

export function arrive(invitation, notice) {
  if (!invitation || !sameRoute(invitation, { ...notice, path: invitation.path })) {
    throw new Error('当前简报与到访邀请不符。');
  }
  return { type: ARRIVAL_TYPE, formatVersion: 1, ...invitation, confirmedAt: new Date().toISOString() };
}

export async function redeemArrival(site, text) {
  const raw = JSON.parse(text);
  if (raw?.type !== ARRIVAL_TYPE || raw.formatVersion !== 1 || !Number.isFinite(Date.parse(raw.confirmedAt))) {
    throw new Error('请选择读者确认并下载的到访凭据。');
  }
  const voucher = checkedInvitation(raw);
  const key = ARRIVAL + voucher.id;
  const redeem = () => {
    const original = stationInvitation(site, voucher.id);
    if (!original || original.site !== voucher.site ||
        original.requestId !== voucher.requestId || !sameRoute(original, voucher)) {
      throw new Error('该凭据与本站发出的到访邀请不符。');
    }
    if (original.redeemedAt) return original;
    const result = { ...original, confirmedAt: raw.confirmedAt, redeemedAt: new Date().toISOString() };
    localStorage.setItem(key, JSON.stringify(result));
    return result;
  };
  return navigator.locks ? navigator.locks.request(key, redeem) : redeem();
}
