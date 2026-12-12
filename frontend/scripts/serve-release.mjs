import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { createEntryRetirements } from './reader-entry-retirements.mjs';
import { createMediaCabinet } from './media-cabinet.mjs';
import { chooseEncoding, compressionRules } from './reader-compression.mjs';
import { readerDeployments, readerPath, scopeReaderAssets } from './reader-deployments.mjs';

const [directory, configFile, portArgument] = process.argv.slice(2);
if (!directory || !configFile) {
  throw new Error('用法：node scripts/serve-release.mjs <公开目录> <读者入口配置> [端口]');
}

const root = await realpath(directory);
const manifest = JSON.parse(await readFile(resolve(root, 'release-manifest.json'), 'utf8'));
const config = JSON.parse(await readFile(configFile, 'utf8'));
const compressionFile = process.env.READER_COMPRESSION_RULES;
const compression = compressionFile ? compressionRules(JSON.parse(await readFile(compressionFile, 'utf8'))) : new Map();
const cabinetPath = process.env.STATION_MEDIA_CABINET;
const cabinet = cabinetPath ? createMediaCabinet(resolve(cabinetPath)) : undefined;
const retirements = createEntryRetirements(process.env.READER_ENTRY_LEDGER);
await retirements.load();
const workbench = new Set(['/public_path', '/compression']);
const types = new Map([['.html','text/html; charset=utf-8'], ['.js','text/javascript; charset=utf-8'],
  ['.css','text/css; charset=utf-8'], ['.json','application/json'], ['.txt','text/plain; charset=utf-8']]);
const files = new Set(manifest.files.map(entry => '/' + entry.path));
const deployments = readerDeployments(config, files, new Set([...workbench, '/station-media']), compression);

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (cabinet && await cabinet(request, response, url)) return;
    if (await retirements.handle(request, response, url)) return;
    const route = deployments.routes.get(url.pathname);
    const legacy = deployments.legacyPath && url.pathname === deployments.legacyPath;
    if (route || legacy) {
      const entry = route?.path ?? deployments.legacyPath;
      if (retirements.retired(entry)) {
        response.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          .end('该读者入口已停用。');
        return;
      }
      const destination = (route?.root ?? '') + readerPath;
      const query = new URLSearchParams(url.search);
      // New windows carry the entry they were served from; an old page keeps
      // its original entry, so it cannot inherit a newly approved one.
      if (url.pathname !== readerPath) query.set('entry', entry);
      response.writeHead(302, { Location: destination + '?' + query.toString(), 'Cache-Control': 'no-store' }).end();
      return;
    }
    const deployment = deployments.scopes.get(url.pathname.split('/')[1]);
    if (deployment && retirements.retired(deployment.path)) {
      response.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        .end('该读者入口已停用。');
      return;
    }
    const requestedPath = deployment ? url.pathname.slice(deployment.root.length) : url.pathname;
    const path = requestedPath === '/' || workbench.has(requestedPath) ? '/index.html' : requestedPath;
    if (!files.has(path) && path !== '/release-manifest.json') {
      response.writeHead(404).end();
      return;
    }
    const actual = await realpath(resolve(root, '.' + path));
    const inside = relative(root, actual);
    if (!inside || isAbsolute(inside) || inside === '..' || inside.startsWith('../') || !(await stat(actual)).isFile()) {
      response.writeHead(404).end();
      return;
    }
    const extension = extname(path);
    const rule = (deployment?.compression ?? compression).get(extension);
    const encoding = chooseEncoding(rule, request.headers['accept-encoding']);
    if (!encoding) {
      response.writeHead(406, { Vary: 'Accept-Encoding', 'Cache-Control': 'no-store' }).end();
      return;
    }
    const original = await readFile(actual);
    const raw = deployment && path === readerPath
      ? Buffer.from(scopeReaderAssets(original.toString('utf8'), deployment)) : original;
    const bytes = encoding === 'identity' ? raw : await rule.encode(raw, rule.level);
    const headers = {
      'Content-Type': types.get(extension) ?? 'application/octet-stream',
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
    };
    if (rule) headers.Vary = 'Accept-Encoding';
    if (encoding !== 'identity') headers['Content-Encoding'] = encoding;
    response.writeHead(200, headers).end(request.method === 'HEAD' ? undefined : bytes);
  } catch {
    response.writeHead(404).end();
  }
});

server.listen(Number(portArgument ?? 5819), '127.0.0.1', () => {
  for (const path of deployments.legacyPath ? [deployments.legacyPath] : deployments.routes.keys()) {
    console.log(`公开读者入口 http://127.0.0.1:${server.address().port}${path}`);
  }
});
