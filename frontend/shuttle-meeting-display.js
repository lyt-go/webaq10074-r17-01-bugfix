import { readRecords } from './release-evidence.js';
import { meetingPoints } from './shuttle-meeting-store.js';

const DISPLAY_TYPE = 'shuttle-meeting-display';
const END_TYPE = 'shuttle-meeting-display-end';
const FORMAT_VERSION = 1;
const RECORD_PREFIX = 'release-verify-desk:shuttle-meeting-display:';
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const BUILD = /^[a-f0-9]{64}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;
const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const validStation = value => typeof value === 'string' && value.trim() && value.length <= 80;
const validPoint = value => typeof value === 'string' && Object.hasOwn(meetingPoints, value);

function validSteps(steps) {
  return Array.isArray(steps) && steps.length > 0 && steps.length <= 80
    && steps.every(item => typeof item === 'string' && item.trim() && item.length <= 300);
}

export async function downloadMeetingDirections(point) {
  if (!validPoint(point)) throw new Error('请选择正式会合点。');
  const response = await fetch(`${import.meta.env.BASE_URL}shuttle-guides/${point}.json`);
  if (!response.ok) throw new Error('当前会合点的步行指引暂时无法打开。');
  const data = await response.json();
  if (data.point !== point || !validSteps(data.steps)) throw new Error('步行指引与正式会合点不符。');
  return data.steps;
}

export function createMeetingDisplay(shift, meeting, steps) {
  const { site, version, buildId, publishedAt, activatedAt, markup } = shift;
  return { type: DISPLAY_TYPE, formatVersion: FORMAT_VERSION, id: crypto.randomUUID(),
    site, version, buildId, publishedAt, activatedAt, point: meeting.point, announcedAt: meeting.announcedAt, markup, steps };
}

export function readMeetingDisplay(text) {
  const data = JSON.parse(text);
  if (data?.type !== DISPLAY_TYPE || data.formatVersion !== FORMAT_VERSION
      || !ID.test(data.id ?? '') || !VERSION.test(data.version ?? '') || !BUILD.test(data.buildId ?? '')
      || !validStation(data.site) || !validDate(data.publishedAt) || !validDate(data.activatedAt)
      || !validDate(data.announcedAt) || !validPoint(data.point) || typeof data.markup !== 'string' || !validSteps(data.steps)) {
    throw new Error('请选择发车台下载的当班公示屏材料。');
  }
  const { id, site, version, point, announcedAt, markup, steps } = data;
  return { id, site, version, point, announcedAt, markup, steps };
}

export function closeMeetingDisplay(display) {
  return { type: END_TYPE, formatVersion: FORMAT_VERSION, id: display.id, site: display.site,
    point: display.point, announcedAt: display.announcedAt, removedAt: new Date().toISOString() };
}

export function readMeetingDisplayEnd(text) {
  const data = JSON.parse(text);
  if (data?.type !== END_TYPE || data.formatVersion !== FORMAT_VERSION || !ID.test(data.id ?? '')
      || !validStation(data.site) || !validPoint(data.point) || !validDate(data.announcedAt)
      || !validDate(data.removedAt) || Date.parse(data.removedAt) < Date.parse(data.announcedAt)) {
    throw new Error('请选择公示屏下载的撤下确认。');
  }
  const { id, site, point, announcedAt, removedAt } = data;
  return { id, site, point, announcedAt, removedAt };
}

export function saveMeetingDisplay({ id, site, point, announcedAt }) {
  localStorage.setItem(RECORD_PREFIX + id, JSON.stringify({ id, site, point, announcedAt }));
}

export function registerMeetingDisplayEnd(site, confirmation) {
  const key = RECORD_PREFIX + confirmation.id;
  const found = readRecords(key);
  if (found.site !== site || confirmation.site !== site
      || !['id', 'point', 'announcedAt'].every(field => found[field] === confirmation[field])) {
    throw new Error('这份撤下确认未对应本站发出的公示材料。');
  }
  if (found.removedAt) return found;
  const closed = { ...found, removedAt: confirmation.removedAt };
  localStorage.setItem(key, JSON.stringify(closed));
  return closed;
}
