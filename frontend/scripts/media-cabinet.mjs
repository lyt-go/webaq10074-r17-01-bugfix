import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { readMediaOrder } from '../release-media-store.js';

const route = '/station-media';
const manifestName = 'release-manifest.json';
const maximumFileBytes = 32 * 1024 * 1024;
const maximumFiles = 2048;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const safeName = /^[a-zA-Z0-9_.!@$()+,-]+$/;

function reply(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

function checkedPath(path) {
  const parts = typeof path === 'string' ? path.split('/') : [];
  if (!parts.length || parts.some(part => !safeName.test(part) || part === '.' || part === '..') || /\.map$/i.test(path)) {
    throw new Error('接班介质柜不接收这项公开文件。');
  }
  return path;
}

async function body(request, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > limit) throw new Error('本次写入超过介质柜单文件上限。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

async function replaceFile(location, bytes) {
  const temporary = location + '.' + randomUUID() + '.pending';
  await mkdir(dirname(location), { recursive: true });
  try {
    await writeFile(temporary, bytes, { flag: 'wx' });
    await rename(temporary, location);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function createMediaCabinet(root) {
  const sessions = new Map();
  const siteDirectory = site => join(root, hash(site));
  const recordFile = site => join(siteDirectory(site), 'intake.json');
  const mediaFile = (site, name) => join(siteDirectory(site), 'public', name);

  return async (request, response, url) => {
    if (url.pathname !== route && !url.pathname.startsWith(route + '/')) return false;
    const { method } = request;
    const site = url.searchParams.get('site')?.trim();
    try {
      if (url.pathname === route && method === 'GET' && site) {
        const bytes = await readFile(recordFile(site));
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(bytes);
      } else if (url.pathname === route + '/public' && method === 'GET' && site) {
        const order = readMediaOrder(await readFile(recordFile(site), 'utf8'));
        const filename = checkedPath(url.searchParams.get('path'));
        if (filename !== manifestName && !order.files.some(file => file.path === filename)) {
          reply(response, 404, { message: '现行核交单没有该文件。' });
        } else {
          const bytes = await readFile(mediaFile(site, filename));
          response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
            'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
          response.end(bytes);
        }
      } else if (url.pathname === route + '/writes' && method === 'POST') {
        const order = readMediaOrder((await body(request, 1024 * 1024)).toString('utf8'));
        if (order.formatVersion !== 2 || order.site.length > 80 || order.files.length > maximumFiles) {
          throw new Error('请选择含完整公开清单和站点的核交单。');
        }
        if (sessions.has(order.id) || [...sessions.values()].some(session => session.order.site === order.site)) {
          reply(response, 409, { message: '本站已有介质写入，先完成或停止原写入。' });
          return true;
        }
        const pending = new Map(order.files.map(file => [checkedPath(file.path), file]));
        pending.set(manifestName, { sha256: order.manifestDigest });
        sessions.set(order.id, { order, pending, writing: false });
        reply(response, 201, { id: order.id, total: pending.size });
      } else {
        const writing = /^\/station-media\/writes\/([0-9a-f-]+)$/.exec(url.pathname);
        const session = writing && sessions.get(writing[1]);
        if (!session) {
          reply(response, 404, { message: '找不到介质写入。' });
        } else if (method === 'DELETE') {
          if (session.writing) reply(response, 409, { message: '当前文件尚在写入。' });
          else {
            sessions.delete(session.order.id);
            reply(response, 200, { id: session.order.id });
          }
        } else if (method === 'PUT' && !session.writing) {
          const filename = checkedPath(url.searchParams.get('path'));
          const expected = session.pending.get(filename);
          if (!expected) throw new Error('本次核交单没有该待写文件。');
          session.writing = true;
          try {
            const bytes = await body(request, maximumFileBytes);
            if (hash(bytes) !== expected.sha256 || (expected.bytes !== undefined && bytes.length !== expected.bytes)) {
              throw new Error('实际写入文件与核交单不符。');
            }
            if (!sessions.has(session.order.id)) throw new Error('本次写入已经停止。');
            await replaceFile(mediaFile(session.order.site, filename), bytes);
            session.pending.delete(filename);
            reply(response, 200, { remaining: session.pending.size });
          } finally {
            session.writing = false;
          }
        } else if (method === 'POST' && !session.pending.size && !session.writing) {
          await replaceFile(recordFile(session.order.site), JSON.stringify(session.order));
          sessions.delete(session.order.id);
          reply(response, 200, { id: session.order.id });
        } else {
          reply(response, 409, { message: '柜内本次公开介质尚未写完。' });
        }
      }
    } catch (error) {
      reply(response, error.code === 'ENOENT' ? 404 : 400, {
        message: error.code === 'ENOENT' ? '柜内尚无可核对的公开介质。'
          : error.code ? '本次柜内文件写入或读取失败。' : error.message,
      });
    }
    return true;
  };
}
