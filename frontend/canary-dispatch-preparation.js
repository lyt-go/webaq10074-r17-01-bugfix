import { dispatchRecords, dispatchSheet, readDispatch, stationConfirmation } from './dispatch-store.js';
import { readRecords } from './release-evidence.js';
import { isPrerelease } from './canary-station-release.js';

export const PREPARATIONS = 'release-verify-desk:canary-dispatch-preparation:';
const ACCEPTED = 'release-verify-desk:canary-dispatch-accepted:';
const PREPARATION_TYPE = 'canary-dispatch-preparation';
const DECISION_TYPE = 'canary-dispatch-decision';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const BUILD_ID = /^[a-f0-9]{64}$/;

function date(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

export function preparationRecord(id) {
  if (!UUID.test(id ?? '')) return undefined;
  const record = readRecords(PREPARATIONS + id);
  return Object.hasOwn(record, 'decision') ? record : undefined;
}

export function savePreparation(record) {
  localStorage.setItem(PREPARATIONS + record.id, JSON.stringify({ decision: null }));
  return { ...dispatchSheet(record), type: PREPARATION_TYPE };
}

export function readPreparation(text) {
  const raw = JSON.parse(text);
  if (raw?.type !== PREPARATION_TYPE) return undefined;
  const parsed = readDispatch(JSON.stringify({ ...raw, type: 'release-dispatch' }));
  if (parsed.sites.length !== 1 || !isPrerelease(parsed.delivery.version)) {
    throw new Error('请选择单站预发布试点准备单。');
  }
  return { ...parsed, type: PREPARATION_TYPE };
}

export function decidePreparation(id, kind) {
  const preparation = preparationRecord(id);
  const record = dispatchRecords().find(entry => entry.id === id);
  if (!preparation || !record) throw new Error('没有找到本机发出的试点准备单。');
  if (preparation.decision) {
    if (preparation.decision.kind !== kind) throw new Error('本次试点已有正式办理结果。');
    return preparation.decision;
  }
  const { version, buildId, publishedAt } = record.delivery;
  const decision = { type: DECISION_TYPE, formatVersion: 1, id: crypto.randomUUID(), dispatchId: id,
    site: record.sites[0], version, buildId, publishedAt, kind, decidedAt: new Date().toISOString() };
  localStorage.setItem(PREPARATIONS + id, JSON.stringify({ decision }));
  return decision;
}

export function readPreparationDecision(text) {
  const value = JSON.parse(text);
  if (value?.type !== DECISION_TYPE || value.formatVersion !== 1 || !UUID.test(value.id ?? '')
      || !UUID.test(value.dispatchId ?? '') || typeof value.site !== 'string' || !value.site.trim()
      || !isPrerelease(value.version) || !BUILD_ID.test(value.buildId ?? '') || !date(value.publishedAt)
      || !date(value.decidedAt) || !['allowed', 'withdrawn'].includes(value.kind)) {
    throw new Error('请选择协调席发出的正式试点办理结果。');
  }
  const { type, formatVersion, id, dispatchId, site, version, buildId, publishedAt, kind, decidedAt } = value;
  return { type, formatVersion, id, dispatchId, site, version, buildId, publishedAt, kind, decidedAt };
}

export function matchesPreparation(decision, preparation, site) {
  const delivery = preparation?.delivery;
  return Boolean(decision && delivery && preparation.sites.includes(site) && decision.site === site
    && decision.dispatchId === preparation.id && decision.version === delivery.version
    && decision.buildId === delivery.buildId && decision.publishedAt === delivery.publishedAt
    && Date.parse(decision.decidedAt) >= Date.parse(preparation.sentAt));
}

export function acceptedPreparation(preparation, site) {
  const local = preparation && readRecords(ACCEPTED + preparation.id);
  return local?.site === site ? local : undefined;
}

export function savePreparedIntake(preparation, decision, site, delivery) {
  const received = { site, decisionId: decision.id, receivedAt: delivery.receivedAt };
  localStorage.setItem(ACCEPTED + preparation.id, JSON.stringify(received));
}

export function preparedConfirmation(preparation, site) {
  const local = acceptedPreparation(preparation, site);
  if (!local) throw new Error('请先凭正式放行单领取本站试点交件。');
  const confirmation = stationConfirmation(preparation, site);
  if (confirmation.receivedAt !== local.receivedAt) {
    throw new Error('本站启用记录不对应这次试点准备单。');
  }
  return { ...confirmation, canaryDecisionId: local.decisionId };
}

export function verifyPreparedConfirmation(value) {
  const preparation = preparationRecord(value?.dispatchId);
  if (!preparation) return;
  const decision = preparation.decision;
  if (decision?.kind !== 'allowed' || value.site !== decision.site || value.canaryDecisionId !== decision.id) {
    throw new Error('该启用确认不对应本次试点放行。');
  }
}
