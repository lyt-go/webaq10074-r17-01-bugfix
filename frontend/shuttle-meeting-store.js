import { readRecords } from './release-evidence.js';
import { siteNotice } from './site-notice-store.js';

export const SHUTTLE_MEETING_POINTS = 'release-verify-desk:shuttle-meeting-points';
export const meetingPoints = {
  'north-plaza': '北门广场',
  'west-shelter': '西侧候车亭',
};

export function currentMeetingPoint(site, shift) {
  if (!shift) return undefined;
  const record = readRecords(SHUTTLE_MEETING_POINTS)[site];
  if (!record || record.activatedAt !== shift.activatedAt || !Object.hasOwn(meetingPoints, record.point)) return undefined;
  return record;
}

export function publishMeetingPoint(site, shift, point) {
  const active = siteNotice(site);
  if (!active || active.activatedAt !== shift?.activatedAt) throw new Error('请重新核对本站现行班次。');
  if (!Object.hasOwn(meetingPoints, point)) throw new Error('请选择一个正式会合点。');
  const records = readRecords(SHUTTLE_MEETING_POINTS);
  const record = { point, label: meetingPoints[point], activatedAt: active.activatedAt, announcedAt: new Date().toISOString() };
  localStorage.setItem(SHUTTLE_MEETING_POINTS, JSON.stringify({ ...records, [site]: record }));
  return record;
}
