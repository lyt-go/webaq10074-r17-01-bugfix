import { readRecords } from './release-evidence.js';

const REQUEST = 'public-route-request';
const REQUEST_PREFIX = 'release-verify-desk:route-request:';
const RECEIVED_PREFIX = 'release-verify-desk:route-request-intake:';
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const BUILD = /^[a-f0-9]{64}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;

export function publicAlias(path) {
  return typeof path === 'string' && path !== '/release-notice.html' &&
    /^\/(?:[\w-]+\/)*[\w-][\w.-]*\/?$/.test(path);
}

export function scopedReaderPath(path) {
  if (!publicAlias(path)) return undefined;
  const [, scope, ...segments] = path.split('/');
  return segments.some(Boolean) ? `/${scope}/release-notice.html` : undefined;
}

export function matchesReaderDestination(alias, destination) {
  return destination === '/release-notice.html' || destination === scopedReaderPath(alias);
}

export function sameRoute(first, second) {
  return Boolean(first && second && ['path', 'version', 'buildId', 'publishedAt']
    .every(field => first[field] === second[field]));
}

function isoTime(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function checkedRequest(value) {
  if (value?.type !== REQUEST || value.formatVersion !== 1 || !ID.test(value.id ?? '')
      || typeof value.site !== 'string' || value.site !== value.site.trim() || !value.site || value.site.length > 80
      || !publicAlias(value.path) || !VERSION.test(value.version ?? '') || !BUILD.test(value.buildId ?? '')
      || !isoTime(value.publishedAt) || !isoTime(value.acceptedAt)
      || (value.maxEntryBytes !== undefined && (!Number.isSafeInteger(value.maxEntryBytes)
        || value.maxEntryBytes < 1))) {
    throw new Error('请选择已受理的站点路径预检申请。');
  }
  const { id, site, path, version, buildId, publishedAt, acceptedAt, maxEntryBytes } = value;
  return { type: REQUEST, formatVersion: 1, id, site, path, version, buildId, publishedAt, acceptedAt,
    ...(maxEntryBytes === undefined ? {} : { maxEntryBytes }) };
}

export function acceptRouteRequest(route, site, maxEntryBytes) {
  const item = checkedRequest({ ...route, maxEntryBytes, type: REQUEST, formatVersion: 1, site: site.trim(),
    id: crypto.randomUUID(), acceptedAt: new Date().toISOString() });
  localStorage.setItem(REQUEST_PREFIX + item.id, JSON.stringify(item));
  return item;
}

export function readRouteRequest(text) {
  return checkedRequest(JSON.parse(text));
}

export function localRouteRequest(id) {
  const request = readRecords(REQUEST_PREFIX + id);
  return request.id === id ? request : undefined;
}

export function acceptedRouteRequests() {
  return Object.keys(localStorage)
    .filter(key => key.startsWith(REQUEST_PREFIX))
    .map(key => localRouteRequest(key.slice(REQUEST_PREFIX.length)))
    .filter(Boolean)
    .sort((first, second) => second.acceptedAt.localeCompare(first.acceptedAt));
}

export function matchesRequestedRoute(sheet, request) {
  return sameRoute(sheet, request) && sheet.requestId === request.id && sheet.site === request.site
    && sheet.maxEntryBytes === request.maxEntryBytes
    && (request.maxEntryBytes === undefined || (Number.isSafeInteger(sheet.entryTransfer?.bytes)
      && sheet.entryTransfer.bytes > 0 && sheet.entryTransfer.bytes <= request.maxEntryBytes));
}

export async function fulfillRouteRequest(sheet, request, site, receive) {
  if (site.trim() !== request.site || !matchesRequestedRoute(sheet, request)) {
    throw new Error('路由单与已受理的本站申请不符。');
  }
  const key = RECEIVED_PREFIX + request.id;
  const accept = () => {
    const prior = readRecords(key);
    if (prior.requestId === request.id && prior.site === request.site && sameRoute(prior, request)) return prior;
    const received = receive();
    const intake = { ...request, requestId: request.id, receivedAt: received.receivedAt };
    localStorage.setItem(key, JSON.stringify(intake));
    return intake;
  };
  return navigator.locks ? navigator.locks.request(key, accept) : accept();
}
