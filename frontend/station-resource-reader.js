import { PLAN_ATTACHMENTS, resourcePlanFor, resourcePlanPath } from './reader-resource-plan-store.js';

async function readResource(file, signal) {
  const response = await fetch(import.meta.env.BASE_URL + resourcePlanPath(file.name), { signal });
  if (!response.ok) throw new Error('本次说明暂时无法打开。');
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  if (bytes.byteLength !== file.bytes || hash !== file.sha256) throw new Error('说明内容与本站核对的公开文件不符。');
  return new TextDecoder().decode(bytes);
}

export function createStationResourceReader(site) {
  const get = id => document.querySelector('#site-resource-' + id);
  const section = get('plan');
  const choice = get('choice');
  const open = get('open');
  const status = get('status');
  const output = get('text');
  const download = get('download');
  const loaded = new Map();
  let plan;
  let controller;
  let shown;
  let request = 0;

  function resetResult() {
    request++;
    shown = undefined;
    status.textContent = '';
    output.hidden = true;
    output.textContent = '';
    download.disabled = true;
  }

  function load(file) {
    const previous = loaded.get(file.name);
    if (previous) return previous;
    const result = readResource(file, controller.signal);
    loaded.set(file.name, result);
    result.catch(() => {
      if (loaded.get(file.name) === result) loaded.delete(file.name);
    });
    return result;
  }

  async function show() {
    if (!plan) return;
    resetResult();
    const attempt = request;
    const file = plan.files.find(entry => entry.name === choice.value);
    if (!file) return;
    status.textContent = '正在打开现场说明。';
    try {
      const text = await load(file);
      if (request !== attempt) return;
      shown = { title: PLAN_ATTACHMENTS[file.name].title, text };
      output.textContent = text;
      output.hidden = false;
      download.disabled = false;
      status.textContent = `已打开${shown.title}。`;
    } catch (error) {
      if (request === attempt) status.textContent = error.message;
    }
  }

  choice.addEventListener('change', resetResult);
  open.addEventListener('click', show);
  download.addEventListener('click', () => {
    if (!shown) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([shown.text], { type: 'text/plain;charset=utf-8' }));
    link.download = shown.title + '.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  function refresh(notice) {
    const resourcePlan = resourcePlanFor(notice, site);
    const next = resourcePlan?.id === notice?.resourcePlan?.id ? resourcePlan : undefined;
    if (next?.id === plan?.id) return;
    controller?.abort();
    loaded.clear();
    resetResult();
    plan = next;
    section.hidden = !next;
    if (!next) return;
    controller = new AbortController();
    choice.replaceChildren(...plan.files.map(file => new Option(PLAN_ATTACHMENTS[file.name].title, file.name)));
    const preload = plan.files.find(file => file.name === plan.preload);
    if (preload) void load(preload).catch(() => {});
  }

  return { refresh };
}
