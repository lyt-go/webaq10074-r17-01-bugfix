import { publicAlias, scopedReaderPath } from '../route-commitment.js';
import { compressionRules } from './reader-compression.mjs';

export const readerPath = '/release-notice.html';

function validRoute(record, files, reserved) {
  return publicAlias(record?.path) && record.destination === readerPath && files.has(readerPath) &&
    !files.has(record.path) && !reserved.has(record.path) && !record.path.startsWith('/assets/');
}

export function readerDeployments(config, files, reserved, compression) {
  if (config?.type !== 'public-reader-deployment') {
    throw new Error('请选择正式读者入口配置。');
  }
  if (config.formatVersion === 1 && validRoute(config, files, reserved)) {
    return { legacyPath: config.path, routes: new Map(), scopes: new Map() };
  }
  if (config.formatVersion !== 2 || !Array.isArray(config.routes) || config.routes.length === 0) {
    throw new Error('入口配置必须指向正式读者页，并使用未被公开制品占用的本站地址。');
  }

  const scopes = new Map();
  const routes = new Map();
  const reservedScopes = new Set([...files, ...reserved].map(path => path.split('/')[1]));
  for (const row of config.routes) {
    if (!validRoute(row, files, reserved)) throw new Error('每个入口都应指向正式读者简报。');
    const [, scope] = row.path.split('/');
    const destination = scopedReaderPath(row.path);
    if (!destination || destination === row.path || reservedScopes.has(scope) || scopes.has(scope)) {
      throw new Error('为每个读者入口选择一个独立一级目录，例如 /north/arrival。');
    }
    const policy = row.compression === undefined ? compression : compressionRules({ compression: row.compression });
    const deployment = { root: `/${scope}`, path: row.path, compression: policy };
    scopes.set(scope, deployment);
    routes.set(row.path, deployment);
  }
  return { legacyPath: undefined, routes, scopes };
}

export function scopeReaderAssets(html, deployment) {
  return html.replace(/((?:src|href)=["'])\/assets\//g, `$1${deployment.root}/assets/`);
}
