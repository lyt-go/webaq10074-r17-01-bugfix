const READER_PATH = 'release-notice.html';

function readerDocument(html) {
  return new DOMParser().parseFromString(html, 'text/html');
}

function readerAssets(document, readerUrl) {
  return [...document.querySelectorAll(
    'script[type="module"][src], link[rel="modulepreload"][href], link[rel="stylesheet"][href]',
  )].map(element => new URL(element.getAttribute('src') ?? element.getAttribute('href'), readerUrl));
}

async function readerFiles(publication) {
  const html = publication.files.get(READER_PATH);
  if (!html) return new Map();
  const root = new URL(READER_PATH, 'https://release.invalid/');
  const paths = new Set([READER_PATH]);
  for (const asset of readerAssets(readerDocument(await html.text()), root)) {
    if (asset.origin === root.origin) paths.add(decodeURIComponent(asset.pathname.slice(1)));
  }
  return new Map(publication.manifest.files.filter(entry => paths.has(entry.path))
    .map(entry => [entry.path, entry.sha256]));
}

export async function compareReader(reference, candidate) {
  const [previous, next] = await Promise.all([readerFiles(reference), readerFiles(candidate)]);
  return [...new Set([...previous.keys(), ...next.keys()])].sort().flatMap(path => {
    if (!previous.has(path)) return [{ path, change: '新增' }];
    if (!next.has(path)) return [{ path, change: '移除' }];
    return previous.get(path) === next.get(path) ? [] : [{ path, change: '更新' }];
  });
}

async function checkedResponse(url, expected) {
  if (!expected) throw new Error('所选公开目录没有对应的读者入口文件。');
  const response = await fetch(url, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('候选部署缺少读者入口文件。');
  const data = await response.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', data);
  const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  if (data.byteLength !== expected.bytes || digest !== expected.sha256) {
    throw new Error('本站读者页与所选公开目录不一致。');
  }
  return data;
}

function openReader(preview, url) {
  const frame = document.createElement('iframe');
  frame.title = '候选公开读者页';
  frame.width = '100%';
  frame.height = '260';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      frame.remove();
      reject(new Error('未收到完整读者页，可以重新补验。'));
    }, 5000);
    frame.addEventListener('load', () => {
      clearTimeout(timer);
      try {
        const reader = frame.contentDocument;
        const timings = frame.contentWindow?.performance.getEntriesByType('resource') ?? [];
        const entry = reader?.querySelector('script[type="module"][src]');
        const entryUrl = entry && new URL(entry.getAttribute('src'), url).href;
        const scriptLoaded = timings.some(item => item.name === entryUrl && item.responseEnd > 0 &&
          (item.responseStatus === undefined || item.responseStatus === 200));
        if (!scriptLoaded || !reader?.querySelector('#reader-state')?.textContent.trim() ||
          !reader.querySelector('#reader-notice')) {
          throw new Error('读者页未实际启动，不能完成补验。');
        }
        resolve();
      } catch {
        frame.remove();
        reject(new Error('读者页未实际启动，不能完成补验。'));
      }
    }, { once: true });
    frame.src = url.href;
    preview.replaceChildren(frame);
  });
}

export async function recheckReader(candidate, address, preview) {
  const url = new URL(address, location.href);
  if (url.origin !== location.origin || url.username || url.password ||
    !url.pathname.endsWith(`/${READER_PATH}`)) {
    throw new Error('请输入本站的候选读者页地址。');
  }
  const entries = new Map(candidate.manifest.files.map(entry => [entry.path, entry]));
  const html = await checkedResponse(url, entries.get(READER_PATH));
  const reader = readerDocument(new TextDecoder().decode(html));
  const assets = readerAssets(reader, url);
  const directory = new URL('.', url).pathname;
  if (!reader.querySelector('script[type="module"][src]')) {
    throw new Error('候选公开目录中没有读者入口脚本。');
  }
  await Promise.all(assets.map(asset => {
    if (asset.origin !== url.origin) throw new Error('读者入口引用了本站以外的资源。');
    const path = decodeURIComponent(asset.pathname);
    const fromRoot = path.replace(/^\//, '');
    const fromDirectory = path.startsWith(directory) && path.slice(directory.length);
    return checkedResponse(asset, entries.get(fromDirectory) ?? entries.get(fromRoot));
  }));
  await openReader(preview, url);
}

