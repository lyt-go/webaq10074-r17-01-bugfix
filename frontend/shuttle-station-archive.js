import { readRecords } from './release-evidence.js';
import { findReservation, sameShift } from './shuttle-store.js';

const exportType = 'station-shuttle-closure-batch';
const receiptType = 'station-shuttle-archive-receipt';
const prefix = 'release-verify-desk:shuttle-archive:';
const maxRows = 200;
const maxFileBytes = 128 * 1024;
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const versionPattern = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;
const buildPattern = /^[a-f0-9]{64}$/;
const shiftFields = ['site', 'version', 'buildId', 'publishedAt', 'receivedAt', 'activatedAt'];
const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const validId = value => typeof value === 'string' && idPattern.test(value);

function readShift(shift, site) {
  if (!site || shift?.site !== site || !versionPattern.test(shift.version ?? '')
      || !buildPattern.test(shift.buildId ?? '')
      || !['publishedAt', 'receivedAt', 'activatedAt'].every(key => validDate(shift[key]))) {
    throw new Error('值守站点或正式发布不完整。');
  }
  return Object.fromEntries(shiftFields.map(key => [key, shift[key]]));
}

function readClosure(record) {
  if (!validId(record?.id) || !validDate(record.checkedInAt) || !validDate(record.settledAt)
      || Date.parse(record.settledAt) < Date.parse(record.checkedInAt)) {
    throw new Error('结案工单缺少有效预约号、报到或兑现时间。');
  }
  return { id: record.id, checkedInAt: record.checkedInAt, settledAt: record.settledAt };
}

function readBatch(text) {
  const value = JSON.parse(text);
  if (value?.type !== exportType || value.formatVersion !== 1 || !validId(value.batchId)
      || !validDate(value.createdAt) || !Array.isArray(value.records)
      || value.records.length < 1 || value.records.length > maxRows) {
    throw new Error('请选择本站柜台下载的结案批件。');
  }
  const site = value.shift?.site;
  const shift = readShift(value.shift, site);
  const records = value.records.map(readClosure);
  if (new Set(records.map(record => record.id)).size !== records.length) {
    throw new Error('一个批件不能重复列同一预约号。');
  }
  return { type: exportType, formatVersion: 1, batchId: value.batchId,
    shift, createdAt: value.createdAt, records };
}

export function makeClosureBatch(site, idList) {
  const ids = [...new Set(idList.map(value => value.trim().toLowerCase()).filter(Boolean))];
  if (!ids.length || ids.length > maxRows || !ids.every(validId)) {
    throw new Error('请填写 1 至 200 个本站预约号。');
  }
  const reservations = ids.map(id => findReservation(site, id));
  if (reservations.some(record => record?.status !== 'fulfilled' || !record.checkedInAt)) {
    throw new Error('请先完成所列预约的现场报到及兑现。');
  }
  const shift = readShift(reservations[0].shift, site);
  if (reservations.some(record => !sameShift(shift, record.shift))) {
    throw new Error('本次结案批件应对应同一值守班次。');
  }
  return {
    type: exportType, formatVersion: 1, batchId: crypto.randomUUID(),
    shift, createdAt: new Date().toISOString(), records: reservations.map(readClosure),
  };
}

function readReceipt(text) {
  const value = JSON.parse(text);
  if (value?.type !== receiptType || value.formatVersion !== 1 || !validId(value.batchId)
      || !validDate(value.archivedAt)) {
    throw new Error('请选择档案席出具的站档回执。');
  }
  return {
    type: receiptType, formatVersion: 1, batchId: value.batchId,
    shift: readShift(value.shift, value.shift?.site),
    record: readClosure(value.record), archivedAt: value.archivedAt,
  };
}

async function readArtifact(file) {
  if (!file || file.size > maxFileBytes) throw new Error('请选择不超过 128 KiB 的结案材料。');
  return file.text();
}

export async function acceptClosureBatch(file, site) {
  const batch = readBatch(await readArtifact(file));
  if (batch.shift.site !== site) throw new Error('批件属于其他站点，请选用本站档案。');
  const key = prefix + 'batch:' + batch.batchId;
  const existing = readRecords(key);
  if (existing.batch && JSON.stringify(existing.batch) !== JSON.stringify(batch)) {
    throw new Error('此批件编号已对应其他材料。');
  }
  if (existing.batch) return existing;
  const stored = { batch, archivedAt: new Date().toISOString() };
  localStorage.setItem(key, JSON.stringify(stored));
  return stored;
}

export function makeArchiveReceipt(stored, record) {
  return { type: receiptType, formatVersion: 1, batchId: stored.batch.batchId,
    shift: stored.batch.shift, record, archivedAt: stored.archivedAt };
}

export function findClosureBatch(site, batchId) {
  if (!validId(batchId)) return undefined;
  const stored = readRecords(prefix + 'batch:' + batchId);
  return stored.batch?.shift.site === site ? stored : undefined;
}

export function findArchiveReceipt(site, reservationId) {
  if (!validId(reservationId)) return undefined;
  return readRecords(prefix + 'seen:' + encodeURIComponent(site) + ':' + reservationId).receipt;
}

export async function attachArchiveReceipt(file, site) {
  const receipt = readReceipt(await readArtifact(file));
  const reservation = findReservation(site, receipt.record.id);
  if (reservation?.status !== 'fulfilled' || !reservation.checkedInAt || !sameShift(reservation.shift, receipt.shift)
      || JSON.stringify(readClosure(reservation)) !== JSON.stringify(receipt.record)) {
    throw new Error('站档回执与本站原预约的办理事实不符。');
  }
  const key = prefix + 'seen:' + encodeURIComponent(site) + ':' + receipt.record.id;
  const prior = readRecords(key).receipt;
  if (prior) return prior;
  localStorage.setItem(key, JSON.stringify({ receipt }));
  return receipt;
}
