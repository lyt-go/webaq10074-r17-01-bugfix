import { ATTACHMENTS } from './reader-attachment.js';
import { GUIDE_TOPICS, readGuideCatalog } from './reader-guides.js';
import { sameShift } from './shuttle-store.js';

const TYPE = 'site-public-field-guide-packet';
const ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const SHIFT_FIELDS = ['site', 'version', 'buildId', 'publishedAt', 'receivedAt', 'activatedAt'];

export function makeFieldPacket(shift, guides, resources) {
  return {
    type: TYPE, formatVersion: 1, id: crypto.randomUUID(),
    shift: Object.fromEntries(SHIFT_FIELDS.map(field => [field, shift[field]])),
    entries: guides.map((guide, index) => ({ guide, text: resources[index].text })),
  };
}

export function readFieldPacket(text) {
  const packet = JSON.parse(text);
  const numTopics = Object.keys(GUIDE_TOPICS).length;
  if (packet?.type !== TYPE || packet.formatVersion !== 1 || !ID.test(packet.id ?? '')
      || !Array.isArray(packet.entries) || !packet.entries.length || packet.entries.length > numTopics
      || !packet.shift || !SHIFT_FIELDS.every(field => typeof packet.shift[field] === 'string')
      || !['publishedAt', 'receivedAt', 'activatedAt'].every(field => Number.isFinite(Date.parse(packet.shift[field])))) {
    throw new Error('请选择站点值班员签出的正式导引包。');
  }
  const guides = readGuideCatalog(JSON.stringify({
    type: 'public-reader-guides', formatVersion: 1, guides: packet.entries.map(item => item?.guide),
  }));
  if (new Set(guides.map(guide => guide.topic)).size !== guides.length
      || guides.some(guide => ['site', 'version', 'buildId', 'publishedAt'].some(field => guide[field] !== packet.shift[field]))
      || packet.entries.some(item => typeof item.text !== 'string' || !item.text.trim() || item.text.length > 256 * 1024)) {
    throw new Error('导引包的班次或公开内容不完整。');
  }
  return { id: packet.id, shift: Object.fromEntries(SHIFT_FIELDS.map(field => [field, packet.shift[field]])),
    entries: packet.entries.map(({ text: body }, index) => ({ guide: guides[index], text: body })) };
}

export function makeFieldPrint(packet, entry) {
  const title = ATTACHMENTS[entry.guide.topic].title;
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.textContent = `${packet.shift.site} · ${title}`;
  const published = document.createElement('p');
  published.textContent = `发布版本 ${packet.shift.version} · ${packet.shift.publishedAt}`;
  const body = document.createElement('pre');
  for (const line of entry.text.trimEnd().split(/\r?\n/)) body.append(line, document.createElement('br'));
  main.append(heading, published, body);
  if (packet.cabinet) {
    const number = document.createElement('p');
    number.textContent = `纸件编号 ${packet.id}`;
    main.append(number);
  }
  const contents = ['<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>本站正式导引</title>',
    main.outerHTML, '</html>'];
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob(contents, { type: 'text/html;charset=utf-8' }));
  link.href = url;
  link.download = `field-guide-${packet.id}-${entry.guide.topic}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function prepareFieldSlip(packet, entry, active) {
  if (!sameShift(active, packet.shift)) throw new Error('这份导引包不对应本站当前值守。');
  return { type: 'reader-guide-slip', formatVersion: 1, id: crypto.randomUUID(), guideId: entry.guide.id };
}
