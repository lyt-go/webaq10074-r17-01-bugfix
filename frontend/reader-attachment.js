import { readRecords } from './release-evidence.js';

export const ATTACHMENT_STORAGE = 'release-verify-desk:reader-attachments';
export const ATTACHMENTS = {
  directions: { title: '北岭现场步行说明', file: 'directions.txt' },
  accessible: { title: '北岭无障碍候车说明', file: 'accessible.txt' },
};

function attachmentKey(notice) {
  const { version, buildId, publishedAt } = notice;
  return JSON.stringify([version, buildId, publishedAt]);
}

export function attachmentFor(notice) {
  return notice ? readRecords(ATTACHMENT_STORAGE)[attachmentKey(notice)] : undefined;
}

export function saveAttachment(notice, primary, fallback) {
  if (!Object.hasOwn(ATTACHMENTS, primary) || !Object.hasOwn(ATTACHMENTS, fallback) || primary === fallback) {
    throw new Error('请选择两种不同的本站说明。');
  }
  const attachment = { primary, fallback };
  const records = readRecords(ATTACHMENT_STORAGE);
  localStorage.setItem(ATTACHMENT_STORAGE, JSON.stringify({ ...records, [attachmentKey(notice)]: attachment }));
}

export async function openAttachment(key, signal) {
  if (!Object.hasOwn(ATTACHMENTS, key)) throw new Error('本次说明尚不可用。');
  const { title, file } = ATTACHMENTS[key];
  const scopedReader = /^\/[\w-]+\/release-notice\.html$/.test(location.pathname);
  const base = scopedReader ? new URL('./', location.href) : import.meta.env.BASE_URL;
  const response = await fetch(`${base}reader-attachments/${file}`, { signal });
  if (!response.ok) throw new Error('本次说明暂时不可用。');
  const text = await response.text();
  if (!text.trim()) throw new Error('本次说明暂时不可用。');
  return { title, text };
}
