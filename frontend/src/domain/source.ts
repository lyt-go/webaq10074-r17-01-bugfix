import type { EntryRow } from '@/data/types'

export const MODULE = 'source'
export const ENTITY = '资源清单'
export const NAME = '资源清单'
export const OPERATION_TERM = "确认清单"
export const FIELDS = ["资源路径", "哈希指纹", "加载顺序", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["资源路径", "哈希指纹", "加载顺序"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认清单": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const PATH_RE = /^\/[a-zA-Z0-9_\-\/\.]+$/
const HASH_RE = /^[a-fA-F0-9]{32,128}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const VALID_EXTENSIONS = ['.js', '.css', '.html', '.json', '.svg', '.png', '.jpg', '.woff', '.woff2', '.map', '.ico']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['资源路径']?.trim() && !PATH_RE.test(values['资源路径'].trim())) errors.push('资源路径需以 / 开头')
  if (values['哈希指纹']?.trim() && !HASH_RE.test(values['哈希指纹'].trim())) errors.push('哈希指纹需为32-128位十六进制字符串')
  if (values['加载顺序']?.trim() && isNaN(Number(values['加载顺序'].trim()))) errors.push('加载顺序需为数字')
  if (values['稿件标识']?.trim() && !/^SRCE-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 SRCE-XXXX')
  if (values['登记日期']?.trim() && !DATE_RE.test(values['登记日期'].trim())) errors.push('登记日期需符合 YYYY-MM-DD 格式')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const typeDist: Record<string, number> = {}
  for (const r of rows) { const ext = String(r['资源路径'] ?? '').split('.').pop() || '未知'; typeDist[ext] = (typeDist[ext] || 0) + 1 }
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, fileTypeDist: typeDist }
}

// 按资源类型统计
export function sourcesByType(rows: EntryRow[]): Record<string, number> {
  const dist: Record<string, number> = {}; for (const r of rows) { const ext = String(r['资源路径'] ?? '').split('.').pop() || '未知'; dist[ext] = (dist[ext] || 0) + 1 } return dist
}

// 按加载顺序统计
export function sourcesByLoadOrder(rows: EntryRow[]): { order: string; count: number }[] {
  const dist = new Map<string, number>()
  for (const r of rows) { const o = String(r['加载顺序'] ?? '未知'); dist.set(o, (dist.get(o) || 0) + 1) }
  return [...dist.entries()].map(([order, count]) => ({ order, count })).sort((a, b) => a.order.localeCompare(b.order))
}

