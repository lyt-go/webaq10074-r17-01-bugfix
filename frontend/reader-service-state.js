import { readableNotices } from './notices.js';
import { readRecords } from './release-evidence.js';
import { readerWatchPlans, readWatchReport } from './reader-watch-plan.js';
import { acceptedSmokeFor } from './release-smoke-records.js';
import { createDelivery } from './handover-store.js';

export const SERVICE_KEY = 'release-verify-desk:reader-service';

export function noticeIdentity({ version, buildId, publishedAt }) {
  return { version, buildId, publishedAt };
}

export function currentNotice(identity) {
  if (!identity) return undefined;
  return readableNotices().find(notice => notice.version === identity.version && notice.buildId === identity.buildId
    && notice.publishedAt === identity.publishedAt);
}

export function currentService() {
  const service = readRecords(SERVICE_KEY);
  return service.version ? service : null;
}

function samePublication(first, second) {
  return first.version === second.version && first.buildId === second.buildId
    && first.publishedAt === second.publishedAt;
}

function saveService(service) {
  localStorage.setItem(SERVICE_KEY, JSON.stringify(service));
}

export function continueService(observation, reportId, smokeId) {
  if (!observation?.ready || !currentNotice(observation.notice)) {
    throw new Error('正式简报已经变更，请先重新检查。');
  }
  const next = { ...observation.notice, checkedAt: observation.checkedAt };
  if (reportId) {
    const report = readWatchReport(reportId);
    if (!report?.approved || !samePublication(next, report.notice)
        || !readerWatchPlans().some(plan => plan.id === report.plan.id && plan.budgetMs === report.plan.budgetMs)) {
      throw new Error('本次监控方案或通过记录已变化，请重新检查。');
    }
    next.watchReportId = reportId;
  }
  if (smokeId) {
    const smoke = acceptedSmokeFor(next).find(record => record.id === smokeId);
    if (!smoke) throw new Error('本次冒烟验收与当前正式简报或测试不符。');
    next.smokeAcceptance = { id: smoke.id, project: smoke.project, acceptedAt: smoke.acceptedAt };
  }
  const service = currentService();
  if (service && samePublication(service, next)) {
    const { watchReportId, smokeAcceptance, transfer, ...previous } = service;
    saveService({ ...previous, ...next });
    return;
  }
  if (currentNotice(service)) next.previous = noticeIdentity(service);
  saveService(next);
}

export function prepareSmokeTransfer(site) {
  const service = currentService();
  if (!service?.smokeAcceptance || !currentNotice(service)) throw new Error('现场尚无可移交的冒烟值守。');
  if (!site) throw new Error('请输入接手站点。');
  const prepared = { id: crypto.randomUUID(), site, ...noticeIdentity(service),
    smokeId: service.smokeAcceptance.id, project: service.smokeAcceptance.project };
  saveService({ ...service, transfer: prepared });
  return { type: 'smoke-service-transfer-preparation', ...prepared };
}

export function releaseSmokeTransfer() {
  const service = currentService();
  const notice = currentNotice(service);
  const prepared = service?.transfer;
  if (!prepared || !notice || prepared.smokeId !== service.smokeAcceptance?.id || !samePublication(prepared, notice)) {
    throw new Error('现场或待移交记录已变更，请重新准备。');
  }
  const releasedAt = prepared.releasedAt ?? new Date().toISOString();
  saveService({ ...service, transfer: { ...prepared, releasedAt } });
  return { type: 'smoke-service-transfer', id: prepared.id, site: prepared.site, smokeId: prepared.smokeId,
    project: prepared.project, releasedAt, delivery: createDelivery(notice, notice.markup) };
}

export function prepareRollback(reason) {
  const service = currentService();
  const target = currentNotice(service?.previous);
  if (!target) throw new Error('此前的当班简报已变更，无法登记回退。');
  if (!reason) throw new Error('请填写回退原因。');
  saveService({ ...service, rollback: { id: crypto.randomUUID(), target: noticeIdentity(target), reason } });
}

export function restoreService(planId, observation) {
  const plan = currentService()?.rollback;
  if (plan?.id !== planId) throw new Error('当班服务或回退预案已变更。');
  if (!observation?.ready || !samePublication(plan.target, observation.notice) || !currentNotice(plan.target)) {
    throw new Error('此前的值守简报当前未通过就绪检查。');
  }
  saveService({ ...plan.target, checkedAt: observation.checkedAt });
}

export function stopService() {
  localStorage.removeItem(SERVICE_KEY);
}
