import { findArchive } from './diagnostic-archive.js';
import { findDisposition } from './diagnostic-archive-disposition.js';

const PREFIX = 'release-verify-desk:archive-return:';
const HANDOFF = 'release-verify-desk:archive-close:';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const BUILD_ID = /^[a-f0-9]{64}$/;
const time = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const read = key => JSON.parse(localStorage.getItem(key));

export function readArchiveReturn(text) {
  const value = JSON.parse(text);
  if (!value || value.type !== 'diagnostic-recheck-receipt' || value.formatVersion !== 1 ||
      !UUID.test(value.archiveId ?? '') || !UUID.test(value.caseId ?? '') ||
      !BUILD_ID.test(value.buildId ?? '') || typeof value.version !== 'string' ||
      !time(value.scheduledAt) || !time(value.completedAt) ||
      Date.parse(value.completedAt) < Date.parse(value.scheduledAt)) {
    throw new Error('请选择维护复检席实际办结后下载的回执。');
  }
  const { type, formatVersion, archiveId, caseId, version, buildId, scheduledAt, completedAt } = value;
  return { type, formatVersion, archiveId, caseId, version, buildId, scheduledAt, completedAt };
}

function insideRound(archiveId, action) {
  const key = HANDOFF + archiveId;
  return navigator.locks ? navigator.locks.request(key, action) : action();
}

export function acceptArchiveReturn(archiveId, receipt) {
  return insideRound(archiveId, () => {
    const disposition = findDisposition(archiveId, receipt.caseId);
    if (receipt.archiveId !== archiveId || disposition?.decision !== 'recheck' ||
        disposition.version !== receipt.version || disposition.buildId !== receipt.buildId ||
        disposition.issuedAt !== receipt.scheduledAt) {
      throw new Error('回执不对应选中归档轮次的已签复检工单。');
    }
    const key = PREFIX + archiveId + ':' + receipt.caseId;
    const previous = read(key);
    if (previous) {
      if (JSON.stringify(previous.receipt) !== JSON.stringify(receipt)) {
        throw new Error('该诊断单已有另一份复检办结事实。');
      }
      return previous;
    }
    const accepted = { receipt, acceptedAt: new Date().toISOString() };
    localStorage.setItem(key, JSON.stringify(accepted));
    return accepted;
  });
}

export function archiveCloseStatus(archiveId) {
  const record = findArchive(archiveId);
  if (!record) throw new Error('没有找到此已入库轮次。');
  const cases = record.archive.cases.map(({ ticket }) => {
    const caseId = ticket.id;
    const disposition = findDisposition(archiveId, caseId);
    const returned = disposition?.decision === 'recheck' ? read(PREFIX + archiveId + ':' + caseId) : null;
    return { caseId, decision: disposition?.decision ?? '', completedAt: returned?.receipt.completedAt };
  });
  return { archive: record.archive, cases, close: read(HANDOFF + archiveId) };
}

export function closeArchiveRound(archiveId) {
  return insideRound(archiveId, () => {
    const { archive, cases, close } = archiveCloseStatus(archiveId);
    if (close) return close;
    if (cases.some(item => !item.decision || (item.decision === 'recheck' && !item.completedAt))) {
      throw new Error('本轮仍有未处理诊断或待回交的复检，不可结轮。');
    }
    const { version, buildId } = archive.cases[0].ticket;
    const report = { type: 'diagnostic-archive-close-receipt', formatVersion: 1, archiveId,
      version, buildId, closedAt: new Date().toISOString(), cases };
    localStorage.setItem(HANDOFF + archiveId, JSON.stringify(report));
    return report;
  });
}
