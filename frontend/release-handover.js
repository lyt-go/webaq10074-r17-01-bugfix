import { applyDelegation, delegationFor, readDelegation } from './station-handover-delegation.js';
import { renderBulletin } from './bulletin.js';
import { readClosingSheet } from './dispatch-store.js';
import { downloadJSON } from './json-download.js';
import { retirementReceipt } from './station-retirement.js';
import { confirmDelivery, findDelivery, readDelivery } from './handover-store.js';
import { siteNotice, setSiteNotice, clearSiteNotice, SITE_NOTICES } from './site-notice-store.js';

const selection = document.querySelector('#delivery');
const receiver = document.querySelector('#receiver');
const preview = document.querySelector('#review-delivery');
const accept = document.querySelector('#accept-delivery');
const result = document.querySelector('#receive-result');
const current = document.querySelector('#received-notice');
const currentStatus = document.querySelector('#current-delivery-status');
const start = document.querySelector('#start-notice');
const stop = document.querySelector('#stop-notice');
const siteLink = document.querySelector('#site-notice-link');
const shuttleDeskLink = document.querySelector('#site-shuttle-desk-link');
const arrivalsLink = document.querySelector('#site-arrivals-link');
const siteStatus = document.querySelector('#site-notice-status');
const retirementFile = document.querySelector('#retire-summary');
const retirementDetails = document.querySelector('#retire-summary-details');
const retire = document.querySelector('#retire-closed-dispatch');
const retirementResult = document.querySelector('#retire-result');
const retirementDownload = document.querySelector('#download-retire-receipt');

let pending;
let reviewedDelivery;
let closing;
let retiredReceipt;

function showCurrent() {
  const record = findDelivery(receiver.value.trim());
  const transfer = record?.transfer ? ` 源自现场冒烟验收 ${record.transfer.project}。` : '';
  currentStatus.textContent = record ? `${record.site} 已领取 ${record.version}。${transfer}` : '该站点没有领取记录。';
  renderBulletin(current, record?.markup ?? '');
  reviewedDelivery = record;
  showActivation();
}

function clearRetirementDownload() {
  retiredReceipt = undefined;
  retirementDownload.disabled = true;
}

function showActivation() {
  const site = receiver.value.trim();
  const active = siteNotice(site);
  siteLink.href = `./site-notice.html?${new URLSearchParams({ site })}`;
  arrivalsLink.href = `./site-arrivals.html?${new URLSearchParams({ site })}`;
  arrivalsLink.hidden = !active?.readerRoute;
  shuttleDeskLink.hidden = !site;
  shuttleDeskLink.href = `./site-shuttle-desk.html?${new URLSearchParams({ site })}`;
  start.disabled = !reviewedDelivery;
  stop.disabled = !active;
  siteStatus.textContent = active ? `正在使用 ${active.version}，启用时间 ${active.activatedAt}。` : '本站尚无现行指引。';
  retire.disabled = !active || !closing?.stations.some(station => station.site === site);
}

selection.addEventListener('change', async () => {
  const file = selection.files[0];
  pending = undefined;
  accept.disabled = true;
  preview.replaceChildren();
  result.textContent = '';
  if (!file) return;
  try {
    const delivery = readDelivery(await file.text());
    if (selection.files[0] !== file) return;
    renderBulletin(preview, delivery.markup);
    if (!preview.textContent.trim()) throw new Error('没有可供接班的正文。');
    pending = delivery;
    result.textContent = `请核对 ${delivery.version} 的读者交件。`;
    accept.disabled = false;
  } catch (error) {
    if (selection.files[0] === file) result.textContent = error.message;
  }
});

accept.addEventListener('click', () => {
  if (!pending) return;
  try {
    const record = confirmDelivery(receiver.value, pending, preview.innerHTML);
    result.textContent = `${record.site} 已确认领取。`;
    accept.disabled = true;
    showCurrent();
  } catch (error) {
    result.textContent = error.message;
  }
});

document.querySelector('#find-delivery').addEventListener('click', showCurrent);
receiver.addEventListener('input', () => {
  reviewedDelivery = undefined;
  currentStatus.textContent = '';
  current.replaceChildren();
  retirementResult.textContent = '';
  clearRetirementDownload();
  showActivation();
});

start.addEventListener('click', () => {
  if (!reviewedDelivery) return;
  const record = findDelivery(reviewedDelivery.site);
  if (!record || record.receivedAt !== reviewedDelivery.receivedAt || record.buildId !== reviewedDelivery.buildId
      || record.markup !== reviewedDelivery.markup) {
    showCurrent();
    siteStatus.textContent = '本站领取记录有更新，请核对后再启用。';
    return;
  }
  setSiteNotice(record);
  showActivation();
});

stop.addEventListener('click', () => {
  const site = receiver.value.trim();
  if (!site) return;
  clearSiteNotice(site);
  showActivation();
});

retirementFile.addEventListener('change', async () => {
  const file = retirementFile.files[0];
  closing = undefined;
  retirementDetails.textContent = '';
  retirementResult.textContent = '';
  clearRetirementDownload();
  showActivation();
  if (!file) return;
  try {
    const summary = readClosingSheet(await file.text());
    if (retirementFile.files[0] !== file) return;
    closing = summary;
    retirementDetails.textContent = `${summary.version} 结案于 ${summary.closedAt}，包含 ${summary.stations.length} 个站点。`;
    showActivation();
  } catch (error) {
    if (retirementFile.files[0] === file) retirementResult.textContent = error.message;
  }
});

document.querySelector('#apply-retire-delegation').addEventListener('click', async () => {
  const input = document.querySelector('#retire-delegation');
  const status = document.querySelector('#retire-delegation-result');
  const file = input.files[0];
  const site = receiver.value.trim();
  if (!file) {
    status.textContent = '请选择协调席发出的核销交接单。';
    return;
  }
  try {
    const record = readDelegation(await file.text());
    if (input.files[0] !== file || receiver.value.trim() !== site) return;
    applyDelegation(record, siteNotice(site));
    status.textContent = '已登记本站核销交接，原批清单停止用于核销。';
    showActivation();
  } catch (error) {
    if (input.files[0] === file) status.textContent = error.message;
  }
});

retire.addEventListener('click', () => {
  const site = receiver.value.trim();
  const station = closing?.stations.find(entry => entry.site === site);
  if (!station) return;
  const { version, buildId, publishedAt } = closing;
  clearRetirementDownload();
  const delegation = delegationFor(siteNotice(site));
  if (delegation && delegation.to !== closing.id) {
    retirementResult.textContent = '本次核销责任已交接，请使用接手批次的结案清单。';
    return;
  }
  const retired = clearSiteNotice(site, { version, buildId, publishedAt, ...station });
  if (retired) {
    retiredReceipt = retirementReceipt(closing, station);
    retirementDownload.disabled = false;
  }
  retirementResult.textContent = retired ? `${site} 已核销本次值守。` : '结案清单与本站现行值守不符，请核对当班清单。';
  showActivation();
});

retirementDownload.addEventListener('click', () => {
  if (retiredReceipt) downloadJSON(retiredReceipt, `retirement-${retiredReceipt.dispatchId}.json`);
});

window.addEventListener('storage', event => {
  if (event.key === SITE_NOTICES) showActivation();
});
