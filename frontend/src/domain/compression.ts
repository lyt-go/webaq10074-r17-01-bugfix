import type { EntryRow } from '@/data/types'

export const MODULE = 'compression'
export const ENTITY = '压缩配置'
export const NAME = '压缩配置'
export const OPERATION_TERM = "确认压缩"
export const FIELDS = ["资源类型", "压缩方式", "压缩参数", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["资源类型", "压缩方式", "压缩参数"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认压缩": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_RESOURCE_TYPES = ['JavaScript', 'CSS', 'HTML', 'JSON', 'SVG', '字体文件', '图片', '视频', '文本', 'XML']
const VALID_COMPRESSION_METHODS = ['Gzip', 'Brotli', 'Zstd', 'Deflate', '无压缩', 'LZ4']
const COMPRESSION_LEVEL_RE = /^(最优压缩|快速压缩|平衡|级别\d+|默认)$/

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['资源类型']?.trim() && !VALID_RESOURCE_TYPES.includes(values['资源类型'].trim())) errors.push(`资源类型必须为：${VALID_RESOURCE_TYPES.join('、')}`)
  if (values['压缩方式']?.trim() && !VALID_COMPRESSION_METHODS.includes(values['压缩方式'].trim())) errors.push(`压缩方式必须为：${VALID_COMPRESSION_METHODS.join('、')}`)
  if (values['压缩参数']?.trim() && !COMPRESSION_LEVEL_RE.test(values['压缩参数'].trim())) errors.push('压缩参数需为例如"最优压缩"、"级别6"、"默认"等格式')
  if (values['资源类型']?.trim() && values['压缩方式']?.trim() === '无压缩') {
    const compressible = ['JavaScript', 'CSS', 'HTML', 'JSON', 'SVG', '文本', 'XML']
    if (compressible.includes(values['资源类型'].trim())) errors.push(`${values['资源类型'].trim()}类型建议开启压缩，不建议设为"无压缩"`)
  }
  if (values['稿件标识']?.trim() && !/^CMPR-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 CMPR-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const typeDist: Record<string, number> = {}; for (const r of rows) { typeDist[String(r['资源类型'] ?? '未知')] = (typeDist[String(r['资源类型'] ?? '未知')] || 0) + 1 }
  const methodDist: Record<string, number> = {}; for (const r of rows) { methodDist[String(r['压缩方式'] ?? '未知')] = (methodDist[String(r['压缩方式'] ?? '未知')] || 0) + 1 }
  const noCompression = rows.filter(r => String(r['压缩方式'] ?? '') === '无压缩').length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, typeDist, methodDist, noCompressionCount: noCompression }
}

// 按资源类型统计
export function compressionByType(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['资源类型'] ?? '未知')] = (d[String(r['资源类型'] ?? '未知')] || 0) + 1 } return d
}

