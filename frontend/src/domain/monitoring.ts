import type { EntryRow } from '@/data/types'

export const MODULE = 'monitoring'
export const ENTITY = '可用性监控'
export const NAME = '可用性监控'
export const OPERATION_TERM = "确认监控"
export const FIELDS = ["目标URL", "检查间隔", "超时阈值", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["目标URL", "检查间隔", "超时阈值"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认监控": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/
const VALID_INTERVALS = ['10s', '30s', '1m', '5m', '10m', '15m', '30m', '1h', '24h']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['目标URL']?.trim() && !URL_RE.test(values['目标URL'].trim())) errors.push('目标URL需以 http:// 或 https:// 开头')
  if (values['检查间隔']?.trim() && !VALID_INTERVALS.includes(values['检查间隔'].trim())) errors.push(`检查间隔必须为：${VALID_INTERVALS.join('、')}`)
  if (values['超时阈值']?.trim() && !/(^\d+(ms|s|m)$)/.test(values['超时阈值'].trim())) errors.push('超时阈值需带单位，如 3s、500ms、2m')
  if (values['目标URL']?.trim() && !values['目标URL'].trim().startsWith('https://')) errors.push('建议使用 HTTPS 协议进行监控')
  if (values['稿件标识']?.trim() && !/^MONI-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 MONI-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const intervalDist: Record<string, number> = {}; for (const r of rows) { intervalDist[String(r['检查间隔'] ?? '未知')] = (intervalDist[String(r['检查间隔'] ?? '未知')] || 0) + 1 }
  const httpsCount = rows.filter(r => String(r['目标URL'] ?? '').startsWith('https://')).length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, intervalDist, httpsRate: rows.length > 0 ? ((httpsCount / rows.length) * 100).toFixed(1) + '%' : '0%' }
}

// 按检查间隔统计
export function monitoringByInterval(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['检查间隔'] ?? '未知')] = (d[String(r['检查间隔'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function monitoringByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 解析超时阈值（返回毫秒）
export function parseTimeout(threshold: string): number {
  const match = threshold.match(/^(\d+(\.\d+)?)(ms|s|m)$/)
  if (!match) return 0
  const value = parseFloat(match[1])
  const unit = match[3]
  if (unit === 'ms') return value; if (unit === 's') return value * 1000; if (unit === 'm') return value * 60000
  return 0
}

// 获取高频率监控（间隔 <= 1m）
export function highFrequencyMonitors(rows: EntryRow[]): EntryRow[] {
  return rows.filter(r => {
    const interval = String(r['检查间隔'] ?? '')
    return interval === '10s' || interval === '30s' || interval === '1m'
  })
}

// 获取低频率监控（间隔 >= 30m）
export function lowFrequencyMonitors(rows: EntryRow[]): EntryRow[] {
  return rows.filter(r => {
    const interval = String(r['检查间隔'] ?? '')
    return interval === '30m' || interval === '1h' || interval === '24h'
  })
}

// 获取高敏感度监控（超时阈值 <= 3s）
export function highSensitivityMonitors(rows: EntryRow[]): EntryRow[] {
  return rows.filter(r => parseTimeout(String(r['超时阈值'] ?? '0s')) <= 3000)
}

// 按监控频度和灵敏度分析
export function monitoringProfile(rows: EntryRow[]): { highFrequency: number; lowFrequency: number; highSensitivity: number; strictCount: number } {
  const hf = highFrequencyMonitors(rows).length; const lf = lowFrequencyMonitors(rows).length; const hs = highSensitivityMonitors(rows).length
  return { highFrequency: hf, lowFrequency: lf, highSensitivity: hs, strictCount: hf + hs }
}

// 跨模块：检查目标URL是否在响应头检查模块中有记录
export function checkMonitoringInHeader(targetUrl: string, headerRows: EntryRow[]): { checked: boolean; headers: string[] } {
  const matches = headerRows.filter(r => String(r['目标URL'] ?? '').includes(targetUrl) || targetUrl.includes(String(r['目标URL'] ?? '')))
  return { checked: matches.length > 0, headers: matches.map(r => String(r['头名称'] ?? '')) }
}

// 跨模块：检查目标URL是否有重定向记录
export function checkMonitoringHasRedirect(targetUrl: string, redirectRows: EntryRow[]): { hasRedirect: boolean; redirects: string[] } {
  const matches = redirectRows.filter(r => targetUrl.includes(String(r['来源路径'] ?? '')) || String(r['来源路径'] ?? '').includes(targetUrl))
  return { hasRedirect: matches.length > 0, redirects: matches.map(r => `${r['来源路径'] ?? ''} -> ${r['目标路径'] ?? ''} (${r['状态码'] ?? '?'})`) }
}

// 监控健康度评估
export function monitoringHealthAssessment(rows: EntryRow[]): { score: number; level: string; coverage: number; hasHttps: boolean } {
  const httpsPct = rows.filter(r => String(r['目标URL'] ?? '').startsWith('https://')).length / Math.max(rows.length, 1)
  const highFreqPct = highFrequencyMonitors(rows).length / Math.max(rows.length, 1)
  let score = 50
  score += Math.round(httpsPct * 30) + Math.round(highFreqPct * 20)
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '优秀' : score >= 60 ? '良好' : score >= 40 ? '一般' : '需优化'
  return { score, level, coverage: rows.length, hasHttps: httpsPct > 0.5 }
}