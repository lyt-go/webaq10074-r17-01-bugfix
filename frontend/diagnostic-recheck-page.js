import { downloadJSON } from './json-download.js';
import { completeRecheck, findRecheck, readRecheck } from './diagnostic-recheck.js';
import { formatPosition, readReleaseDirectory } from './release-package.js';

const element = id => document.querySelector(`#recheck-${id}`);
let selected;

function showResult(result) {
  selected = result;
  element('lookup-status').textContent = result
    ? `${result.receipt.caseId} 已完成复检 · ${result.receipt.completedAt}`
    : '没有找到已完成的复检。';
  element('download').disabled = !selected;
  element('positions').replaceChildren(...(result?.positions ?? []).map(position => {
    const item = document.createElement('li');
    item.textContent = formatPosition(position);
    return item;
  }));
}

const form = element('work');
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (element('run').disabled) return;
  const file = element('order').files[0];
  const publicFiles = Array.from(element('public').files);
  const privateFiles = Array.from(element('support').files);
  const controls = Array.from(form.elements);
  controls.forEach(control => { control.disabled = true; });
  const status = element('work-status');
  status.textContent = '正在复检。';
  showResult(null);
  try {
    if (!file || file.size > 64 * 1024) throw new Error('请选择不超过 64 KiB 的内部复检工单。');
    const order = readRecheck(await file.text());
    const [publication, diagnostics] = await Promise.all([
      readReleaseDirectory(publicFiles, 'public'),
      readReleaseDirectory(privateFiles, 'support'),
    ]);
    const completed = await completeRecheck(order, { publication, diagnostics });
    element('archive').value = completed.receipt.archiveId;
    element('case').value = completed.receipt.caseId;
    status.textContent = '已实际复检并登记。';
    showResult(completed);
  } catch (error) {
    status.textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
});

for (const name of ['archive', 'case']) {
  element(name).addEventListener('input', () => showResult(null));
}
element('lookup').addEventListener('submit', event => {
  event.preventDefault();
  showResult(findRecheck(element('archive').value.trim().toLowerCase(), element('case').value.trim().toLowerCase()));
});
element('download').addEventListener('click', () => {
  if (selected) downloadJSON(selected.receipt, `diagnostic-recheck-receipt-${selected.receipt.caseId}.json`);
});
