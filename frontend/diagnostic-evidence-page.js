import {
  closeDiagnosticCase, findDiagnosticRecord, prepareDiagnosticCase, readDiagnosticCase,
  readDiagnosticResult, readFrameCapture, replayDiagnosticCase,
} from './diagnostic-evidence.js';
import { downloadJSON } from './json-download.js';
import { formatPosition, readReleaseDirectory } from './release-package.js';

const element = id => document.querySelector(`#diagnostic-${id}`);
const directories = { publication: undefined, diagnostics: undefined };
const positions = element('positions');
const idInput = element('id');
const exportClosed = element('export-closed');
let shownRecord;
const operations = [
  { form: 'send', input: 'capture', button: 'issue', parse: readFrameCapture, use: issue },
  { form: 'replay', input: 'case', button: 'locate', parse: readDiagnosticCase, use: replay },
  { form: 'close', input: 'result', button: 'confirm', parse: readDiagnosticResult, use: close },
];
const occupied = new Set();

function refresh() {
  for (const operation of operations) {
    element(operation.button).disabled = occupied.has(operation.form) || !directories.publication || !directories.diagnostics;
  }
}

function connectDirectory(name, kind, property) {
  const input = element(name);
  const status = element(`${name}-status`);
  let selection = 0;
  input.addEventListener('change', async () => {
    const selected = ++selection;
    directories[property] = undefined;
    status.textContent = '';
    for (const operation of operations) element(`${operation.form}-status`).textContent = '';
    positions.replaceChildren();
    refresh();
    if (!input.files.length) return;
    try {
      const directory = await readReleaseDirectory(input.files, kind);
      if (selected !== selection) return;
      directories[property] = directory;
      status.textContent = `${directory.manifest.version} 已核对 ${directory.files.size} 个文件。`;
    } catch (error) {
      if (selected === selection) status.textContent = error.message;
    }
    refresh();
  });
}

function issue(capture, selected, status) {
  const ticket = prepareDiagnosticCase(capture, selected);
  downloadJSON(ticket, `diagnostic-case-${ticket.id}.json`);
  idInput.value = ticket.id;
  showRecord(findDiagnosticRecord(ticket.id));
  status.textContent = `已发出私有复验单 ${ticket.id}，共 ${ticket.frames.length} 帧。`;
}

async function replay(ticket, selected, status, current) {
  const result = await replayDiagnosticCase(ticket, selected);
  if (!current()) return;
  positions.replaceChildren(...result.positions.map(position => {
    const item = document.createElement('li');
    item.textContent = formatPosition(position);
    return item;
  }));
  downloadJSON(result, `diagnostic-result-${ticket.id}.json`);
  status.textContent = `已复验 ${result.positions.length} 个源码位置。`;
}

async function close(result, selected, status, current) {
  const record = findDiagnosticRecord(result.caseId);
  if (!record) throw new Error('本席没有发出这张复验单。');
  const expected = await replayDiagnosticCase(record.ticket, selected);
  if (!current()) return;
  const completed = closeDiagnosticCase(expected, result);
  idInput.value = result.caseId;
  status.textContent = `已核对接手席结果，复验于 ${completed.closedAt} 结案。`;
  showRecord(completed);
}

function showRecord(record) {
  shownRecord = record?.closedAt ? record : undefined;
  exportClosed.disabled = !shownRecord;
  const status = element('record');
  if (record?.closedAt) {
    status.textContent = `${record.ticket.id} 已结案 · ${record.result.positions.map(formatPosition).join('、')}`;
  } else {
    status.textContent = record ? `${record.ticket.id} 等待接手席复验。` : '本席没有发出这张复验单。';
  }
}

exportClosed.addEventListener('click', () => {
  if (!shownRecord) return;
  const { ticket, result, closedAt } = shownRecord;
  downloadJSON({ type: 'closed-diagnostic-case', formatVersion: 1, ticket, result, closedAt },
    `closed-diagnostic-${ticket.id}.json`);
});
idInput.addEventListener('input', () => {
  shownRecord = undefined;
  exportClosed.disabled = true;
  element('record').textContent = '';
});

connectDirectory('public', 'public', 'publication');
connectDirectory('support', 'support', 'diagnostics');

for (const { form, input, button, parse, use } of operations) {
  element(input).addEventListener('change', () => {
    element(`${form}-status`).textContent = '';
    if (form === 'replay') positions.replaceChildren();
  });
  element(form).addEventListener('submit', async event => {
    event.preventDefault();
    const file = element(input).files[0];
    if (!file || element(button).disabled) return;
    const selected = { ...directories };
    const current = () => file === element(input).files[0] && selected.publication === directories.publication
      && selected.diagnostics === directories.diagnostics;
    const status = element(`${form}-status`);
    status.textContent = '';
    occupied.add(form);
    refresh();
    try {
      if (file.size > 64 * 1024) throw new Error('诊断文件超过 64 KiB。');
      const artifact = parse(await file.text());
      if (current()) await use(artifact, selected, status, current);
    } catch (error) {
      if (current()) status.textContent = error.message;
    } finally {
      occupied.delete(form);
      refresh();
    }
  });
}

element('lookup').addEventListener('submit', event => {
  event.preventDefault();
  showRecord(findDiagnosticRecord(idInput.value.trim().toLowerCase()));
});
