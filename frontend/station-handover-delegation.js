import { readRecords } from './release-evidence.js';

const STORE = 'release-verify-desk:station-handover-delegations';
const TYPE = 'site-retirement-delegation';
const ID = /^[a-f0-9-]{36}$/i;
const facts = ['version', 'buildId', 'publishedAt', 'receivedAt', 'activatedAt'];

export function readDelegation(text) {
  const result = JSON.parse(text);
  if (result?.type !== TYPE || result.formatVersion !== 1 || !ID.test(result.id) ||
      !ID.test(result.from) || !ID.test(result.to) || result.from === result.to ||
      typeof result.site !== 'string' || !result.site.trim() ||
      !Number.isFinite(Date.parse(result.delegatedAt)) ||
      !facts.every(field => typeof result[field] === 'string')) {
    throw new Error('请选择协调席发出的有效核销交接单。');
  }
  const { id, from, to, site, delegatedAt } = result;
  return { type: TYPE, formatVersion: 1, id, from, to, site, delegatedAt,
    ...Object.fromEntries(facts.map(field => [field, result[field]])) };
}

export function delegationFor(active) {
  if (!active) return undefined;
  return Object.values(readRecords(STORE)).find(record => record.site === active.site &&
    facts.every(field => active[field] === record[field]));
}

export function createDelegation(from, to, site) {
  if (!from?.closedAt || !to?.closedAt || !from.confirmations[site] || !to.confirmations[site]) {
    throw new Error('两个批次都须已有本站启用确认并结案。');
  }
  const original = { ...from.delivery, ...from.confirmations[site] };
  const receiving = { ...to.delivery, ...to.confirmations[site] };
  if (from.id === to.id || !facts.every(field => original[field] === receiving[field])) {
    throw new Error('请选择记录同一次实际值守的两个不同批次。');
  }
  return readDelegation(JSON.stringify({ type: TYPE, formatVersion: 1, id: crypto.randomUUID(),
    from: from.id, to: to.id, site, delegatedAt: new Date().toISOString(), ...original }));
}

export function applyDelegation(delegation, active) {
  if (!active || delegation.site !== active.site ||
      !facts.every(field => active[field] === delegation[field])) {
    throw new Error('交接单与本站当前值守不相符。');
  }
  const previous = delegationFor(active);
  if (previous) {
    if (previous.id !== delegation.id) throw new Error('本次值守已经登记过核销交接。');
    return previous;
  }
  const records = readRecords(STORE);
  localStorage.setItem(STORE, JSON.stringify({ ...records, [delegation.id]: delegation }));
  return delegation;
}
