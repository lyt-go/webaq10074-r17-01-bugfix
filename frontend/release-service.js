import { measureReader } from './reader-readiness-measurement.js';
import { currentNotice, currentService, prepareRollback, prepareSmokeTransfer, releaseSmokeTransfer,
  restoreService, stopService } from './reader-service-state.js';
import { readerWatchPlans, readWatchReport, recordWatchReport } from './reader-watch-plan.js';
import { downloadJSON } from './json-download.js';

const state = document.querySelector('#service-state');
const readerLink = document.querySelector('#service-reader-link');
const stop = document.querySelector('#service-stop');
const recheck = document.querySelector('#service-recheck');
const recheckResult = document.querySelector('#service-recheck-result');
const recheckPreview = document.querySelector('#service-recheck-preview');
const rollback = document.querySelector('#rollback');
const rollbackTarget = document.querySelector('#rollback-target');
const rollbackForm = document.querySelector('#rollback-form');
const rollbackReason = document.querySelector('#rollback-reason');
const rollbackRun = document.querySelector('#rollback-run');
const rollbackResult = document.querySelector('#rollback-result');
const rollbackPreview = document.querySelector('#rollback-preview');
const transfer = document.querySelector('#service-transfer');
const transferForm = document.querySelector('#service-transfer-form');
const transferSite = document.querySelector('#service-transfer-site');
const transferRelease = document.querySelector('#service-transfer-release');
const transferStatus = document.querySelector('#service-transfer-status');
let checking = false;

let rechecking = false;

function activeWatchPlan(service) {
  const report = service?.watchReportId && readWatchReport(service.watchReportId);
  return report && readerWatchPlans().find(plan => plan.id === report.plan.id && plan.budgetMs === report.plan.budgetMs);
}

function showService() {
  const service = currentService();
  const notice = service && currentNotice(service);
  readerLink.hidden = !notice;
  stop.disabled = !service;
  recheck.disabled = rechecking || !notice || !activeWatchPlan(service);
  if (!notice) {
    readerLink.removeAttribute('href');
    state.textContent = service ? '原指引已经变更，等待重新检查。' : '现场尚未安排继续服务。';
    return;
  }
  const query = new URLSearchParams({ version: notice.version });
  readerLink.href = `./release-notice.html?${query}`;
  const report = service.watchReportId && readWatchReport(service.watchReportId);
  const review = report ? ` 监控复核 ${report.plan.label}。` : '';
  const smoke = service.smokeAcceptance ? ` 冒烟验收 ${service.smokeAcceptance.project}。` : '';
  state.textContent = `${notice.version} 读者服务正在继续，最近检查于 ${service.checkedAt}。${review}${smoke}`;
}

function showRollback() {
  const service = currentService();
  const plan = service?.rollback;
  const target = currentNotice(service?.previous);
  rollback.hidden = !service?.previous && !rollbackResult.textContent;
  rollbackTarget.textContent = target ? `此前当班简报为 ${target.version}。`
    : service?.previous ? '此前的当班简报已变更，无法回退。' : '';
  rollbackForm.hidden = !target || Boolean(plan);
  rollbackRun.disabled = checking || !plan || !target;
}

function update() {
  showService();
  showRollback();
  const service = currentService();
  const record = service?.transfer;
  transfer.hidden = !service?.smokeAcceptance || !currentNotice(service);
  transferRelease.disabled = transfer.hidden || !record;
  transferStatus.textContent = record ? `${record.site} ${record.releasedAt ? '已放行' : '待放行'}。` : '';
}

transferForm.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const record = prepareSmokeTransfer(transferSite.value.trim());
    downloadJSON(record, `service-preparation-${record.id}.json`);
    transferForm.reset();
    update();
  } catch (error) {
    transferStatus.textContent = error.message;
  }
});

transferRelease.addEventListener('click', () => {
  try {
    const record = releaseSmokeTransfer();
    downloadJSON(record, `service-transfer-${record.id}.json`);
    update();
  } catch (error) {
    transferStatus.textContent = error.message;
  }
});

stop.addEventListener('click', () => {
  stopService();
  rollbackResult.textContent = '';
  update();
});

recheck.addEventListener('click', async () => {
  const service = currentService();
  const notice = currentNotice(service);
  const plan = activeWatchPlan(service);
  if (rechecking || !notice || !plan) return;
  rechecking = true;
  recheckResult.textContent = '正在复测当班正式简报。';
  showService();
  try {
    const observation = await measureReader(recheckPreview, notice);
    if (!observation) throw new Error('未收到完整读者页面，未形成复测报告。');
    const report = recordWatchReport(plan, observation);
    if (report.approved) {
      recheckResult.textContent = `复测通过 · ${report.elapsedMs} / ${plan.budgetMs} 毫秒。`;
    } else {
      stopService();
      recheckResult.textContent = `复测未通过，已暂停现场服务 · ${report.elapsedMs} / ${plan.budgetMs} 毫秒。`;
    }
  } catch (error) {
    recheckResult.textContent = error.message;
  } finally {
    rechecking = false;
    recheckPreview.replaceChildren();
    showService();
  }
});

rollbackForm.addEventListener('submit', event => {
  event.preventDefault();
  try {
    prepareRollback(rollbackReason.value.trim());
    rollbackForm.reset();
    rollbackResult.textContent = '回退预案已登记。';
  } catch (error) {
    rollbackResult.textContent = error.message;
  }
  showRollback();
});

rollbackRun.addEventListener('click', async () => {
  const plan = currentService()?.rollback;
  const target = currentNotice(plan?.target);
  if (checking || !target) return;
  checking = true;
  rollbackResult.textContent = '正在重新检查此前的当班简报。';
  showRollback();
  try {
    const observation = await measureReader(rollbackPreview, target);
    restoreService(plan.id, observation);
    rollbackResult.textContent = `已回退到 ${target.version}。`;
  } catch (error) {
    rollbackResult.textContent = error.message;
  } finally {
    checking = false;
    rollbackPreview.replaceChildren();
    update();
  }
});

window.addEventListener('storage', update);
update();
