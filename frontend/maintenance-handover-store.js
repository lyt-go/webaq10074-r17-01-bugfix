import { findAcceptedReview } from './maintenance-store.js';

const TASK_PREFIX = 'release-verify-desk:maintenance-followup:';
const RECEIPT_PREFIX = 'release-verify-desk:maintenance-followup-receipt:';
const ASSIGNMENT_PREFIX = 'release-verify-desk:maintenance-assignment:';
const CLAIM_PREFIX = 'release-verify-desk:maintenance-claim:';
const TASK_TYPE = 'maintenance-followup';
const RECEIPT_TYPE = 'maintenance-followup-receipt';
const CLAIM_TYPE = 'maintenance-followup-claim';
const ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;
const BUILD = /^[a-f\d]{64}$/;

function coordinate(value) {
  if (!Number.isSafeInteger(value?.line) || value.line < 1
      || !Number.isSafeInteger(value.column) || value.column < 0) {
    throw new Error('请填写有效的生成行列。');
  }
  return { line: value.line, column: value.column };
}

function date(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isSeat(value) {
  return typeof value === 'string' && value === value.trim() && value.length > 0 && value.length <= 80;
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('无法读取这份内部交班材料。');
  }
}

function workFields(value) {
  if (!ID.test(value?.id) || !ID.test(value?.originalReviewId)
      || !VERSION.test(value.version) || !BUILD.test(value.buildId)
      || typeof value.script !== 'string' || !value.script.endsWith('.js')
      || !date(value.startedAt) || (value.assignee !== undefined && !isSeat(value.assignee))) {
    throw new Error('内部交班材料缺少本次办理或原构建信息。');
  }
  const fields = { id: value.id, originalReviewId: value.originalReviewId, version: value.version,
    buildId: value.buildId, script: value.script, generated: coordinate(value.generated), startedAt: value.startedAt };
  if (value.assignee !== undefined) fields.assignee = value.assignee;
  return fields;
}

function sameWork(first, second) {
  return JSON.stringify(workFields(first)) === JSON.stringify(workFields(second));
}

export function readFollowup(text) {
  const value = parse(text);
  if (value?.type !== TASK_TYPE || value.formatVersion !== 1) throw new Error('请选择内部维护交班单。');
  return { type: TASK_TYPE, formatVersion: 1, ...workFields(value) };
}

export function readFollowupReceipt(text) {
  const value = parse(text);
  if (value?.type !== RECEIPT_TYPE || value.formatVersion !== 1
      || typeof value.position?.source !== 'string' || !value.position.source.trim()
      || !date(value.completedAt)
      || (value.assignee !== undefined && (typeof value.claimId !== 'string' || !ID.test(value.claimId)))) {
    throw new Error('请选择内部维护交班办理回执。');
  }
  const receipt = { type: RECEIPT_TYPE, formatVersion: 1, ...workFields(value),
    position: { source: value.position.source, ...coordinate(value.position) }, completedAt: value.completedAt };
  if (value.assignee !== undefined) receipt.claimId = value.claimId;
  return receipt;
}

export function readFollowupClaim(text) {
  const value = parse(text);
  if (value?.type !== CLAIM_TYPE || value.formatVersion !== 1 || !isSeat(value.assignee)
      || typeof value.claimId !== 'string' || !ID.test(value.claimId) || !date(value.claimedAt)) {
    throw new Error('请选择内部维护接管确认。');
  }
  return { type: CLAIM_TYPE, formatVersion: 1, ...workFields(value), claimId: value.claimId, claimedAt: value.claimedAt };
}

function findLocal(key) {
  const value = localStorage.getItem(key);
  return value ? JSON.parse(value) : null;
}

function assignmentKey(reviewId, { line, column }) {
  return `${ASSIGNMENT_PREFIX}${reviewId}:${line}:${column}`;
}

