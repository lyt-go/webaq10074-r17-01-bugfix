import type { EntryRow } from '@/data/types'

export const MODULE = 'integrity'
export const ENTITY = '完整性校验'
export const NAME = '完整性校验'
export const OPERATION_TERM = "校验完整"
export const FIELDS = ["校验对象", "校验算法", "校验结果", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["校验对象", "校验算法", "校验结果"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"校验完整": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_ALGOS = ['SHA-256', 'SHA-384', 'SHA-512', 'MD5', 'CRC32', 'Adler-32', 'BLAKE3', 'BLAKE2b']
const VALID_RESULTS = ['通过', '未通过', '部分合格', '待查']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['校验算法']?.trim() && !VALID_ALGOS.includes(values['校验算法'].trim())) errors.push(`校验算法必须为：${VALID_ALGOS.join('、')}`)
  if (values['校验结果']?.trim() && !VALID_RESULTS.includes(values['校验结果'].trim())) errors.push(`校验结果必须为：${VALID_RESULTS.join('、')}`)
  if (values['校验对象']?.trim() && values['校验对象'].trim().length < 3) errors.push('校验对象路径长度不足')
  if (values['稿件标识']?.trim() && !/^INTG-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 INTG-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const resultDist: Record<string, number> = {}; for (const r of rows) { resultDist[String(r['校验结果'] ?? '未知')] = (resultDist[String(r['校验结果'] ?? '未知')] || 0) + 1 }
  const algoDist: Record<string, number> = {}; for (const r of rows) { algoDist[String(r['校验算法'] ?? '未知')] = (algoDist[String(r['校验算法'] ?? '未知')] || 0) + 1 }
  const passed = rows.filter(r => String(r['校验结果'] ?? '') === '通过').length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, resultDist, algoDist, passed, passRate: rows.length > 0 ? ((passed / rows.length) * 100).toFixed(1) + '%' : '0%' }
}

// 按校验算法统计
export function checksByAlgorithm(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['校验算法'] ?? '未知')] = (d[String(r['校验算法'] ?? '未知')] || 0) + 1 } return d
}

// 按校验结果统计
export function checksByResult(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['校验结果'] ?? '未知')] = (d[String(r['校验结果'] ?? '未知')] || 0) + 1 } return d
}

// 获取未通过校验的记录
export function failedChecks(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['校验结果'] ?? '') === '未通过') }

// 获取待查的记录
export function pendingChecks(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['校验结果'] ?? '') === '待查') }

// 按经手编辑统计
export function checksByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 按算法和结果交叉分析
export function integrityCrossAnalysis(rows: EntryRow[]): { algorithm: string; passed: number; failed: number; pending: number }[] {
  const map = new Map<string, { passed: number; failed: number; pending: number }>()
  for (const r of rows) {
    const algo = String(r['校验算法'] ?? '未知'); const result = String(r['校验结果'] ?? '')
    const m = map.get(algo) || { passed: 0, failed: 0, pending: 0 }
    if (result === '通过') m.passed++; else if (result === '未通过') m.failed++; else if (result === '部分合格' || result === '待查') m.pending++
    map.set(algo, m)
  }
  return [...map.entries()].map(([algorithm, v]) => ({ algorithm, ...v }))
}

// 跨模块：检查校验对象是否是有效的资源路径
export function checkIntegrityAgainstSource(checkObject: string, sourceRows: EntryRow[]): boolean {
  return sourceRows.some(r => String(r['资源路径'] ?? '').includes(checkObject) || checkObject.includes(String(r['资源路径'] ?? '')))
}

// 计算算法安全级别
export function algorithmSecurityLevel(algo: string): string {
  const levels: Record<string, string> = { 'SHA-512': '高', 'SHA-384': '高', 'SHA-256': '高', 'BLAKE3': '高', 'BLAKE2b': '高', 'MD5': '低', 'CRC32': '低', 'Adler-32': '低' }
  return levels[algo] || '未知'
}

// 按校验对象分组统计
export function checksByObject(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['校验对象'] ?? '未知')] = (d[String(r['校验对象'] ?? '未知')] || 0) + 1 } return d
}

// 按日期统计校验
export function checksByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 跨模块：检查校验对象是否在CDN分发中
export function checkIntegrityInCdn(checkObject: string, cdnRows: EntryRow[]): { inCdn: boolean; nodes: string[] } {
  const matches = cdnRows.filter(r => String(r['源路径'] ?? '').includes(checkObject) || checkObject.includes(String(r['源路径'] ?? '')))
  return { inCdn: matches.length > 0, nodes: [...new Set(matches.map(r => String(r['分节点'] ?? '')))] }
}

// 跨模块：检查校验对象是否有预载配置
export function checkIntegrityHasPreload(checkObject: string, preloadRows: EntryRow[]): { hasPreload: boolean; phases: string[] } {
  const matches = preloadRows.filter(r => String(r['预载资源'] ?? '').includes(checkObject) || checkObject.includes(String(r['预载资源'] ?? '')))
  return { hasPreload: matches.length > 0, phases: [...new Set(matches.map(r => String(r['加载阶段'] ?? '')))] }
}

// 完整性校验安全性评分
export function integritySecurityScore(rows: EntryRow[]): { score: number; level: string; weakAlgos: string[]; strongAlgos: string[] } {
  const algoDist = checksByAlgorithm(rows)
  const weakAlgos: string[] = []; const strongAlgos: string[] = []
  for (const [algo, count] of Object.entries(algoDist)) {
    const level = algorithmSecurityLevel(algo)
    if (level === '低') weakAlgos.push(`${algo}(${count})`)
    else if (level === '高') strongAlgos.push(`${algo}(${count})`)
  }
  const passed = rows.filter(r => String(r['校验结果'] ?? '') === '通过').length
  let score = 50
  if (rows.length > 0) score += Math.round((passed / rows.length) * 40) - weakAlgos.length * 10
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '优秀' : score >= 60 ? '良好' : score >= 40 ? '需关注' : '高风险'
  return { score, level, weakAlgos, strongAlgos }
}