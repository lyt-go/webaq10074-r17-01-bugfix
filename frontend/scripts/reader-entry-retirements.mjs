import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// Reader entries can be deactivated while the service keeps running. The
// coordinator tab records the deactivation here, and the service answers 410
// for that alias from then on (new windows never reach the reader page), while
// ordinary bulletins and other entries stay readable.

export function createEntryRetirements(ledgerFile) {
  const ledger = ledgerFile ? resolve(ledgerFile) : undefined;
  const records = new Map();
  let loaded;

  async function load() {
    if (!ledger) return;
    try {
      const value = JSON.parse(await readFile(ledger, 'utf8'));
      if (value?.type !== 'reader-entry-retirements' || !Array.isArray(value.retirements)) return;
      for (const record of value.retirements) add(record, record.deactivatedAt);
    } catch {
      // A missing or unreadable ledger simply means nothing is retired yet.
    }
  }

  function add(record, fallbackTime) {
    if (typeof record?.path !== 'string' || !record.path.startsWith('/')) return false;
    if (records.has(record.path)) return false;
    const deactivatedAt = typeof record.deactivatedAt === 'string' && Number.isFinite(Date.parse(record.deactivatedAt))
      ? record.deactivatedAt : fallbackTime;
    records.set(record.path, {
      path: record.path,
      deactivatedAt,
      ...(typeof record.reason === 'string' && record.reason ? { reason: record.reason.slice(0, 200) } : {}),
    });
    return true;
  }

  async function write() {
    if (!ledger) return;
    const { writeFile } = await import('node:fs/promises');
    await writeFile(ledger, JSON.stringify({
      type: 'reader-entry-retirements', formatVersion: 1, retirements: list(),
    }, null, 2));
  }

  function list() {
    return [...records.values()].sort((first, second) => second.deactivatedAt.localeCompare(first.deactivatedAt));
  }

  async function handle(request, response, url, baseUrl) {
    if (url.pathname !== '/reader-entry-retirements') return false;
    const { method } = request;
    await load();
    try {
      if (method === 'GET') {
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
          .end(JSON.stringify({ type: 'reader-entry-retirements', formatVersion: 1, retirements: list() }));
      } else if (method === 'POST') {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const path = typeof body?.path === 'string' ? body.path : '';
        if (!path.startsWith('/') || path === '/' || path.startsWith('//') || path.length > 300) {
          response.writeHead(400).end(JSON.stringify({ message: '缺少可停用的读者入口地址。' }));
          return true;
        }
        add({ path, reason: body.reason, deactivatedAt: body.deactivatedAt }, new Date().toISOString());
        await write();
        response.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
          .end(JSON.stringify({ path, deactivatedAt: records.get(path).deactivatedAt }));
      } else if (method === 'DELETE') {
        const path = url.searchParams.get('path') ?? '';
        records.delete(path);
        await write();
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
          .end(JSON.stringify({ path }));
      } else {
        response.writeHead(405).end();
      }
    } catch {
      if (!response.headersSent) response.writeHead(400).end(JSON.stringify({ message: '停用登记无法读取。' }));
    }
    return true;
  }

  return {
    load,
    handle,
    list,
    retired(path) {
      return records.get(path);
    },
  };
}
