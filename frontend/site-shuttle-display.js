import { renderBulletin } from './bulletin.js';
import { meetingPoints } from './shuttle-meeting-store.js';
import { readMeetingDisplay, closeMeetingDisplay } from './shuttle-meeting-display.js';
import { downloadJSON } from './json-download.js';

const input = document.querySelector('#display-file');
const start = document.querySelector('#display-start');
const stop = document.querySelector('#display-stop');
const downloadEnd = document.querySelector('#display-download-end');
const point = document.querySelector('#display-point');
const article = document.querySelector('#display-notice');
const directions = document.querySelector('#display-directions');
const site = document.querySelector('#display-site');
const status = document.querySelector('#display-status');
const operator = document.querySelector('#display-operator-status');
let selected;
let active;
let closed;

input.addEventListener('change', async () => {
  const file = input.files[0];
  selected = undefined;
  start.disabled = true;
  operator.textContent = '';
  if (!file) return;
  try {
    if (file.size > 512 * 1024) throw new Error('公示屏材料最多 512 KiB。');
    const display = readMeetingDisplay(await file.text());
    if (input.files[0] !== file) return;
    selected = display;
    start.disabled = Boolean(active);
    operator.textContent = `请核对 ${display.site} · ${meetingPoints[display.point]}。`;
  } catch (error) {
    if (input.files[0] === file) operator.textContent = error.message;
  }
});

start.addEventListener('click', () => {
  if (!selected || active) return;
  active = selected;
  start.disabled = true;
  point.textContent = meetingPoints[selected.point];
  point.hidden = false;
  renderBulletin(article, selected.markup);
  directions.replaceChildren(...selected.steps.map(step => {
    const item = document.createElement('li');
    item.textContent = step;
    return item;
  }));
  site.textContent = `${selected.site} · ${selected.version}`;
  status.textContent = '本站接驳会合点正在公示。';
  stop.disabled = false;
});

stop.addEventListener('click', () => {
  if (!active) return;
  closed = closeMeetingDisplay(active);
  active = undefined;
  point.hidden = true;
  point.textContent = '';
  article.replaceChildren();
  directions.replaceChildren();
  site.textContent = '';
  status.textContent = '此屏公示已撤下，请向本站值班员查询。';
  stop.disabled = true;
  downloadEnd.disabled = false;
  start.disabled = true;
  input.value = '';
  selected = undefined;
  operator.textContent = '';
});


downloadEnd.addEventListener('click', () => {
  if (closed) downloadJSON(closed, `meeting-display-end-${closed.id}.json`);
});
