import { arrive, readInvitation } from './reader-arrival-store.js';
import { downloadJSON } from './json-download.js';
import { renderBulletin } from './bulletin.js';

export function createReaderArrival() {
  const panel = document.querySelector('#reader-arrival');
  const details = document.querySelector('#reader-arrival-window');
  const instructions = document.querySelector('#reader-arrival-directions');
  const issue = document.querySelector('#reader-arrival-issue');
  const status = document.querySelector('#reader-arrival-result');
  const download = document.querySelector('#reader-arrival-download');
  let invitation;
  let displayed;
  let voucher;

  try {
    invitation = readInvitation(location.hash.slice(1));
  } catch {
    panel.hidden = false;
    status.textContent = '这份邀请缺少有效的到访资料。';
  }
  if (invitation) {
    panel.hidden = false;
    details.textContent = `${invitation.site} · 正式简报 ${invitation.version}`;
    const input = new URLSearchParams(location.hash.slice(1));
    renderBulletin(instructions, input.get('directions') ?? '');
  }

  issue.addEventListener('click', () => {
    try {
      voucher = arrive(invitation, displayed);
      status.textContent = `已确认到访 ${voucher.site}。请将凭据交本站柜台。`;
      download.disabled = false;
      issue.disabled = true;
    } catch (error) {
      status.textContent = error.message;
    }
  });
  download.addEventListener('click', () => {
    if (voucher) downloadJSON(voucher, `reader-arrival-${voucher.id}.json`);
  });

  return {
    refresh(notice) {
      displayed = notice;
      const matches = notice?.version === invitation?.version && notice?.buildId === invitation?.buildId &&
        notice?.publishedAt === invitation?.publishedAt;
      issue.disabled = !invitation || !notice || !matches || Boolean(voucher);
      if (!voucher && invitation) status.textContent = matches ? '' : '当前简报与到访邀请不符。';
    },
  };
}
