import type { EntryRow } from '@/data/types'

export const MODULE = 'sitemap'
export const ENTITY = '站点地图'
export const NAME = '站点地图'
export const OPERATION_TERM = "确认地图"
export const FIELDS = ["入口路径", "更新时间", "优先级", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["入口路径", "更新时间", "优先级"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认地图": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_PRIORITIES = ['1.0', '0.9', '0.8', '0.7', '0.6', '0.5', '0.4', '0.3', '0.2', '0.1']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const PATH_RE = /^\//

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['入口路径']?.trim() && !PATH_RE.test(values['入口路径'].trim())) errors.push('入口路径需以 / 开头')
  if (values['更新时间']?.trim() && !DATE_RE.test(values['更新时间'].trim())) errors.push('更新时间需符合 YYYY-MM-DD 格式')
  if (values['优先级']?.trim() && !VALID_PRIORITIES.includes(values['优先级'].trim())) errors.push(`优先级必须为0.1-1.0之间的数值，如${VALID_PRIORITIES.slice(0, 4).join('、')}等`)
  if (values['稿件标识']?.trim() && !/^SMTM-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 SMTM-XXXX')
  if (values['登记日期']?.trim() && !DATE_RE.test(values['登记日期'].trim())) errors.push('登记日期需符合 YYYY-MM-DD 格式')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const priorityDist: Record<string, number> = {}; for (const r of rows) { priorityDist[String(r['优先级'] ?? '未知')] = (priorityDist[String(r['优先级'] ?? '未知')] || 0) + 1 }
  const highPriority = rows.filter(r => parseFloat(String(r['优先级'] ?? '0')) >= 0.8).length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, priorityDist, highPriorityEntries: highPriority }
}

// 按优先级统计
export function sitemapByPriority(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['优先级'] ?? '未知')] = (d[String(r['优先级'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function sitemapByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取高优先级路径（0.8及以上）
export function highPriorityPaths(rows: EntryRow[]): EntryRow[] { return rows.filter(r => parseFloat(String(r['优先级'] ?? '0')) >= 0.8) }

// 获取低优先级路径（0.3及以下）
export function lowPriorityPaths(rows: EntryRow[]): EntryRow[] { return rows.filter(r => parseFloat(String(r['优先级'] ?? '1')) <= 0.3) }

// 检查是否有重复入口路径
export function findDuplicatePaths(rows: EntryRow[]): string[] {
  const seen = new Map<string, number>(); const dupes: string[] = []
  for (const row of rows) { const p = String(row['入口路径'] ?? ''); const cnt = (seen.get(p) || 0) + 1; seen.set(p, cnt); if (cnt === 2) dupes.push(p) }
  return dupes
}

// 按更新时间分组统计
export function sitemapByUpdateDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['更新时间'] ?? '未知')] = (d[String(r['更新时间'] ?? '未知')] || 0) + 1 } return d
}

// 跨模块：检查入口路径是否在重定向规则中
export function checkSitemapPathInRedirect(path: string, redirectRows: EntryRow[]): { hasRedirect: boolean; redirects: string[] } {
  const matched = redirectRows.filter(r => String(r['来源路径'] ?? '').includes(path) || path.includes(String(r['来源路径'] ?? '')))
  return { hasRedirect: matched.length > 0, redirects: matched.map(r => `${r['来源路径'] ?? ''} -> ${r['目标路径'] ?? ''} (${r['状态码'] ?? '?'})`) }
}

// 跨模块：检查入口路径是否在抓取规则的禁止列表中
export function checkSitemapPathBlocked(path: string, robotRows: EntryRow[]): { blocked: boolean; rule: string } {
  const match = robotRows.find(r => {
    const disallow = String(r['禁止列表'] ?? '')
    return disallow && (disallow.includes(path) || path.includes(disallow))
  })
  return { blocked: !!match, rule: match ? String(match['规则路径'] ?? '未知') : '' }
}

// 站点覆盖分析
export function sitemapCoverageAnalysis(rows: EntryRow[]): { total: number; topLevel: number; subPaths: number; coverageType: string } {
  const topLevel = rows.filter(r => String(r['入口路径'] ?? '').split('/').filter(Boolean).length <= 1).length
  const subPaths = rows.length - topLevel
  let coverageType = '全面覆盖'
  if (topLevel < 3) coverageType = '覆盖不足'; else if (subPaths < 5) coverageType = '只有顶层入口'
  return { total: rows.length, topLevel, subPaths, coverageType }
}

// 跨模块：检查站点入口是否在监控覆盖范围中
export function checkSitemapPathMonitored(path: string, monitorRows: EntryRow[]): { monitored: boolean; urls: string[] } {
  const matches = monitorRows.filter(r => String(r['目标URL'] ?? '').includes(path) || path.includes(String(r['目标URL'] ?? '')))
  return { monitored: matches.length > 0, urls: matches.map(r => String(r['目标URL'] ?? '')) }
}

// 跨模块：检查站点入口是否在响应头检查范围中
export function checkSitemapPathHeaderChecked(path: string, headerRows: EntryRow[]): { checked: boolean; headers: string[] } {
  const matches = headerRows.filter(r => String(r['目标URL'] ?? '').includes(path) || path.includes(String(r['目标URL'] ?? '')))
  return { checked: matches.length > 0, headers: [...new Set(matches.map(r => String(r['头名称'] ?? '')))] }
}

// 站点地图健康评估
export function sitemapHealthAssessment(rows: EntryRow[], redirectRows: EntryRow[]): { score: number; level: string; hasDeadLinks: boolean; hasRedirectOrphans: boolean; recommendation: string } {
  let score = 50; let hasDeadLinks = false; let hasRedirectOrphans = false
  for (const r of rows) {
    const path = String(r['入口路径'] ?? '')
    const { blocked } = checkSitemapPathBlocked(path, [])
    if (blocked) hasDeadLinks = true
  }
  const redirectPaths = new Set(redirectRows.map(r => String(r['来源路径'] ?? '')))
  const sitemapPaths = new Set(rows.map(r => String(r['入口路径'] ?? '')))
  let orphanCount = 0
  for (const p of redirectPaths) { if (![...sitemapPaths].some(sp => p.includes(sp) || sp.includes(p))) orphanCount++ }
  if (orphanCount > 0) hasRedirectOrphans = true
  if (rows.length > 0) { score += rows.length >= 3 ? 20 : rows.length * 5; score -= orphanCount * 5 }
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '健康' : score >= 60 ? '一般' : score >= 40 ? '需完善' : '严重缺失'
  let recommendation = '站点地图配置良好'
  if (hasDeadLinks) recommendation = '存在被爬虫禁止的入口路径'
  else if (hasRedirectOrphans) recommendation = `存在${orphanCount}条未收录的重定向来源`
  return { score, level, hasDeadLinks, hasRedirectOrphans, recommendation }
}