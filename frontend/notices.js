import { readReceipts, readRecords } from './release-evidence.js';

export const NOTICE_STORAGE_KEY = 'release-verify-desk:reader-notices';

export function publishNotice(version, safeMarkup) {
  const receipt = readReceipts()[version];
  if (!receipt) return null;
  const notice = { version, buildId: receipt.buildId, markup: safeMarkup, publishedAt: new Date().toISOString() };
  localStorage.setItem(NOTICE_STORAGE_KEY, JSON.stringify({ ...readRecords(NOTICE_STORAGE_KEY), [version]: notice }));
  return notice;
}

export function withdrawNotice(version) {
  const notices = readRecords(NOTICE_STORAGE_KEY);
  if (!Object.hasOwn(notices, version)) return false;
  delete notices[version];
  localStorage.setItem(NOTICE_STORAGE_KEY, JSON.stringify(notices));
  return true;
}

export function readableNotices() {
  const activeReceipts = readReceipts();
  return Object.values(readRecords(NOTICE_STORAGE_KEY)).filter(notice => activeReceipts[notice.version]?.buildId === notice.buildId);
}
