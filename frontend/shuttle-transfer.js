import { readRecords } from './release-evidence.js';
import { siteNotice } from './site-notice-store.js';
import { findReservation, reservationKey, saveReservation } from './shuttle-store.js';

const TRANSFER_VALID_MS = 30 * 60 * 1000;
const RECORD_PREFIX = 'release-verify-desk:shuttle-transfer:';
const OFFER_PREFIX = 'release-verify-desk:shuttle-transfer-offer:';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BUILD = /^[a-f\d]{64}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;

function stationName(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 80 && value.trim() === value;
}

export function createShuttleTransfer(site, reservationId, destination) {
  const record = findReservation(site, reservationId);
  if (record?.status !== 'reserved') throw new Error('只有待兑现的本站预约可准备转办材料。');
  if (!stationName(destination) || destination === site) throw new Error('请输入另一个接件站点。');
  const issued = Date.now();
  const { version, buildId, publishedAt, activatedAt } = record.shift;
  const offer = {
    type: 'site-shuttle-transfer', formatVersion: 1, id: crypto.randomUUID(),
    reservationId: record.id, source: site, destination, reservedAt: record.reservedAt,
    originalShift: { version, buildId, publishedAt, activatedAt },
    issuedAt: new Date(issued).toISOString(),
    expiresAt: new Date(issued + TRANSFER_VALID_MS).toISOString(),
  };
  localStorage.setItem(OFFER_PREFIX + offer.id, JSON.stringify(offer));
  return offer;
}

export function readShuttleTransfer(text) {
  const value = JSON.parse(text);
  const shift = value?.originalShift;
  if (value?.type !== 'site-shuttle-transfer' || value.formatVersion !== 1 ||
      typeof value.id !== 'string' || !ID.test(value.id) ||
      typeof value.reservationId !== 'string' || !ID.test(value.reservationId) ||
      !stationName(value.source) || !stationName(value.destination) || value.source === value.destination ||
      typeof shift?.version !== 'string' || !VERSION.test(shift.version) ||
      typeof shift.buildId !== 'string' || !BUILD.test(shift.buildId)) {
    throw new Error('请选择第 1 版接驳转办材料。');
  }
  const dates = [shift.publishedAt, shift.activatedAt, value.reservedAt, value.issuedAt, value.expiresAt];
  const times = dates.map(date => typeof date === 'string' ? Date.parse(date) : NaN);
  if (!times.every(Number.isFinite) ||
      times.some((time, index) => index > 0 && time < times[index - 1]) ||
      times[4] - times[3] !== TRANSFER_VALID_MS) {
    throw new Error('转办材料的原班次或受理时限无法核对。');
  }
  const { type, formatVersion, id, reservationId, source, destination, reservedAt, issuedAt, expiresAt } = value;
  const { version, buildId, publishedAt, activatedAt } = shift;
  return { type, formatVersion, id, reservationId, source, destination, reservedAt,
    originalShift: { version, buildId, publishedAt, activatedAt }, issuedAt, expiresAt };
}

function recordKey(site, id) {
  return RECORD_PREFIX + encodeURIComponent(site) + ':' + id;
}

export function findShuttleAcceptance(site, transfer) {
  const record = readRecords(recordKey(site, transfer.id));
  return record.transferId === transfer.id && record.site === site &&
    record.reservationId === transfer.reservationId && record.source === transfer.source ? record : undefined;
}

export function acceptShuttleTransfer(site, transfer) {
  if (site !== transfer.destination) throw new Error('转办材料的接件站点不是本站。');
  const key = recordKey(site, transfer.id);
  const accept = () => {
    const previous = findShuttleAcceptance(site, transfer);
    if (previous) return previous;
    const now = Date.now();
    if (now >= Date.parse(transfer.expiresAt)) throw new Error('这份转办材料已超过受理时限。');
    if (now < Date.parse(transfer.issuedAt)) throw new Error('转办材料尚未到受理时间。');
    const active = siteNotice(site);
    if (!active) throw new Error('请先在本站启用当班指引。');
    const record = {
      type: 'site-shuttle-transfer-acceptance', formatVersion: 1,
      transferId: transfer.id, reservationId: transfer.reservationId,
      source: transfer.source, site,
      originalShift: transfer.originalShift,
      receiverShift: { version: active.version, buildId: active.buildId, activatedAt: active.activatedAt },
      acceptedAt: new Date(now).toISOString(),
    };
    localStorage.setItem(key, JSON.stringify(record));
    return record;
  };
  return navigator.locks ? navigator.locks.request(key, accept) : accept();
}

