import { renderBulletin } from './bulletin.js';
import { siteNotice, SITE_NOTICES } from './site-notice-store.js';
import { reserveShuttle } from './shuttle-store.js';
import { currentMeetingPoint, SHUTTLE_MEETING_POINTS } from './shuttle-meeting-store.js';

const query = new URLSearchParams(location.search);
const site = query.get('site')?.trim() ?? '';
const activation = query.get('shift');
const shift = document.querySelector('#shuttle-shift');
const notice = document.querySelector('#shuttle-notice');
const reserve = document.querySelector('#reserve-shuttle');
const result = document.querySelector('#shuttle-booking-result');
const code = document.querySelector('#shuttle-booking-code');
const back = document.querySelector('#shuttle-notice-link');
const meeting = document.querySelector('#shuttle-meeting');
const meetingLabel = document.querySelector('#shuttle-meeting-point');
const guide = document.querySelector('#open-shuttle-guide');
const guideResult = document.querySelector('#shuttle-guide-result');
const guideSteps = document.querySelector('#shuttle-guide-steps');

back.href = `./site-notice.html?${new URLSearchParams({ site })}`;
let shown;
let reservation;

function showMeeting() {
  const current = currentMeetingPoint(site, shown);
  meeting.hidden = !current;
  meetingLabel.textContent = current ? `当班会合点：${current.label}` : '';
  guide.disabled = false;
  guideResult.textContent = '';
  guideSteps.replaceChildren();
}

function showShift() {
  const current = siteNotice(site);
  shown = current && current.activatedAt === activation ? current : undefined;
  showMeeting();
  if (reservation) return;
  shift.textContent = shown ? `${site} · ${shown.version} · 启用时间 ${shown.activatedAt}`
    : '本站没有可预约的本次值守，请返回现行指引查询。';
  renderBulletin(notice, shown?.markup ?? '');
  reserve.disabled = !shown;
}

reserve.addEventListener('click', () => {
  if (!shown || reservation) return;
  try {
    reservation = reserveShuttle(site, shown);
    result.textContent = `${site} 接驳预约已登记。请向本站值班员出示预约号。`;
    code.querySelector('code').textContent = reservation.id;
    code.hidden = false;
    reserve.disabled = true;
  } catch (error) {
    result.textContent = error.message;
    showShift();
  }
});

guide.addEventListener('click', async () => {
  const selected = currentMeetingPoint(site, shown);
  if (!selected) return;
  const stillSelected = () => {
    const current = currentMeetingPoint(site, shown);
    return current?.point === selected.point && current.announcedAt === selected.announcedAt;
  };
  guide.disabled = true;
  guideResult.textContent = '正在打开步行指引。';
  guideSteps.replaceChildren();
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}shuttle-guides/${selected.point}.json`);
    if (!response.ok) throw new Error('步行指引暂时无法打开。');
    const directions = await response.json();
    if (directions.point !== selected.point || !Array.isArray(directions.steps)) {
      throw new Error('步行指引与本站会合点不符。');
    }
    if (!stillSelected()) return;
    guideSteps.replaceChildren(...directions.steps.map(step => {
      const line = document.createElement('li');
      line.textContent = step;
      return line;
    }));
    guideResult.textContent = '已打开步行指引。';
  } catch (error) {
    if (stillSelected()) guideResult.textContent = error.message;
  } finally {
    if (stillSelected()) guide.disabled = false;
  }
});

window.addEventListener('storage', event => {
  if (event.key === SITE_NOTICES) showShift();
  if (event.key === SHUTTLE_MEETING_POINTS) showMeeting();
});
showShift();
