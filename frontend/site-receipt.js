import { findDelivery } from './handover-store.js';
import { downloadSiteReceipt, makeSiteReceipt, readSiteReceipt } from './site-receipt-store.js';

const lookup = document.querySelector('#site-receipt-lookup');
const site = document.querySelector('#receipt-site');
const lookupStatus = document.querySelector('#site-receipt-lookup-status');
const exportDetails = document.querySelector('#site-receipt-export-details');
const download = document.querySelector('#download-site-receipt');
const fileInput = document.querySelector('#site-receipt-file');
const importStatus = document.querySelector('#site-receipt-import-status');
const importDetails = document.querySelector('#site-receipt-import-details');

let selectedReceipt;

function showReceipt(container, receipt) {
  container.replaceChildren();
  container.hidden = !receipt;
  if (!receipt) return;

  const details = document.createElement('dl');
  const fields = [
    ['接手站点', receipt.site],
    ['发布版本', receipt.version],
    ['构建标识', receipt.buildId],
    ['发布时间', receipt.publishedAt],
    ['签收时间', receipt.receivedAt],
  ];
  for (const [label, value] of fields) {
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = value;
    description.style.overflowWrap = 'anywhere';
    details.append(term, description);
  }
  container.append(details);
}

function clearLookup() {
  selectedReceipt = undefined;
  download.disabled = true;
  lookupStatus.textContent = '';
  showReceipt(exportDetails);
}

site.addEventListener('input', clearLookup);

lookup.addEventListener('submit', event => {
  event.preventDefault();
  clearLookup();
  const siteName = site.value.trim();
  if (!siteName) {
    lookupStatus.textContent = '请输入接手站点。';
    return;
  }
  const delivery = findDelivery(siteName);
  if (!delivery) {
    lookupStatus.textContent = '该站点没有签收记录。';
    return;
  }
  try {
    selectedReceipt = makeSiteReceipt(delivery);
    showReceipt(exportDetails, selectedReceipt);
    download.disabled = false;
  } catch (error) {
    lookupStatus.textContent = error.message;
  }
});

download.addEventListener('click', () => {
  if (selectedReceipt) downloadSiteReceipt(selectedReceipt);
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  importStatus.textContent = '';
  showReceipt(importDetails);
  if (!file) return;
  try {
    const receipt = readSiteReceipt(await file.text());
    if (fileInput.files[0] !== file) return;
    showReceipt(importDetails, receipt);
    importStatus.textContent = '已读取站点签收回执。';
  } catch (error) {
    if (fileInput.files[0] === file) importStatus.textContent = error.message;
  }
});
