import { downloadJSON } from './json-download.js';
import { acceptClosureBatch, findClosureBatch, makeArchiveReceipt } from './shuttle-station-archive.js';

const site = new URLSearchParams(location.search).get('site')?.trim() ?? '';
const element = name => document.querySelector('#archive-' + name);
const batchCode = element('batch-id');
const reservationCode = element('reservation-id');
let selected;

element('site').textContent = site || '请从办理台选择本站。';
element('counter').href = './site-shuttle-desk.html?' + new URLSearchParams({ site });

function showReceipt(receipt) {
  selected = receipt;
  element('download').disabled = !receipt;
  element('lookup-status').textContent = receipt
    ? `${receipt.record.id} · 已入站档 · 原兑现时间 ${receipt.record.settledAt} · 归档时间 ${receipt.archivedAt}`
    : '本站该批件没有这笔归档记录。';
}

element('intake').addEventListener('submit', async event => {
  event.preventDefault();
  const file = element('import').files[0];
  const button = event.currentTarget.querySelector('button');
  if (!site || !file || button.disabled) return;
  button.disabled = true;
  element('intake-status').textContent = '正在核对结案批件。';
  try {
    const { batch, archivedAt } = await acceptClosureBatch(file, site);
    if (element('import').files[0] !== file) return;
    batchCode.value = batch.batchId;
    reservationCode.value = '';
    showReceipt();
    element('lookup-status').textContent = '';
    element('intake-status').textContent = `已归档 ${batch.records.length} 笔 · ${batch.batchId} · ${archivedAt}`;
  } catch (error) {
    if (element('import').files[0] === file) element('intake-status').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

for (const input of [batchCode, reservationCode]) {
  input.addEventListener('input', () => {
    selected = undefined;
    element('download').disabled = true;
    element('lookup-status').textContent = '';
  });
}

element('lookup').addEventListener('submit', event => {
  event.preventDefault();
  const stored = findClosureBatch(site, batchCode.value.trim().toLowerCase());
  const id = reservationCode.value.trim().toLowerCase();
  const record = stored?.batch.records.find(item => item.id === id);
  showReceipt(record ? makeArchiveReceipt(stored, record) : undefined);
});

element('download').addEventListener('click', () => {
  if (selected) downloadJSON(selected, `station-archive-${selected.record.id}.json`);
});
