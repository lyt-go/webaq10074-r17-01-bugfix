import { findArchive } from './diagnostic-archive.js';

const prefix = 'release-verify-desk:diagnostic-disposition:';

export function findDisposition(archiveId, caseId) {
  return JSON.parse(localStorage.getItem(prefix + archiveId + ':' + caseId));
}

export function archiveCase(archiveId, caseId) {
  const record = findArchive(archiveId);
  return record?.archive.cases.find(entry => entry.ticket.id === caseId);
}

export function issueDisposition(archiveId, caseId, decision) {
  const entry = archiveCase(archiveId, caseId);
  if (!entry) throw new Error('本席没有这张已入库诊断单。');
  if (!['verified', 'recheck'].includes(decision)) throw new Error('请选择办理结果。');
  const existing = findDisposition(archiveId, caseId);
  if (existing) {
    if (existing.decision !== decision) throw new Error('该诊断单已经签发处理结果。');
    return existing;
  }
  const receipt = {
    type: 'diagnostic-archive-disposition',
    formatVersion: 1,
    archiveId,
    caseId,
    version: entry.ticket.version,
    buildId: entry.ticket.buildId,
    decision,
    issuedAt: new Date().toISOString(),
  };
  localStorage.setItem(prefix + archiveId + ':' + caseId, JSON.stringify(receipt));
  return receipt;
}
