import { readDelivery, downloadDelivery } from './handover-store.js';
import { readRecords } from './release-evidence.js';
import { siteNotice } from './site-notice-store.js';
import { parseRetirement, RETIREMENT_REQUIRED } from './station-retirement.js';
export { downloadJSON } from './json-download.js';

export const DISPATCH_KEY = 'release-verify-desk:dispatches';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function dispatchRecords() {
  return Object.values(readRecords(DISPATCH_KEY));
}

function save(record) {
  localStorage.setItem(DISPATCH_KEY, JSON.stringify({ ...readRecords(DISPATCH_KEY), [record.id]: record }));
}

function timestamp(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function knownRecord(id) {
  const record = readRecords(DISPATCH_KEY)[id];
  if (!record) throw new Error('没有找到这份已发交接单。');
  return record;
}

function siteList(values) {
  if (!Array.isArray(values) || values.some(value => typeof value !== 'string')) {
    throw new Error('交接单没有可读取的站点。');
  }
  const sites = [...new Set(values.map(site => site.trim()).filter(Boolean))];
  if (!sites.length || sites.length > 80 || sites.some(site => site.length > 80)) {
    throw new Error('请输入 1 至 80 个有效站点，单个站点最多 80 字。');
  }
  return sites;
}

export function createDispatch(delivery, sites) {
  const record = {
    type: 'release-dispatch',
    formatVersion: 1,
    id: crypto.randomUUID(),
    sentAt: new Date().toISOString(),
    delivery: readDelivery(JSON.stringify(delivery)),
    sites: siteList(sites),
    confirmations: {},
    closedAt: null,
  };
  save(record);
  return record;
}

export function dispatchSheet({ type, formatVersion, id, sentAt, delivery, sites }) {
  return { type, formatVersion, id, sentAt, delivery, sites };
}

export function readDispatch(text) {
  const value = JSON.parse(text);
  if (value?.type !== 'release-dispatch' || value.formatVersion !== 1 ||
      typeof value.id !== 'string' || !ID.test(value.id) || !timestamp(value.sentAt)) {
    throw new Error('请选择第 1 版批次交接单。');
  }
  return dispatchSheet({
    ...value,
    delivery: readDelivery(JSON.stringify(value.delivery)),
    sites: siteList(value.sites),
  });
}

export function stationDelivery(sheet, site) {
  if (!sheet.sites.includes(site)) throw new Error('请选择交接单中的本站。');
  downloadDelivery(sheet.delivery);
}

function sameEdition(a, b) {
  return a.version === b.version && a.buildId === b.buildId && a.publishedAt === b.publishedAt;
}

export function stationConfirmation(sheet, site) {
  if (!sheet.sites.includes(site)) throw new Error('请选择交接单中的本站。');
  const active = siteNotice(site);
  if (!active || !sameEdition(active, sheet.delivery) || active.markup !== sheet.delivery.markup) {
    throw new Error('请先在站点接班页领取并启用本次指引。');
  }
  return {
    type: 'release-dispatch-activation', formatVersion: 1, dispatchId: sheet.id, site,
    version: active.version, buildId: active.buildId, publishedAt: active.publishedAt,
    receivedAt: active.receivedAt, activatedAt: active.activatedAt,
  };
}

export function importConfirmation(text) {
  const candidate = JSON.parse(text);
  if (candidate?.type !== 'release-dispatch-activation' || candidate.formatVersion !== 1 ||
      typeof candidate.dispatchId !== 'string' || !ID.test(candidate.dispatchId) ||
      typeof candidate.site !== 'string' || !timestamp(candidate.receivedAt) ||
      !timestamp(candidate.activatedAt) || Date.parse(candidate.receivedAt) > Date.parse(candidate.activatedAt)) {
    throw new Error('请选择第 1 版本站启用确认。');
  }
  const record = knownRecord(candidate.dispatchId);
  if (!record.sites.includes(candidate.site) || !sameEdition(record.delivery, candidate)) {
    throw new Error('启用确认与交接单的站点或发布不符。');
  }
  if (Object.hasOwn(record.confirmations, candidate.site)) return record;
  if (record.closedAt) throw new Error('该交接单已经结案。');
  const { site, receivedAt, activatedAt } = candidate;
  record.confirmations = { ...record.confirmations, [site]: { receivedAt, activatedAt } };
  save(record);
  return record;
}

export function hasAllConfirmations(record) {
  return record.sites.every(site => Object.hasOwn(record.confirmations, site));
}

export function closeDispatch(id) {
  const record = knownRecord(id);
  if (record.closedAt) return record;
  if (!hasAllConfirmations(record)) throw new Error('还有站点没有回传启用确认。');
  record.closedAt = new Date().toISOString();
  save(record);
  return record;
}

export function closingSheet({ id, closedAt, delivery, confirmations, sites }) {
  if (!closedAt) throw new Error('请先确认结案。');
  const { version, buildId, publishedAt } = delivery;
  return { type: 'release-dispatch-summary', formatVersion: 1, id, closedAt, version, buildId, publishedAt,
    stations: sites.map(site => ({ site, ...confirmations[site] })) };
}

export function readClosingSheet(text) {
  const value = JSON.parse(text);
  if (value?.type !== 'release-dispatch-summary' || value.formatVersion !== 1 ||
      typeof value.id !== 'string' || !ID.test(value.id) || !timestamp(value.closedAt) ||
      typeof value.version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i.test(value.version) ||
      typeof value.buildId !== 'string' || !/^[a-f\d]{64}$/.test(value.buildId) ||
      !timestamp(value.publishedAt) || !Array.isArray(value.stations)) {
    throw new Error('请选择第 1 版结案清单。');
  }
  const sites = siteList(value.stations.map(station => station?.site));
  if (sites.length !== value.stations.length || value.stations.some(station =>
    station.site !== station.site.trim() || !timestamp(station.receivedAt) ||
    !timestamp(station.activatedAt) || Date.parse(station.receivedAt) > Date.parse(station.activatedAt))) {
    throw new Error('结案清单含无法核对的站点办理记录。');
  }
  const { id, closedAt, version, buildId, publishedAt } = value;
  return { id, closedAt, version, buildId, publishedAt,
    stations: value.stations.map(({ site, receivedAt, activatedAt }) => ({ site, receivedAt, activatedAt })) };
}


export function importRetirement(text) {
  const receipt = parseRetirement(text);
  const record = knownRecord(receipt.dispatchId);
  const activation = record.confirmations[receipt.site];
  if (!record.closedAt || record.closedAt !== receipt.closedAt || !record.sites.includes(receipt.site)
      || !sameEdition(record.delivery, receipt) || !activation || activation.receivedAt !== receipt.receivedAt
      || activation.activatedAt !== receipt.activatedAt || Date.parse(receipt.retiredAt) < Date.parse(record.closedAt)) {
    throw new Error('核销回执与原结案清单、发布或本站启用确认不符。');
  }
  if (!Object.hasOwn(record.retirements ?? {}, receipt.site)) {
    record.retirements = { ...record.retirements, [receipt.site]: receipt };
    save(record);
  }
  return record;
}

export function createSuccessor(dispatchId, site, delivery) {
  const record = knownRecord(dispatchId);
  if (!Object.hasOwn(record.retirements ?? {}, site)) throw new Error(RETIREMENT_REQUIRED);
  if (sameEdition(record.delivery, delivery) || Date.parse(delivery.publishedAt) <= Date.parse(record.delivery.publishedAt)) {
    throw new Error('请选择晚于原班、已经正式发出的读者简报。');
  }
  return createDispatch(delivery, [site]);
}