// 按经手编辑统计
export function sourcesByEditor(rows: EntryRow[]): Record<string, number> {
  const dist: Record<string, number> = {}; for (const r of rows) { dist[String(r['经手编辑'] ?? '未知')] = (dist[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return dist
}

// 检查哈希指纹重复
export function findDuplicateHashes(rows: EntryRow[]): string[] {
  const seen = new Map<string, number>(); const dupes: string[] = []
  for (const row of rows) { const h = String(row['哈希指纹'] ?? ''); const cnt = (seen.get(h) || 0) + 1; seen.set(h, cnt); if (cnt === 2) dupes.push(h) }
  return dupes
}

// 按文件类型描述统计
export function sourcesByFileTypeDescription(rows: EntryRow[]): { type: string; description: string; count: number }[] {
  const typeDesc: Record<string, string> = { 'js': 'JavaScript脚本', 'css': 'CSS样式', 'html': 'HTML入口', 'json': 'JSON配置', 'svg': '矢量图', 'png': '位图', 'jpg': '位图', 'woff': '字体', 'woff2': '字体', 'map': 'SourceMap', 'ico': '图标' }
  const cnt = new Map<string, number>(); for (const r of rows) { const ext = String(r['资源路径'] ?? '').split('.').pop() || '未知'; cnt.set(ext, (cnt.get(ext) || 0) + 1) }
  return [...cnt.entries()].map(([type, count]) => ({ type, description: typeDesc[type] || '未知类型', count }))
}

// 按日期统计资源数量
export function sourcesByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 跨模块：检查资源是否在CDN分发中有对应记录
export function checkSourceInCdn(sourcePath: string, cdnRows: EntryRow[]): boolean {
  return cdnRows.some(r => String(r['源路径'] ?? '').includes(sourcePath) || sourcePath.includes(String(r['源路径'] ?? '')))
}

// 跨模块：检查资源是否在完整性校验中有记录
export function checkSourceIntegrity(sourcePath: string, integrityRows: EntryRow[]): { checked: boolean; result: string } {
  const match = integrityRows.find(r => String(r['校验对象'] ?? '') === sourcePath || sourcePath.includes(String(r['校验对象'] ?? '')))
  if (!match) return { checked: false, result: '未校验' }
  return { checked: true, result: String(match['校验结果'] ?? '未知') }
}

// 检查资源扩展名是否合法
export function validateResourceExtension(path: string): { valid: boolean; ext: string; known: boolean } {
  const ext = '.' + (path.split('.').pop() || '')
  return { valid: VALID_EXTENSIONS.includes(ext), ext, known: VALID_EXTENSIONS.includes(ext) }
}

// 跨模块：检查资源是否有预载清单中的对应
export function checkSourceHasPreload(sourcePath: string, preloadRows: EntryRow[]): { hasPreload: boolean; phases: string[]; priorities: string[] } {
  const matches = preloadRows.filter(r => String(r['预载资源'] ?? '').includes(sourcePath) || sourcePath.includes(String(r['预载资源'] ?? '')))
  return { hasPreload: matches.length > 0, phases: [...new Set(matches.map(r => String(r['加载阶段'] ?? '')))], priorities: [...new Set(matches.map(r => String(r['优先级'] ?? '')))] }
}

// 跨模块：检查资源是否在兜底配置中有保护
export function checkSourceHasFallback(sourcePath: string, fallbackRows: EntryRow[]): { hasFallback: boolean; conditions: string[] } {
  const matches = fallbackRows.filter(r => String(r['原始资源'] ?? '').includes(sourcePath) || sourcePath.includes(String(r['原始资源'] ?? '')))
  return { hasFallback: matches.length > 0, conditions: [...new Set(matches.map(r => String(r['切换条件'] ?? '')))] }
}

// 跨模块：检查资源是否在压缩配置中
export function checkSourceHasCompression(sourcePath: string, compressionRows: EntryRow[]): { hasCompression: boolean; methods: string[] } {
  const ext = sourcePath.split('.').pop() || ''
  const typeMap: Record<string, string> = { 'js': 'JavaScript', 'css': 'CSS', 'html': 'HTML', 'json': 'JSON', 'svg': 'SVG', 'woff': '字体文件', 'woff2': '字体文件', 'png': '图片', 'jpg': '图片' }
  const resourceType = typeMap[ext] || '未知'
  const matches = compressionRows.filter(r => String(r['资源类型'] ?? '') === resourceType)
  return { hasCompression: matches.length > 0, methods: [...new Set(matches.map(r => String(r['压缩方式'] ?? '')))] }
}

// 资源清单完整性评估
export function sourceCompletenessScore(rows: EntryRow[]): { score: number; level: string; withHashes: number; withoutHashes: number; totalTypes: number } {
  const withHashes = rows.filter(r => String(r['哈希指纹'] ?? '').length >= 32).length
  const typeSet = new Set(rows.map(r => String(r['资源路径'] ?? '').split('.').pop() || '未知'))
  let score = 50
  if (rows.length > 0) score += Math.round((withHashes / rows.length) * 30) + (typeSet.size >= 3 ? 20 : typeSet.size * 5)
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '完整' : score >= 60 ? '良好' : score >= 40 ? '不足' : '严重缺失'
  return { score, level, withHashes, withoutHashes: rows.length - withHashes, totalTypes: typeSet.size }
}