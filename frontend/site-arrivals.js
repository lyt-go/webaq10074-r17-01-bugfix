import {
  createInvitation, readConfirmation, redeemArrival, stationInvitation, stationInvitations,
} from './reader-arrival-store.js';
import { approvedEntriesFor, entryRetiredAt, entryUrl, syncServerRetirements } from './reader-entry-store.js';
import { downloadJSON } from './json-download.js';
import { renderBulletin } from './bulletin.js';

const site = new URLSearchParams(location.search).get('site')?.trim() ?? '';
const issue = document.querySelector('#arrival-invite');
const directions = document.querySelector('#arrival-directions');
const inviteStatus = document.querySelector('#arrival-invite-result');
const address = document.querySelector('#arrival-address');
const addressWrap = document.querySelector('#arrival-address-wrap');
const resume = document.querySelector('#arrival-resume');
const resumeAddress = document.querySelector('#arrival-resume-address');
const resumeAddressWrap = document.querySelector('#arrival-resume-address-wrap');
const resumeStatus = document.querySelector('#arrival-resume-result');
const print = document.querySelector('#arrival-print');
const printId = document.querySelector('#arrival-print-id');
const printResult = document.querySelector('#arrival-print-result');
const form = document.querySelector('#arrival-redemption');
const input = document.querySelector('#arrival-voucher');
const redeem = document.querySelector('#arrival-redeem');
const redemptionStatus = document.querySelector('#arrival-redemption-result');
const download = document.querySelector('#arrival-receipt');
const ledgerRefresh = document.querySelector('#arrival-ledger-refresh');
const ledgerResult = document.querySelector('#arrival-ledger-result');
const ledger = document.querySelector('#arrival-ledger');
let receipt;

document.querySelector('#arrival-station').textContent = site || '请先从站点接班页打开本站柜台。';
issue.disabled = !site;
resume.disabled = !site;

issue.addEventListener('click', async () => {
  address.value = '';
  addressWrap.hidden = true;
  try {
    await syncServerRetirements({ force: true });
    const publicDirections = document.createElement('article');
    renderBulletin(publicDirections, directions.value);
    const { record, url } = createInvitation(site, publicDirections.innerHTML);
    address.value = url.href;
    addressWrap.hidden = false;
    printId.value = record.id;
    inviteStatus.textContent = `已登记 ${record.site} 到访 ${record.id}。`;
  } catch (error) {
    inviteStatus.textContent = error.message;
  }
});

/**
 * Re-open an existing invitation from a still-approved entry after its original
 * entry was deactivated. This never issues another arrival number: the reader
 * keeps the same invitation and either re-downloads the confirmation that was
 * actually established before the deactivation, or completes the first real
 * confirmation on the new entry.
 */
resume.addEventListener('click', async () => {
  resumeAddress.value = '';
  resumeAddressWrap.hidden = true;
  resumeStatus.textContent = '';
  const id = printId.value.trim().toLowerCase();
  const record = stationInvitation(site, id);
  if (!record) {
    resumeStatus.textContent = '请输入本站发出的原邀请编号。';
    return;
  }
  try {
    await syncServerRetirements({ force: true });
    const entries = approvedEntriesFor(record);
    if (!entries.length) {
      resumeStatus.textContent = '本站还没有新核准的读者入口，请先完成入口预检与启用。';
      return;
    }
    resumeAddress.value = entries.map(path => entryUrl(record, path).href).join('\n');
    resumeAddressWrap.hidden = false;
    resumeStatus.textContent = `原邀请 ${record.id} 可在 ${entries.join('、')} 取回；不会另开新的到访号。`;
  } catch (error) {
    resumeStatus.textContent = error.message;
  }
});

async function showLedger() {
  if (!site) return;
  ledgerResult.textContent = '';
  await syncServerRetirements({ force: true });
  const records = stationInvitations(site).map(record => {
    const confirmation = readConfirmation(record);
    const retiredAt = confirmation ? entryRetiredAt(confirmation.entry) : undefined;
    const status = record.redeemedAt
      ? `已核销 · 确认 ${record.confirmedAt} · 核销 ${record.redeemedAt}`
      : confirmation
        ? `已确认待核销 · ${confirmation.confirmedAt}`
        : '尚未确认';
    return { record, confirmation, retiredAt, status };
  });
  ledger.replaceChildren(...records.map(({ record, confirmation, retiredAt, status }) => {
    const item = document.createElement('li');
    const origin = confirmation && retiredAt
      ? confirmation.confirmedAt < retiredAt
        ? `原入口 ${confirmation.entry} 已于 ${retiredAt} 停用；本次确认在停用前成立。`
        : `原入口 ${confirmation.entry} 已于 ${retiredAt} 停用；本次确认在停用后才提出，不能核销。`
      : '';
    item.textContent = `${record.id} · ${status}${origin ? ' · ' + origin : ''}`;
    item.dataset.id = record.id;
    return item;
  }));
  ledgerResult.textContent = records.length ? `本站共 ${records.length} 份邀请。` : '本站还没有发出到访邀请。';
}

ledgerRefresh.addEventListener('click', showLedger);

print.addEventListener('submit', event => {
  event.preventDefault();
  const id = printId.value.trim().toLowerCase();
  const record = stationInvitation(site, id);
  if (!record) {
    printResult.textContent = '本站没有这份邀请。';
    return;
  }
  const heading = document.createElement('h1');
  heading.textContent = `${record.site} · 到访存根 ${record.id}`;
  const instructions = document.createElement('article');
  renderBulletin(instructions, record.directions ?? '');
  const blob = new Blob(['<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>本站到访存根</title>',
    heading.outerHTML, instructions.outerHTML, '</html>'], {type: 'text/html;charset=utf-8'});
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `station-arrival-counterfoil-${record.id}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  printResult.textContent = `已下载本站邀请 ${record.id} 的打印件。`;
});

input.addEventListener('change', () => {
  receipt = undefined;
  download.disabled = true;
  redemptionStatus.textContent = '';
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  const file = input.files[0];
  if (!site || !file || redeem.disabled) return;
  redeem.disabled = true;
  try {
    const text = await file.text();
    if (file !== input.files[0]) return;
    await syncServerRetirements({ force: true });
    const record = await redeemArrival(site, text);
    if (file !== input.files[0]) return;
    const { id, requestId, path, version, buildId, publishedAt, issuedAt, activatedAt, confirmedAt, redeemedAt, entry } = record;
    const retiredAt = entryRetiredAt(entry ?? path);
    // Keep the two facts the next shift needs: when the confirmation really
    // happened, and whether the entry it was taken on has since been retired.
    // A confirmation made after its entry was deactivated is never redeemed.
    receipt = { type: 'site-reader-arrival-receipt', formatVersion: 2, id, requestId, site: record.site, path,
      entry: entry ?? path, version, buildId, publishedAt, issuedAt, activatedAt, confirmedAt, redeemedAt,
      entryDeactivatedAt: retiredAt ?? null, admission: 'approved' };
    download.disabled = false;
    redemptionStatus.textContent = `本站到访 ${record.id} 已核销，原确认时间 ${record.confirmedAt}` +
      (retiredAt ? `；原入口已于 ${retiredAt} 停用，确认早于停用。` : '。');
  } catch (error) {
    if (file === input.files[0]) redemptionStatus.textContent = error.message;
  } finally {
    redeem.disabled = false;
  }
});
download.addEventListener('click', () => {
  if (receipt) downloadJSON(receipt, `site-reader-arrival-${receipt.id}.json`);
});
