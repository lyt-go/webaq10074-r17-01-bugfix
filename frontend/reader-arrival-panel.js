// Rendering for the reader arrival panel. Kept apart from the arrival logic so
// that a plain bulletin view never downloads any arrival code.
const RECHECK = '这份邀请所对应的原入口已经停用，正在核对正式资格；请等待本站复核结果。';

const html = `<section id="reader-arrival" hidden>
  <h2>领取到访凭据</h2>
  <p id="reader-arrival-window"></p>
  <article id="reader-arrival-directions" aria-label="到访说明"></article>
  <button id="reader-arrival-issue" type="button" disabled>确认此次到访</button>
  <output id="reader-arrival-result" role="status"></output>
  <button id="reader-arrival-download" type="button" disabled>下载到访凭据</button>
  <p id="reader-arrival-admission"></p>
  <button id="reader-arrival-lookup" type="button">取回原办理</button>
  <nav id="reader-arrival-lookups" aria-label="新核准入口"></nav>
</section>`;

export function mountArrivalPanel() {
  const template = document.createElement('template');
  template.innerHTML = html;
  const section = template.content.firstElementChild;
  document.querySelector('main').append(section);
  return {
    panel: section,
    details: section.querySelector('#reader-arrival-window'),
    instructions: section.querySelector('#reader-arrival-directions'),
    issue: section.querySelector('#reader-arrival-issue'),
    status: section.querySelector('#reader-arrival-result'),
    download: section.querySelector('#reader-arrival-download'),
    admission: section.querySelector('#reader-arrival-admission'),
    lookups: section.querySelector('#reader-arrival-lookups'),
    lookup: section.querySelector('#reader-arrival-lookup'),
    recheck: RECHECK,
  };
}
