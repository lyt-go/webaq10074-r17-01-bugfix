import { downloadJSON } from './json-download.js';
import { openAttachment } from './reader-attachment.js';
import { guideMatchesNotice, guidesForSite, guideTitle } from './reader-guides.js';
import { siteNotice, SITE_NOTICES } from './site-notice-store.js';
import { makeFieldPacket, makeFieldPrint, prepareFieldSlip, readFieldPacket } from './field-guide-packet.js';
import { sameShift } from './shuttle-store.js';
import { makePrintReturn, prepareCabinetPrint, readCabinetPrint } from './cabinet-print-guide.js';

const site = new URLSearchParams(location.search).get('site')?.trim() ?? '';
const element = name => document.querySelector(`#field-${name}`);
const issue = element('download');
const source = element('source-status');
const input = element('import');
const choice = element('choice');
const content = element('content');
const print = element('print');
const slip = element('slip');
const target = element('target-status');
const cabinetIssue = element('cabinet-download');
const cabinetTopic = element('cabinet-topic');
const returnPrint = element('return-print');
let current;
let working = false;
let printed;
element('current').href = `./site-notice.html?${new URLSearchParams({ site })}`;

function currentGuides(active) {
  return guidesForSite(site).filter(guide => guideMatchesNotice(guide, active));
}

function selectedEntry() {
  return current?.entries.find(entry => entry.guide.topic === choice.value);
}

function show() {
  const active = siteNotice(site);
  const guides = currentGuides(active);
  issue.disabled = cabinetIssue.disabled = working || !site || !guides.length;
  const selectedTopic = cabinetTopic.value;
  cabinetTopic.replaceChildren(...guides.map(guide => new Option(guideTitle(guide), guide.topic)));
  if (guides.some(guide => guide.topic === selectedTopic)) cabinetTopic.value = selectedTopic;
  const selected = selectedEntry();
  const isCurrent = sameShift(active, current?.shift);
  content.hidden = !selected;
  content.textContent = selected?.text ?? '';
  print.disabled = !selected;
  slip.disabled = !selected || !isCurrent || Boolean(current.cabinet);
  returnPrint.disabled = !current?.cabinet || printed !== current.id;
  if (selected) target.textContent = isCurrent ? '这是本站当前值守的资料。' : '这是过去的值守资料，只可读取和打印。';
}

issue.addEventListener('click', async () => {
  const active = siteNotice(site);
  const guides = currentGuides(active);
  if (working || !guides.length) return;
  working = true;
  show();
  source.textContent = '正在取本站公开说明。';
  try {
    const resources = await Promise.all(guides.map(guide => openAttachment(guide.topic, AbortSignal.timeout(10000))));
    if (!sameShift(active, siteNotice(site))) throw new Error('本站值守已变更，请返回现行指引核对。');
    const packet = makeFieldPacket(active, guides, resources);
    downloadJSON(packet, `field-guide-${packet.id}.json`);
    source.textContent = `已下载 ${packet.entries.length} 份本站导引。`;
  } catch (error) {
    source.textContent = error.message;
  } finally {
    working = false;
    show();
  }
});

cabinetIssue.addEventListener('click', async () => {
  const active = siteNotice(site);
  const guide = currentGuides(active).find(row => row.topic === cabinetTopic.value);
  if (working || !guide) return;
  working = true;
  show();
  source.textContent = '正在核对柜内纸面资料。';
  try {
    const work = await prepareCabinetPrint(active, guide);
    if (!sameShift(active, siteNotice(site))) throw new Error('请先重新核对本站值守。');
    downloadJSON(work, `cabinet-print-${work.packet.id}.json`);
    source.textContent = '已下载核对完成的柜内纸面资料。';
  } catch (error) {
    source.textContent = error.message;
  } finally {
    working = false;
    show();
  }
});

input.addEventListener('change', async () => {
  const file = input.files[0];
  current = undefined;
  printed = undefined;
  choice.replaceChildren();
  target.textContent = '';
  show();
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('导引包超过 2 MiB。');
    const text = await file.text();
    const packet = JSON.parse(text)?.type === 'station-cabinet-print-work'
      ? await readCabinetPrint(text)
      : readFieldPacket(text);
    if (input.files[0] !== file) return;
    if (packet.shift.site !== site) throw new Error('请选择已签给本站的导引包。');
    current = packet;
    choice.replaceChildren(...packet.entries.map(entry => new Option(guideTitle(entry.guide), entry.guide.topic)));
    show();
  } catch (error) {
    if (input.files[0] === file) target.textContent = error.message;
  }
});

choice.addEventListener('change', show);
print.addEventListener('click', () => {
  const entry = selectedEntry();
  if (!entry) return;
  makeFieldPrint(current, entry);
  printed = current.id;
  show();
  target.textContent = '已下载可在脱机终端读取的公开导引。';
});
slip.addEventListener('click', () => {
  const entry = selectedEntry();
  if (!entry) return;
  try {
    const artifact = prepareFieldSlip(current, entry, siteNotice(site));
    downloadJSON(artifact, `guide-${artifact.id}.json`);
    target.textContent = '已下载可交本站接驳台核验的预约凭据。';
  } catch (error) {
    target.textContent = error.message;
  }
});
returnPrint.addEventListener('click', () => {
  if (!current?.cabinet || printed !== current.id) return;
  const receipt = makePrintReturn(current);
  downloadJSON(receipt, `cabinet-print-return-${receipt.id}.json`);
  target.textContent = '已确认交付并下载柜内纸面领用回条。';
});
window.addEventListener('storage', event => {
  if (event.key === SITE_NOTICES) show();
});
show();
