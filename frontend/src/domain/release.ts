import type { EntryRow } from '@/data/types'

export const MODULE = 'release'
export const ENTITY = '发布列表'
export const NAME = '发布列表'
export const OPERATION_TERM = "登记发布"
export const FIELDS = ["发布版本", "资源清单", "发布时刻", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["发布版本", "资源清单", "发布时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记发布": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const SEMVER_RE = /^\d+\.\d+\.\d+(-\w+\.?\d*)?$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['发布版本']?.trim() && !SEMVER_RE.test(values['发布版本'].trim())) errors.push('发布版本需符合 semver 格式，如 3.2.0 或 3.2.1-beta.1')
  if (values['发布时刻']?.trim() && !DATE_RE.test(values['发布时刻'].trim())) errors.push('发布时刻需符合 YYYY-MM-DD 格式')
  if (values['资源清单']?.trim() && values['资源清单'].trim().length < 3) errors.push('资源清单内容过短')
  if (values['稿件标识']?.trim() && !/^RELS-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 RELS-XXXX')
  if (values['登记日期']?.trim() && !DATE_RE.test(values['登记日期'].trim())) errors.push('登记日期需符合 YYYY-MM-DD 格式')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const versionSet = new Set(rows.map(r => String(r['发布版本'] ?? '')))
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, versions: [...versionSet], uniqueVersions: versionSet.size }
}

// 按发布版本统计发布数
export function releasesByVersion(rows: EntryRow[]): Record<string, number> {
  const dist: Record<string, number> = {}; for (const row of rows) { dist[String(row['发布版本'] ?? '未知')] = (dist[String(row['发布版本'] ?? '未知')] || 0) + 1 } return dist
}

// 按经手编辑统计
export function releasesByEditor(rows: EntryRow[]): Record<string, number> {
  const dist: Record<string, number> = {}; for (const row of rows) { dist[String(row['经手编辑'] ?? '未知')] = (dist[String(row['经手编辑'] ?? '未知')] || 0) + 1 } return dist
}

// 按日期统计发布量
export function releasesByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['发布时刻'] ?? '未知')] = (d[String(r['发布时刻'] ?? '未知')] || 0) + 1 } return d
}

// 获取已确认的发布项
export function confirmedReleases(rows: EntryRow[]): EntryRow[] { return rows.filter(r => r.status === '已确认') }

// 检查发布版本是否为预发布版本
export function isPreRelease(version: string): boolean { return /-(alpha|beta|rc|pre)\.?\d*$/i.test(version) }

// 按版本类型统计（正式版 vs 预发布版）
export function releasesByVersionType(rows: EntryRow[]): { stable: number; preRelease: number; preReleases: string[] } {
  let stable = 0; let preRelease = 0; const preReleases: string[] = []
  for (const r of rows) {
    const v = String(r['发布版本'] ?? '')
    if (isPreRelease(v)) { preRelease++; preReleases.push(v) } else { stable++ }
  }
  return { stable, preRelease, preReleases }
}

// 跨模块：检查版本是否与其他模块中的版本一致
export function checkVersionConsistency(version: string, versionRows: EntryRow[]): { found: boolean; matches: number; versions: string[] } {
  const oldVersions = versionRows.map(r => String(r['旧的版本'] ?? ''))
  const newVersions = versionRows.map(r => String(r['新的版本'] ?? ''))
  const allVersions = [...oldVersions, ...newVersions]
  const matches = allVersions.filter(v => v === version)
  return { found: matches.length > 0, matches: matches.length, versions: [...new Set(allVersions)] }
}

// 跨模块：检查发布是否关联了资源清单
export function checkReleaseResourceLinks(releaseRow: EntryRow, sourceRows: EntryRow[]): { linked: boolean; resourceCount: number } {
  const resourceList = String(releaseRow['资源清单'] ?? '')
  const linked = sourceRows.some(r => resourceList.includes(String(r['资源路径'] ?? '')) || String(r['资源路径'] ?? '').includes(resourceList))
  return { linked, resourceCount: sourceRows.length }
}

// 跨模块：检查发布是否关联了回滚预案
export function checkReleaseHasRollbackPlan(releaseRow: EntryRow, rollbackRows: EntryRow[]): { hasPlan: boolean; plans: string[] } {
  const version = String(releaseRow['发布版本'] ?? '')
  const matches = rollbackRows.filter(r => String(r['预案对象'] ?? '').includes(version) || version.includes(String(r['预案对象'] ?? '')))
  return { hasPlan: matches.length > 0, plans: matches.map(r => String(r['预案对象'] ?? '')) }
}

// 跨模块：检查发布是否有冒烟测试
export function checkReleaseHasTest(releaseRow: EntryRow, testRows: EntryRow[]): { hasTest: boolean; tests: string[] } {
  const version = String(releaseRow['发布版本'] ?? '')
  const matches = testRows.filter(r => String(r['测试目标'] ?? '').includes(version) || version.includes(String(r['测试目标'] ?? '')))
  return { hasTest: matches.length > 0, tests: matches.map(r => String(r['测试目标'] ?? '')) }
}

// 跨模块：检查发布是否有金丝雀发布记录
export function checkReleaseCanaryStatus(version: string, canaryRows: EntryRow[]): { inCanary: boolean; status: string; trafficRatio: string } {
  const match = canaryRows.find(r => String(r['新版本号'] ?? '') === version || version.includes(String(r['新版本号'] ?? '')))
  if (!match) return { inCanary: false, status: '无金丝雀', trafficRatio: 'N/A' }
  return { inCanary: true, status: match.status, trafficRatio: String(match['流量比例'] ?? '未知') }
}

// 按发布范围风险评级
export function releaseRiskAssessment(rows: EntryRow[]): { safe: number; warning: number; risk: number; overall: string } {
  let safe = 0; let warning = 0; let risk = 0
  for (const r of rows) {
    const v = String(r['发布版本'] ?? '')
    if (r.status === '已确认') safe++
    else if (r.status === '待确认') warning++
    else if (r.status === '已撤回' || r.abnormal) risk++
  }
  let overall = '安全'; if (risk > safe) overall = '高风险'; else if (risk > 0) overall = '需关注'
  return { safe, warning, risk, overall }
}