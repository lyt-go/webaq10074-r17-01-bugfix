import { readRecords } from './release-evidence.js';

const WORKBENCH_ENTRIES = 'release-verify-desk:entries';
const WATCH_REPORTS = 'release-verify-desk:reader-watch-reports';

function parsesBudget(value) {
  const match = /^([1-9]\d*)(ms|s|m)$/.exec(value);
  if (!match) return null;
  const budgetMs = Number(match[1]) * { ms: 1, s: 1000, m: 60000 }[match[2]];
  return Number.isSafeInteger(budgetMs) ? budgetMs : null;
}

export function readerWatchPlans(page = location.href) {
  const reader = new URL('./release-notice.html', page);
  const rows = readRecords(WORKBENCH_ENTRIES).monitoring;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    if (row.status !== '已确认') return [];
    try {
      const target = new URL(row['目标URL'], page);
      target.hash = '';
      const budgetMs = parsesBudget(row['超时阈值']);
      if (target.href !== reader.href || budgetMs === null) return [];
      return [{ id: String(row.id), budgetMs, label: String(row['稿件标识'] || row.id) }];
    } catch {
      return [];
    }
  });
}

export function readWatchReport(id) {
  return readRecords(WATCH_REPORTS)[id];
}

export function recordWatchReport(plan, observation) {
  const exact = readerWatchPlans().find(item => item.id === plan.id && item.budgetMs === plan.budgetMs);
  if (!exact) throw new Error('已确认的可用性监控记录有变化，请重新选取方案。');
  const report = { id: crypto.randomUUID(), plan: exact, notice: observation.notice,
    checkedAt: observation.checkedAt, elapsedMs: observation.domMs,
    approved: observation.ready && observation.domMs <= plan.budgetMs };
  const records = readRecords(WATCH_REPORTS);
  localStorage.setItem(WATCH_REPORTS, JSON.stringify({ ...records, [report.id]: report }));
  return report;
}
