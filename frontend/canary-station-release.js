import { readRecords } from './release-evidence.js';

const WORKBENCH_ENTRIES = 'release-verify-desk:entries';
export const CANARY_SCOPES = 'release-verify-desk:canary-station-release';

export function isPrerelease(version) {
  return typeof version === 'string' && version.split('+')[0].includes('-');
}

function confirmedPlans(version) {
  const records = readRecords(WORKBENCH_ENTRIES).canary;
  if (!Array.isArray(records)) return [];
  return records.filter(record => record['新版本号'] === version && record.status === '已确认');
}

export function stationReleaseScope(notice) {
  const scope = notice && readRecords(CANARY_SCOPES)[notice.version];
  if (!scope || scope.buildId !== notice.buildId || scope.publishedAt !== notice.publishedAt
      || !confirmedPlans(notice.version).some(record => record.id === scope.planId)) return undefined;
  return scope;
}

export function saveStationReleaseScope(notice, siteNames) {
  if (!isPrerelease(notice?.version)) throw new Error('请选择已签发并发布的预发布简报。');
  const plans = confirmedPlans(notice.version);
  if (plans.length !== 1) throw new Error('请先在金丝雀发布确认该版本的一份计划。');
  const sites = [...new Set(siteNames.map(site => site.trim()).filter(Boolean))];
  if (!sites.length || sites.length > 80 || sites.some(site => site.length > 80)) {
    throw new Error('请填写 1 至 80 个试点站点，名称最多 80 字。');
  }
  const record = { planId: plans[0].id, buildId: notice.buildId, publishedAt: notice.publishedAt, sites };
  const records = readRecords(CANARY_SCOPES);
  localStorage.setItem(CANARY_SCOPES, JSON.stringify({ ...records, [notice.version]: record }));
  return record;
}

export function requireCanaryStations(notice, siteNames) {
  if (!isPrerelease(notice.version)) return;
  const scope = stationReleaseScope(notice);
  if (!scope) throw new Error('该简报尚未放行试点站点。');
  const outsideScope = siteNames.map(site => site.trim()).filter(Boolean).find(site => !scope.sites.includes(site));
  if (outsideScope) throw new Error(`${outsideScope} 不在本次试点范围内。`);
}
