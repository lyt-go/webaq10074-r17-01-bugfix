import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);
const resourceTypes = new Map([
  ['JavaScript', '.js'], ['CSS', '.css'], ['HTML', '.html'], ['JSON', '.json'],
  ['SVG', '.svg'], ['文本', '.txt'], ['XML', '.xml'],
]);
const codecs = new Map([
  ['Brotli', { name: 'br', maxLevel: 11, encode: (bytes, level) => compressBrotli(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: level },
  }) }],
  ['Gzip', { name: 'gzip', maxLevel: 9, encode: (bytes, level) => compressGzip(bytes, { level }) }],
]);

export function compressionRules(table) {
  if (!Array.isArray(table?.compression)) throw new Error('需要工作台下载的压缩配置台账。');
  const rules = new Map();
  for (const row of table.compression) {
    if (row?.status !== '已确认') continue;
    const codec = codecs.get(row['压缩方式']);
    const extension = resourceTypes.get(row['资源类型']);
    if (row['压缩方式'] === '无压缩') continue;
    const level = Number(/^级别(\d+)$/.exec(row['压缩参数'])?.[1]);
    if (!codec || !extension || !Number.isInteger(level) || level > codec.maxLevel) {
      throw new Error(`未支持的已确认压缩规则：${row['稿件标识'] ?? '未标号'}。`);
    }
    if (rules.has(extension)) throw new Error(`同一资源类型存在多条已确认压缩规则：${row['资源类型']}。`);
    rules.set(extension, { ...codec, level });
  }
  return rules;
}

function acceptedCodings(header) {
  if (header === undefined) return new Map([['*', 1]]);
  const codings = new Map();
  for (const part of header.toLowerCase().split(',')) {
    const match = /^\s*([a-z0-9*_-]+)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)\s*)?$/.exec(part);
    if (match) codings.set(match[1], Math.max(codings.get(match[1]) ?? 0, Number(match[2] ?? 1)));
  }
  return codings;
}

export function chooseEncoding(rule, header) {
  const accepted = acceptedCodings(header);
  const decode = rule && (accepted.get(rule.name) ?? accepted.get('*') ?? 0);
  const identity = accepted.get('identity') ?? (accepted.get('*') === 0 ? 0 : 1);
  if (decode > 0 && decode >= identity) return rule.name;
  return identity > 0 ? 'identity' : undefined;
}
