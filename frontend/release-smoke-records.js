import { renderBulletin } from './bulletin.js';
import { readRecords } from './release-evidence.js';

const WORKBENCH = 'release-verify-desk:entries';
const ORDERS = 'release-verify-desk:smoke-orders';
const ACCEPTED = 'release-verify-desk:smoke-accepted';
const ORDER_TYPE = 'release-smoke-order';
const RECEIPT_TYPE = 'release-smoke-receipt';
const hexHash = /^[a-f0-9]{64}$/;

export function confirmedProjects() {
  return (readRecords(WORKBENCH).test2 ?? [])
    .filter(row => row.status === '已确认')
    .map(row => ({
      id: row.id,
      label: row['稿件标识'] || String(row.id),
      target: row['测试目标'],
      steps: row['测试步骤'],
    }));
}

export function samePublication(first, second) {
  return first && second && first.version === second.version &&
    first.buildId === second.buildId && first.publishedAt === second.publishedAt;
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasDate(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function hasHash(value) {
  return typeof value === 'string' && hexHash.test(value);
}

function store(key, item) {
  localStorage.setItem(key, JSON.stringify({ ...readRecords(key), [item.id]: item }));
}

export async function observeMarkup(article, markup) {
  renderBulletin(article, markup);
  const bytes = new TextEncoder().encode(article.innerHTML);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const digest = Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
  return { digest, text: article.textContent };
}

export async function createOrder(project, notice, expectedText) {
  if (!hasText(expectedText)) throw new Error('请输入读者应看到的文字。');
  const observation = await observeMarkup(document.createElement('article'), notice.markup);
  return {
    type: ORDER_TYPE,
    id: crypto.randomUUID(),
    project,
    version: notice.version,
    buildId: notice.buildId,
    publishedAt: notice.publishedAt,
    expectedText,
    digest: observation.digest,
  };
}

export function saveOrder(order) {
  store(ORDERS, order);
}

export function readOrder(text) {
  const order = JSON.parse(text);
  if (order?.type !== ORDER_TYPE || !hasText(order.id) || !Number.isSafeInteger(order.project?.id) ||
      !hasText(order.project.label) || !hasText(order.project.target) || !hasText(order.project.steps) ||
      !hasText(order.version) || !hasHash(order.buildId) || !hasDate(order.publishedAt) ||
      !hasText(order.expectedText) || !hasHash(order.digest)) {
    throw new Error('请选取由工作台发出的检查单。');
  }
  return order;
}

export function createReceipt(order, actual) {
  return {
    type: RECEIPT_TYPE,
    id: order.id,
    projectId: order.project.id,
    version: order.version,
    buildId: order.buildId,
    publishedAt: order.publishedAt,
    observation: actual,
    checkedAt: new Date().toISOString(),
  };
}

export function readReceipt(text) {
  const receipt = JSON.parse(text);
  if (receipt?.type !== RECEIPT_TYPE || !hasText(receipt.id) || !Number.isSafeInteger(receipt.projectId) ||
      !hasText(receipt.version) || !hasHash(receipt.buildId) || !hasDate(receipt.publishedAt) ||
      !hasText(receipt.observation?.text) || !hasHash(receipt.observation?.digest) || !hasDate(receipt.checkedAt)) {
    throw new Error('请选取检查席下载的读者回执。');
  }
  return receipt;
}

export function findOrder(id) {
  const records = readRecords(ORDERS);
  return Object.hasOwn(records, id) ? records[id] : undefined;
}

export function acceptReceipt(receipt, order) {
  const existing = readRecords(ACCEPTED)[receipt.id];
  if (existing) return existing;
  const record = {
    id: order.id,
    project: order.project.label,
    version: order.version,
    publishedAt: order.publishedAt,
    observedText: receipt.observation.text,
    acceptedAt: new Date().toISOString(),
  };
  store(ACCEPTED, record);
  return record;
}

export function acceptedReceipts() {
  return Object.values(readRecords(ACCEPTED));
}

export function acceptedSmokeFor(notice) {
  return acceptedReceipts().flatMap(record => {
    const order = findOrder(record.id);
    if (!samePublication(order, notice) || !confirmedProjects().some(project =>
      project.id === order.project.id && project.label === order.project.label &&
      project.target === order.project.target && project.steps === order.project.steps)) return [];
    return [record];
  });
}
