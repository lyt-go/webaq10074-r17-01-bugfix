import { SourceMapConsumer } from 'source-map-js';

export async function readReleaseDirectory(selection, kind) {
  const publicDirectory = kind === 'public';
  const manifestName = publicDirectory ? 'release-manifest.json' : 'support-manifest.json';
  const files = new Map(Array.from(selection, file => [file.webkitRelativePath.split('/').slice(1).join('/'), file]));
  const manifestFile = files.get(manifestName);
  if (!manifestFile) throw new Error('目录缺少对应清单。');
  const manifest = JSON.parse(await manifestFile.text());
  if (!manifest || !Array.isArray(manifest.files) || !/^[\da-f]{64}$/.test(manifest.buildId)
      || !/^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][\da-z.-]+)?$/i.test(manifest.version)) {
    throw new Error('清单没有有效的版本、构建编号或文件项目。');
  }
  files.delete(manifestName);
  if (files.size !== manifest.files.length || new Set(manifest.files.map(entry => entry.path)).size !== manifest.files.length) {
    throw new Error('目录文件和清单数量不同。');
  }
  for (const entry of manifest.files) {
    const file = files.get(entry.path);
    if (!file || file.size !== entry.bytes || await sha256(file) !== entry.sha256) {
      throw new Error('目录文件与清单校验值不同。');
    }
    if (publicDirectory && (/\.map$/i.test(entry.path) ||
        (/\.js$/i.test(entry.path) && /^\s*\/\/[#@]\s*sourceMappingURL\s*=/m.test(await file.text())))) {
      throw new Error('公开件含调试映射，无法签发。');
    }
    if (!publicDirectory && !entry.path.endsWith('.map')) throw new Error('调试目录含非映射文件。');
  }
  return { manifest, files };
}

async function sha256(file) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function locateFrame(publication, diagnostics, script, line, column) {
  if (!publication || !diagnostics || publication.manifest.buildId !== diagnostics.manifest.buildId
      || publication.manifest.version !== diagnostics.manifest.version) {
    throw new Error('请先选择同一构建的公开目录和调试目录。');
  }
  const mapFile = diagnostics.files.get(`${script}.map`);
  if (!publication.files.has(script) || !mapFile) throw new Error('所选脚本暂无调试映射。');
  try {
    const map = new SourceMapConsumer(JSON.parse(await mapFile.text()));
    const { source, line: originalLine, column: originalColumn } = map.originalPositionFor({ line, column });
    return source ? { source, line: originalLine, column: originalColumn } : null;
  } catch {
    throw new Error('无法读取该脚本的调试映射。');
  }
}

export function formatPosition(position) {
  return position ? `${position.source}:${position.line}:${position.column}` : '该位置没有源码记录。';
}
