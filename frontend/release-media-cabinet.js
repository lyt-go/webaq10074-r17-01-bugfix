const cabinet = '/station-media';

async function cabinetRequest(path, options) {
  const response = await fetch(cabinet + path, options);
  if (!response.ok) {
    throw new Error((await response.json().catch(() => null))?.message ?? '无法访问本站接班介质柜。');
  }
  return response;
}

export function fetchCabinetOrder(site) {
  return cabinetRequest('?' + new URLSearchParams({ site })).then(response => response.text());
}

export async function fetchCabinetPublic(site, path) {
  const response = await cabinetRequest('/public?' + new URLSearchParams({ site, path }));
  return response.arrayBuffer();
}

export async function fetchCabinetDirectory(order) {
  const names = ['release-manifest.json', ...order.files.map(file => file.path)];
  const files = [];
  for (const path of names) {
    const response = await cabinetRequest('/public?' + new URLSearchParams({ site: order.site, path }));
    const file = new File([await response.blob()], path.split('/').pop());
    Object.defineProperty(file, 'webkitRelativePath', { value: 'cabinet/' + path });
    files.push(file);
  }
  return files;
}

export async function writeCabinetDirectory(files, order, signal, progress) {
  const response = await cabinetRequest('/writes', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order) });
  const { id } = await response.json();
  const session = '/writes/' + encodeURIComponent(id);
  try {
    const manifest = files.find(file => file.webkitRelativePath.split('/').length === 2 &&
      file.name === 'release-manifest.json');
    const entries = [...files.filter(file => file !== manifest),
      manifest].filter(Boolean);
    for (const [index, file] of entries.entries()) {
      signal.throwIfAborted();
      const path = file.webkitRelativePath.split('/').slice(1).join('/');
      await cabinetRequest(session + '?' + new URLSearchParams({ path }), { method: 'PUT', body: file });
      progress(index + 1, entries.length);
    }
    signal.throwIfAborted();
    await cabinetRequest(session, { method: 'POST' });
  } catch (error) {
    await cabinetRequest(session, { method: 'DELETE' }).catch(() => {});
    throw error;
  }
}
