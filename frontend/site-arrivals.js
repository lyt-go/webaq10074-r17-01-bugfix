import { createInvitation, redeemArrival, stationInvitation } from './reader-arrival-store.js';
import { downloadJSON } from './json-download.js';
import { renderBulletin } from './bulletin.js';

const site = new URLSearchParams(location.search).get('site')?.trim() ?? '';
const issue = document.querySelector('#arrival-invite');
const directions = document.querySelector('#arrival-directions');
const inviteStatus = document.querySelector('#arrival-invite-result');
const address = document.querySelector('#arrival-address');
const addressWrap = document.querySelector('#arrival-address-wrap');
const print = document.querySelector('#arrival-print');
const printId = document.querySelector('#arrival-print-id');
const printResult = document.querySelector('#arrival-print-result');
const form = document.querySelector('#arrival-redemption');
const input = document.querySelector('#arrival-voucher');
const redeem = document.querySelector('#arrival-redeem');
const redemptionStatus = document.querySelector('#arrival-redemption-result');
const download = document.querySelector('#arrival-receipt');
let receipt;

document.querySelector('#arrival-station').textContent = site || '请先从站点接班页打开本站柜台。';
issue.disabled = !site;

issue.addEventListener('click', () => {
  address.value = '';
  addressWrap.hidden = true;
  try {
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
    const record = await redeemArrival(site, text);
    if (file !== input.files[0]) return;
    const { id, requestId, path, version, buildId, publishedAt, issuedAt, activatedAt, confirmedAt, redeemedAt } = record;
    receipt = { type: 'site-reader-arrival-receipt', formatVersion: 1, id, requestId, site: record.site, path, version,
      buildId, publishedAt, issuedAt, activatedAt, confirmedAt, redeemedAt };
    download.disabled = false;
    redemptionStatus.textContent = `本站到访 ${record.id} 已核销。`;
  } catch (error) {
    if (file === input.files[0]) redemptionStatus.textContent = error.message;
  } finally {
    redeem.disabled = false;
  }
});
download.addEventListener('click', () => {
  if (receipt) downloadJSON(receipt, `site-reader-arrival-${receipt.id}.json`);
});
