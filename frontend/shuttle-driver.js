import { acceptDriverOrder, createBoardingReceipt, readDriverOrder } from './shuttle-driver-handoff.js';
import { downloadJSON } from './json-download.js';
import { meetingPoints } from './shuttle-meeting-store.js';

const input = document.querySelector('#driver-order');
const vehicle = document.querySelector('#driver-vehicle');
const result = document.querySelector('#driver-result');
const riders = document.querySelector('#driver-riders');
const boarding = document.querySelector('#driver-board');
const boardingCode = document.querySelector('#driver-boarding-code');

input.addEventListener('change', () => {
  result.textContent = '';
  riders.replaceChildren();
  boarding.hidden = true;
});

document.querySelector('#driver-accept').addEventListener('submit', async event => {
  event.preventDefault();
  const file = input.files[0];
  if (!file) return;
  try {
    const order = readDriverOrder(await file.text());
    if (input.files[0] !== file) return;
    const receipt = acceptDriverOrder(order, vehicle.value);
    riders.replaceChildren(...receipt.riders.map(code => {
      const row = document.createElement('li');
      row.textContent = code;
      return row;
    }));
    if (order.seats) {
      boardingCode.replaceChildren(...order.riders.map(code => new Option(code, code)));
      boarding.hidden = false;
    }
    downloadJSON(receipt, `driver-ack-${order.id}.json`);
    const point = order.meetingPoint ? ` 会合点 ${meetingPoints[order.meetingPoint]}。` : '';
    result.textContent = `${order.site} ${order.vehicle} 已确认 ${order.riders.length} 项搭乘。${point}`;
  } catch (error) {
    if (input.files[0] === file) result.textContent = error.message;
  }
});

boarding.addEventListener('submit', async event => {
  event.preventDefault();
  const file = input.files[0];
  if (!file) return;
  try {
    const order = readDriverOrder(await file.text());
    if (input.files[0] !== file) return;
    const receipt = createBoardingReceipt(order, vehicle.value, boardingCode.value);
    downloadJSON(receipt, `shuttle-boarding-${order.id}-${receipt.boardingId}.json`);
    result.textContent = `已登记 ${receipt.vehicle} 实际登车号 ${receipt.boardingId}。`;
  } catch (error) {
    if (input.files[0] === file) result.textContent = error.message;
  }
});