function readShift(value, dates) {
  if (typeof value?.version !== 'string' || !VERSION.test(value.version) ||
      !BUILD.test(value.buildId) || dates.some(key => typeof value[key] !== 'string' ||
        !Number.isFinite(Date.parse(value[key])))) {
    throw new Error('转办确认的值守信息不完整。');
  }
  return Object.fromEntries(['version', 'buildId', ...dates].map(key => [key, value[key]]));
}

export function readTransferAcceptance(text) {
  const value = JSON.parse(text);
  if (value?.type !== 'site-shuttle-transfer-acceptance' || value.formatVersion !== 1 ||
      !ID.test(value.transferId) || !ID.test(value.reservationId) || !stationName(value.source) ||
      !stationName(value.site) || value.site === value.source || typeof value.acceptedAt !== 'string' ||
      !Number.isFinite(Date.parse(value.acceptedAt))) throw new Error('请选择接件站点实际下载的接件确认。');
  const { type, formatVersion, transferId, reservationId, source, site, acceptedAt } = value;
  return {
    type, formatVersion, transferId, reservationId, source, site,
    originalShift: readShift(value.originalShift, ['publishedAt', 'activatedAt']),
    receiverShift: readShift(value.receiverShift, ['activatedAt']),
    acceptedAt,
  };
}

export function releaseTransfer(source, acceptance) {
  if (source !== acceptance.source) throw new Error('这份接件确认不属于本站转出的预约。');
  const offer = readRecords(OFFER_PREFIX + acceptance.transferId);
  if (offer.source !== source || offer.destination !== acceptance.site ||
      offer.reservationId !== acceptance.reservationId || Date.parse(acceptance.acceptedAt) < Date.parse(offer.issuedAt) ||
      Date.parse(acceptance.acceptedAt) >= Date.parse(offer.expiresAt) ||
      !Object.entries(acceptance.originalShift).every(([field, value]) => offer.originalShift?.[field] === value)) {
    throw new Error('接件确认与原站发出的转办材料不符。');
  }
  const key = reservationKey(acceptance.reservationId);
  const release = () => {
    const original = findReservation(source, acceptance.reservationId);
    if (original?.status === 'transferred' && original.transfer?.transferId === acceptance.transferId) {
      return original.transfer;
    }
    if (original?.status !== 'reserved') throw new Error('原站预约已办结或不可转出。');
    if (!Object.entries(acceptance.originalShift).every(([field, value]) => original.shift[field] === value)) {
      throw new Error('接件确认与原班次不符。');
    }
    const transfer = { ...acceptance, type: 'site-shuttle-transfer-grant', releasedAt: new Date().toISOString() };
    saveReservation({ ...original, status: 'transferred', transfer });
    return transfer;
  };
  return navigator.locks ? navigator.locks.request(key, release) : release();
}

export function activateTransfer(site, text) {
  const value = JSON.parse(text);
  if (value?.type !== 'site-shuttle-transfer-grant' || typeof value.releasedAt !== 'string' ||
      !Number.isFinite(Date.parse(value.releasedAt))) throw new Error('请选择原站正式下载的转出凭据。');
  const acceptance = readTransferAcceptance(JSON.stringify({ ...value, type: 'site-shuttle-transfer-acceptance' }));
  if (site !== acceptance.site) throw new Error('转出凭据的接件站点不是本站。');
  const key = reservationKey(acceptance.reservationId);
  const activate = () => {
    const stored = findShuttleAcceptance(site, {
      id: acceptance.transferId, reservationId: acceptance.reservationId, source: acceptance.source,
    });
    if (!stored || JSON.stringify(stored) !== JSON.stringify(acceptance)) {
      throw new Error('请先办理对应的本站接件。');
    }
    const present = findReservation(site, acceptance.reservationId);
    if (present?.transferId === acceptance.transferId) return present;
    const current = siteNotice(site);
    if (!current || !Object.entries(acceptance.receiverShift).every(([field, value]) => current[field] === value)) {
      throw new Error('接件时的本站值守已变更。');
    }
    if (present) {
      throw new Error('本站已有同号的其他预约。');
    }
    const { markup, ...shift } = current;
    const record = {
      id: acceptance.reservationId, site, shift, reservedAt: acceptance.acceptedAt,
      status: 'reserved', transferId: acceptance.transferId,
    };
    saveReservation(record);
    return record;
  };
  return navigator.locks ? navigator.locks.request(key, activate) : activate();
}
