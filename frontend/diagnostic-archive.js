import { readDiagnosticCase, readDiagnosticResult, replayDiagnosticCase } from './diagnostic-evidence.js';

const limit = 30;
const archiveType = 'diagnostic-round-archive';
const prefix = 'release-verify-desk:diagnostic-archive:';
const validId = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

function readClosed(item) {
  if (item?.type !== 'closed-diagnostic-case' || item.formatVersion !== 1 || !validDate(item.closedAt)) {
    throw new Error('请选择已结案的内部诊断材料。');
  }
  const ticket = readDiagnosticCase(JSON.stringify(item.ticket));
  const result = readDiagnosticResult(JSON.stringify(item.result));
  if (ticket.id !== result.caseId || ticket.version !== result.version || ticket.buildId !== result.buildId
      || ticket.frames.length !== result.positions.length) {
    throw new Error('诊断单与结案结果不对应。');
  }
  return { type: item.type, formatVersion: 1,
    ticket: { type: item.ticket.type, formatVersion: 1, ...ticket }, result, closedAt: item.closedAt };
}

function readRoundCases(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > limit) {
    throw new Error(`每个轮次需包含 1 至 ${limit} 份结案材料。`);
  }
  const cases = entries.map(readClosed);
  const first = cases[0].ticket;
  if (new Set(cases.map(({ ticket }) => ticket.id)).size !== cases.length
      || cases.some(({ ticket }) => ticket.buildId !== first.buildId || ticket.version !== first.version)) {
    throw new Error('同一轮次只收同一构建的不同诊断单。');
  }
  return cases;
}

function roundName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) {
    throw new Error('请填写 1 至 80 字的轮次名称。');
  }
  return value.trim();
}

export async function prepareArchive(name, files, directories) {
  const label = roundName(name);
  if (!files.length || files.length > limit) throw new Error(`每轮最多处理 ${limit} 份结案材料。`);
  const entries = [];
  for (const file of files) {
    if (file.size > 64 * 1024) throw new Error('单份结案材料超过 64 KiB。');
    entries.push(JSON.parse(await file.text()));
  }
  const cases = readRoundCases(entries);
  for (const { ticket, result } of cases) {
    const observed = await replayDiagnosticCase(ticket, directories);
    if (JSON.stringify(observed) !== JSON.stringify(result)) {
      throw new Error(`诊断单 ${ticket.id} 的位置与结案结果不一致。`);
    }
  }
  return { type: archiveType, formatVersion: 1, id: crypto.randomUUID(),
    name: label, cases, checkedAt: new Date().toISOString() };
}

export function readArchive(text) {
  const value = JSON.parse(text);
  if (value?.type !== archiveType || value.formatVersion !== 1 || !validId(value.id) || !validDate(value.checkedAt)) {
    throw new Error('请选择已核对的诊断轮次归档。');
  }
  return { type: archiveType, formatVersion: 1, id: value.id, name: roundName(value.name),
    cases: readRoundCases(value.cases), checkedAt: value.checkedAt };
}

export function findArchive(id) {
  return validId(id) ? JSON.parse(localStorage.getItem(prefix + id)) : null;
}

export function registerArchive(archive) {
  const existing = findArchive(archive.id);
  const version = archive.cases[0].ticket.version;
  const buildId = archive.cases[0].ticket.buildId;
  const caseIds = archive.cases.map(({ ticket }) => ticket.id);
  const receipt = existing?.receipt ?? {
    type: 'diagnostic-archive-receipt', formatVersion: 1, archiveId: archive.id, version, buildId,
    caseIds, receivedAt: new Date().toISOString(),
  };
  if (existing) {
    if (JSON.stringify(existing.archive) !== JSON.stringify(archive)) throw new Error('该轮次已有不同的归档材料。');
    return receipt;
  }
  localStorage.setItem(prefix + archive.id, JSON.stringify({ archive, receipt }));
  return receipt;
}