// 按压缩方式统计
export function compressionByMethod(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['压缩方式'] ?? '未知')] = (d[String(r['压缩方式'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function compressionByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取未压缩的类型
export function uncompressedTypes(rows: EntryRow[]): string[] {
  return [...new Set(rows.filter(r => String(r['压缩方式'] ?? '') === '无压缩').map(r => String(r['资源类型'] ?? '')))]
}

// 按资源类型和压缩方式交叉分析
export function compressionCrossAnalysis(rows: EntryRow[]): { type: string; method: string; count: number }[] {
  const map = new Map<string, number>()
  for (const r of rows) { const key = `${r['资源类型'] ?? '未知'}|${r['压缩方式'] ?? '未知'}`; map.set(key, (map.get(key) || 0) + 1) }
  return [...map.entries()].map(([key, count]) => { const [type, method] = key.split('|'); return { type, method, count } })
}

// 压缩效率评估
export function compressionEfficiencyScore(rows: EntryRow[]): { score: number; level: string; brotliRatio: string; gzipRatio: string; uncompressed: number } {
  const brotli = rows.filter(r => String(r['压缩方式'] ?? '') === 'Brotli').length
  const gzip = rows.filter(r => String(r['压缩方式'] ?? '') === 'Gzip').length
  const uncompressed = rows.filter(r => String(r['压缩方式'] ?? '') === '无压缩').length
  const total = rows.length
  let score = 50
  if (total > 0) score += Math.round((brotli / total) * 30) + Math.round((gzip / total) * 20) - Math.round((uncompressed / total) * 30)
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '优秀' : score >= 60 ? '良好' : score >= 40 ? '一般' : '需优化'
  return { score, level, brotliRatio: total > 0 ? ((brotli / total) * 100).toFixed(1) + '%' : '0%', gzipRatio: total > 0 ? ((gzip / total) * 100).toFixed(1) + '%' : '0%', uncompressed }
}

// 跨模块：检查资源类型的压缩配置是否覆盖了预载资源类型
export function checkCompressionAgainstPreload(resourceType: string, preloadRows: EntryRow[]): boolean {
  const preloadTypes = ['JavaScript', 'CSS', 'HTML', 'JSON', 'SVG', '字体文件']
  if (!preloadTypes.includes(resourceType)) return false
  const resourceExts: Record<string, string> = { 'JavaScript': '.js', 'CSS': '.css', 'HTML': '.html', 'JSON': '.json', 'SVG': '.svg' }
  const ext = resourceExts[resourceType]
  if (!ext) return false
  return preloadRows.some(r => String(r['预载资源'] ?? '').endsWith(ext))
}

// 获取建议压缩但未配置的类型
export function recommendCompression(rows: EntryRow[]): string[] {
  const uncompressed = new Set(uncompressedTypes(rows))
  const compressible = ['JavaScript', 'CSS', 'HTML', 'JSON', 'SVG', '文本', 'XML']
  return compressible.filter(t => uncompressed.has(t))
}

// 跨模块：检查压缩资源类型是否覆盖了资源清单中的资源
export function checkCompressionResourceCoverage(sourceRows: EntryRow[], compressionRows: EntryRow[]): { totalResources: number; covered: number; uncovered: number; coverageRate: string } {
  const extType: Record<string, string> = { 'js': 'JavaScript', 'css': 'CSS', 'html': 'HTML', 'json': 'JSON', 'svg': 'SVG', 'woff': '字体文件', 'woff2': '字体文件' }
  const compressedTypes = new Set(compressionRows.filter(r => String(r['压缩方式'] ?? '') !== '无压缩').map(r => String(r['资源类型'] ?? '')))
  let covered = 0
  for (const r of sourceRows) {
    const ext = (String(r['资源路径'] ?? '').split('.').pop() || '').toLowerCase()
    const type = extType[ext]
    if (type && compressedTypes.has(type)) covered++
  }
  const total = sourceRows.filter(r => Object.keys(extType).includes((String(r['资源路径'] ?? '').split('.').pop() || '').toLowerCase())).length
  return { totalResources: total, covered, uncovered: total - covered, coverageRate: total > 0 ? ((covered / total) * 100).toFixed(1) + '%' : '0%' }
}

// 按经手编辑和压缩方式交叉分析
export function compressionEditorCrossAnalysis(rows: EntryRow[]): { editor: string; brotliCount: number; gzipCount: number; noCompression: number }[] {
  const map = new Map<string, { brotliCount: number; gzipCount: number; noCompression: number }>()
  for (const r of rows) {
    const editor = String(r['经手编辑'] ?? '未知'); const m = map.get(editor) || { brotliCount: 0, gzipCount: 0, noCompression: 0 }
    const method = String(r['压缩方式'] ?? '')
    if (method === 'Brotli') m.brotliCount++; else if (method === 'Gzip') m.gzipCount++; else if (method === '无压缩') m.noCompression++
    map.set(editor, m)
  }
  return [...map.entries()].map(([editor, v]) => ({ editor, ...v }))
}