export async function prepareFollowup(reviewId, line, column, assignee = '', transfer = false) {
  const original = findAcceptedReview(reviewId)?.review;
  if (!original) throw new Error('请先查询原已受理的维护复查单。');
  if (original.generated.line === line && original.generated.column === column) {
    throw new Error('请选择另一个需要复查的生成位置。');
  }
  const generated = coordinate({ line, column });
  const { id: originalReviewId, version, buildId, script } = original;
  if (assignee && !isSeat(assignee)) throw new Error('请输入有效的接手席名称。');
  const key = assignmentKey(reviewId, generated);
  return navigator.locks.request(key, () => {
    const active = findLocal(key);
    if (active) {
      if (transfer && (active.claim || active.closedAt)) {
        throw new Error('原席已登记接管确认或结案，不能转派同一笔交班。');
      }
      if (assignee === active.task.assignee && !transfer) return active.task;
      if (!transfer) throw new Error('已有指定接手席的交班单，转交其他接手席请使用转派。');
      if (assignee === active.task.assignee) throw new Error('请填写不同的接手席。');
    }
    if (transfer && !active) throw new Error('尚无指定接手席的交班可转派。');
    if (transfer && !assignee) throw new Error('请填写新的接手席。');
    const task = { type: TASK_TYPE, formatVersion: 1, id: crypto.randomUUID(), originalReviewId,
      version, buildId, script, generated, startedAt: new Date().toISOString() };
    if (assignee) task.assignee = assignee;
    localStorage.setItem(assignee ? key : TASK_PREFIX + task.id, JSON.stringify({ task }));
    return task;
  });
}

export async function claimFollowup(task, seat) {
  if (!task.assignee || task.assignee !== seat) throw new Error('本次交班指定的接手席与当前填写的席名不一致。');
  const key = CLAIM_PREFIX + task.id;
  return navigator.locks.request(key, () => {
    const previous = findLocal(key);
    if (previous) {
      if (!sameWork(previous, task)) throw new Error('本机接管确认与本次交班不符。');
      return previous;
    }
    const claim = readFollowupClaim(JSON.stringify({
      ...task, type: CLAIM_TYPE, claimId: crypto.randomUUID(), claimedAt: new Date().toISOString(),
    }));
    localStorage.setItem(key, JSON.stringify(claim));
    return claim;
  });
}

export async function registerFollowupClaim(claim) {
  const key = assignmentKey(claim.originalReviewId, claim.generated);
  return navigator.locks.request(key, () => {
    const active = findLocal(key);
    if (!active || !sameWork(active.task, claim)) throw new Error('接管确认与本机当前交班单不符。');
    if (active.claim && JSON.stringify(active.claim) !== JSON.stringify(claim)) {
      throw new Error('本机已经登记过另一份接管确认。');
    }
    if (!active.claim) localStorage.setItem(key, JSON.stringify({ ...active, claim }));
    return active.task;
  });
}

export function completeFollowup(task, position) {
  const key = RECEIPT_PREFIX + task.id;
  const existing = findLocal(key);
  if (existing) {
    if (!sameWork(existing, task)
        || JSON.stringify(existing.position) !== JSON.stringify(position)) {
      throw new Error('本机已有这笔交班的不同办理结果，请核对材料。');
    }
    return existing;
  }
  const draft = {
    ...task, type: RECEIPT_TYPE, position, completedAt: new Date().toISOString(),
  };
  if (task.assignee) {
    const claim = findLocal(CLAIM_PREFIX + task.id);
    if (!claim || !sameWork(claim, task)) throw new Error('请先确认接管本次交班。');
    draft.claimId = claim.claimId;
  }
  const receipt = readFollowupReceipt(JSON.stringify(draft));
  localStorage.setItem(key, JSON.stringify(receipt));
  return receipt;
}

export async function closeFollowup(receipt) {
  const key = receipt.assignee ? assignmentKey(receipt.originalReviewId, receipt.generated) : TASK_PREFIX + receipt.id;
  return navigator.locks.request(key, () => {
    const original = findLocal(key);
    if (!original || !sameWork(original.task, receipt)) {
      throw new Error('这份回执不对应本机发出的维护交班单。');
    }
    if (receipt.assignee && original.claim?.claimId !== receipt.claimId) {
      throw new Error('请先登记与这份办理回执相符的接管确认。');
    }
    if (original.receipt) {
      if (JSON.stringify(original.receipt) !== JSON.stringify(receipt)) {
        throw new Error('本次交班已经用另一份办理结果结案。');
      }
      return original;
    }
    const record = { ...original, receipt, closedAt: new Date().toISOString() };
    localStorage.setItem(key, JSON.stringify(record));
    return record;
  });
}
