import { readDiagnosticCase, readDiagnosticResult, replayDiagnosticCase } from './diagnostic-evidence.js';

const keyPrefix = 'release-verify-desk:diagnostic-recheck:';
const validId = value => typeof value === 'string'
  && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function makeRecheck(disposition, entry) {
  if (!entry || disposition?.decision !== 'recheck' || disposition.caseId !== entry.ticket.id) {
    throw new Error('请选择已安排复检的原归档诊断单。');
  }
  return {
    type: 'diagnostic-recheck-order', formatVersion: 1, archiveId: disposition.archiveId,
    scheduledAt: disposition.issuedAt, ticket: entry.ticket, expected: entry.result,
  };
}

export function readRecheck(value) {
  const order = JSON.parse(value);
  if (order?.type !== 'diagnostic-recheck-order' || order.formatVersion !== 1
      || !validId(order.archiveId) || !validDate(order.scheduledAt)) {
    throw new Error('请选择档案席出具的内部复检工单。');
  }
  const ticket = readDiagnosticCase(JSON.stringify(order.ticket));
  const expected = readDiagnosticResult(JSON.stringify(order.expected));
  if (expected.caseId !== ticket.id || expected.version !== ticket.version || expected.buildId !== ticket.buildId
      || expected.positions.length !== ticket.frames.length) {
    throw new Error('工单里的原定位与复验单不符。');
  }
  return { archiveId: order.archiveId, scheduledAt: order.scheduledAt, ticket, expected };
}

export function findRecheck(archiveId, caseId) {
  if (!validId(archiveId) || !validId(caseId)) return null;
  return JSON.parse(localStorage.getItem(keyPrefix + archiveId + ':' + caseId));
}

export async function completeRecheck(order, directories) {
  const observed = await replayDiagnosticCase(order.ticket, directories);
  if (JSON.stringify(observed) !== JSON.stringify(order.expected)) {
    throw new Error('实际复检位置与已入库位置不一致。');
  }
  const { archiveId, ticket, scheduledAt } = order;
  const record = () => {
    const existing = findRecheck(archiveId, ticket.id);
    if (existing) {
      if (JSON.stringify(order) !== JSON.stringify(existing.order)) throw new Error('与原办理工单不一致。');
      return existing;
    }
    const receipt = { type: 'diagnostic-recheck-receipt', formatVersion: 1, archiveId, caseId: ticket.id,
      version: ticket.version, buildId: ticket.buildId, scheduledAt, completedAt: new Date().toISOString() };
    const completed = { order, receipt, positions: observed.positions };
    localStorage.setItem(keyPrefix + archiveId + ':' + ticket.id, JSON.stringify(completed));
    return completed;
  };
  return navigator.locks
    ? navigator.locks.request(keyPrefix + archiveId + ':' + ticket.id, record)
    : record();
}
