import type { EntryRow } from '@/data/types'

export const MODULE = 'header'
export const ENTITY = '响应头检查'
export const NAME = '响应头检查'
export const OPERATION_TERM = "检查响应"
export const FIELDS = ["目标URL", "头名称", "预期值", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["目标URL", "头名称", "预期值"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"检查响应": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_HEADERS = [
  'Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options',
  'Referrer-Policy', 'Strict-Transport-Security', 'Permissions-Policy',
  'X-XSS-Protection', 'Cache-Control', 'Access-Control-Allow-Origin',
  'Content-Type', 'X-Request-ID', 'X-Powered-By', 'Server', 'Vary'
]
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['目标URL']?.trim() && !URL_RE.test(values['目标URL'].trim())) errors.push('目标URL需以 http:// 或 https:// 开头')
  if (values['头名称']?.trim() && !VALID_HEADERS.includes(values['头名称'].trim())) errors.push(`头名称建议从：${VALID_HEADERS.slice(0, 5).join('、')}等安全头中选择`)
  if (values['预期值']?.trim() && values['预期值'].trim().length < 1) errors.push('预期值不能为空')
  if (values['目标URL']?.trim() && !values['目标URL'].trim().startsWith('https://')) errors.push('建议使用 HTTPS 协议')
  if (values['稿件标识']?.trim() && !/^HDRS-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 HDRS-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const headerDist: Record<string, number> = {}; for (const r of rows) { headerDist[String(r['头名称'] ?? '未知')] = (headerDist[String(r['头名称'] ?? '未知')] || 0) + 1 }
  const httpsCount = rows.filter(r => String(r['目标URL'] ?? '').startsWith('https://')).length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, headerDist, httpsRate: rows.length > 0 ? ((httpsCount / rows.length) * 100).toFixed(1) + '%' : '0%' }
}

// 按头名称统计
export function headersByName(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['头名称'] ?? '未知')] = (d[String(r['头名称'] ?? '未知')] || 0) + 1 } return d
}

// 按预期值统计
export function headersByExpectedValue(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['预期值'] ?? '未知')] = (d[String(r['预期值'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function headersByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取安全相关的头检查记录
export function securityHeaders(rows: EntryRow[]): EntryRow[] {
  const securityHeaderNames = ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Strict-Transport-Security', 'X-XSS-Protection', 'Permissions-Policy', 'Referrer-Policy']
  return rows.filter(r => securityHeaderNames.includes(String(r['头名称'] ?? '')))
}

// 获取非安全头检查记录
export function nonSecurityHeaders(rows: EntryRow[]): EntryRow[] {
  const securityHeaderNames = ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Strict-Transport-Security', 'X-XSS-Protection', 'Permissions-Policy', 'Referrer-Policy']
  return rows.filter(r => !securityHeaderNames.includes(String(r['头名称'] ?? '')))
}

// 检查头名称是否为安全响应头
export function isSecurityHeader(headerName: string): boolean {
  const securityHeaders = ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Strict-Transport-Security', 'X-XSS-Protection', 'Permissions-Policy', 'Referrer-Policy']
  return securityHeaders.includes(headerName)
}

// 按目标URL分组统计
export function headersByUrl(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['目标URL'] ?? '未知')] = (d[String(r['目标URL'] ?? '未知')] || 0) + 1 } return d
}

// 跨模块：检查目标URL是否配置了重定向规则
export function checkUrlHasRedirect(targetUrl: string, redirectRows: EntryRow[]): boolean {
  return redirectRows.some(r => String(r['来源路径'] ?? '').includes(targetUrl) || targetUrl.includes(String(r['来源路径'] ?? '')))
}

// 跨模块：检查目标URL是否在站点地图中
export function checkUrlInSitemap(targetUrl: string, sitemapRows: EntryRow[]): { inSitemap: boolean; matchedPaths: string[] } {
  const matched = sitemapRows.filter(r => targetUrl.includes(String(r['入口路径'] ?? '')) || String(r['入口路径'] ?? '').includes(targetUrl))
  return { inSitemap: matched.length > 0, matchedPaths: matched.map(r => String(r['入口路径'] ?? '')) }
}

// 安全头覆盖率分析
export function securityHeaderCoverage(rows: EntryRow[]): { totalChecks: number; securityChecks: number; nonSecurityChecks: number; coverage: string; missingRecommendations: string[] } {
  const sec = securityHeaders(rows); const nonSec = nonSecurityHeaders(rows)
  const recommendations: string[] = []
  const coveredHeaders = new Set(sec.map(r => String(r['头名称'] ?? '')))
  const allSecurity = ['Content-Security-Policy', 'X-Frame-Options', 'Strict-Transport-Security']
  for (const h of allSecurity) { if (!coveredHeaders.has(h)) recommendations.push(`建议添加${h}检查`) }
  return { totalChecks: rows.length, securityChecks: sec.length, nonSecurityChecks: nonSec.length, coverage: rows.length > 0 ? ((sec.length / rows.length) * 100).toFixed(1) + '%' : '0%', missingRecommendations: recommendations }
}