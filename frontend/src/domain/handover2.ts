import type { EntryRow } from '@/data/types'

export const MODULE = 'handover2'
export const ENTITY = '发布交接'
export const NAME = '发布交接'
export const OPERATION_TERM = "确认交接"
export const FIELDS = ["交接人", "接班时间", "发布范围", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["交接人", "接班时间", "发布范围"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认交接": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const VALID_SCOPES = ['全环境发布', '仅生产环境', '仅预发环境', '前端资源', '后端服务', '数据库变更', '配置更新', '金丝雀发布', '热修复', '全量上线']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['交接人']?.trim() && values['交接人'].trim().length < 2) errors.push('交接人姓名长度不足')
  if (values['接班时间']?.trim() && !DATE_RE.test(values['接班时间'].trim())) errors.push('接班时间需符合 YYYY-MM-DD 格式')
  if (values['发布范围']?.trim() && !VALID_SCOPES.includes(values['发布范围'].trim())) errors.push(`发布范围必须为：${VALID_SCOPES.join('、')}`)
  if (values['交接人']?.trim() && values['经手编辑']?.trim() && values['交接人'].trim() === values['经手编辑'].trim()) errors.push('交接人和经手编辑是同一人，需确认是否为自我交接')
  if (values['稿件标识']?.trim() && !/^HNDV-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 HNDV-XXXX')
  if (values['登记日期']?.trim() && !DATE_RE.test(values['登记日期'].trim())) errors.push('登记日期需符合 YYYY-MM-DD 格式')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const scopeDist: Record<string, number> = {}; for (const r of rows) { scopeDist[String(r['发布范围'] ?? '未知')] = (scopeDist[String(r['发布范围'] ?? '未知')] || 0) + 1 }
  const handoverSet = [...new Set(rows.map(r => String(r['交接人'] ?? '')))]
  const selfHandover = rows.filter(r => String(r['交接人'] ?? '') === String(r['经手编辑'] ?? '')).length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, scopeDist, uniqueHandovers: handoverSet.length, selfHandoverCount: selfHandover }
}

// 按交接人统计
export function handoversByPerson(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['交接人'] ?? '未知')] = (d[String(r['交接人'] ?? '未知')] || 0) + 1 } return d
}

// 按发布范围统计
export function handoversByScope(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['发布范围'] ?? '未知')] = (d[String(r['发布范围'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function handoversByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 按接班时间统计
export function handoversByHandoverDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['接班时间'] ?? '未知')] = (d[String(r['接班时间'] ?? '未知')] || 0) + 1 } return d
}

// 获取特定交接人的所有交接记录
export function handoversByPersonName(rows: EntryRow[], person: string): EntryRow[] { return rows.filter(r => String(r['交接人'] ?? '') === person) }

// 获取自我交接（交接人 = 经手编辑）
export function findSelfHandovers(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['交接人'] ?? '') === String(r['经手编辑'] ?? '')) }

// 获取某日期的交接记录
export function handoversOnDate(rows: EntryRow[], date: string): EntryRow[] { return rows.filter(r => String(r['接班时间'] ?? '') === date) }

// 交接人工作量分析
export function handoverWorkload(rows: EntryRow[]): { person: string; handoverCount: number; scopes: string[] }[] {
  const map = new Map<string, { count: number; scopes: Set<string> }>()
  for (const r of rows) {
    const person = String(r['交接人'] ?? '')
    const m = map.get(person) || { count: 0, scopes: new Set<string>() }
    m.count++; m.scopes.add(String(r['发布范围'] ?? '')); map.set(person, m)
  }
  return [...map.entries()].map(([person, v]) => ({ person, handoverCount: v.count, scopes: [...v.scopes] }))
}

// 跨模块：检查发布范围是否在发布列表中有对应记录
export function checkHandoverScopeInRelease(scope: string, releaseRows: EntryRow[]): { inRelease: boolean; matchedVersions: string[] } {
  const matches = releaseRows.filter(r => String(r['资源清单'] ?? '').includes(scope) || scope.includes(String(r['资源清单'] ?? '')))
  return { inRelease: matches.length > 0, matchedVersions: matches.map(r => String(r['发布版本'] ?? '')) }
}

// 跨模块：检查交接是否有冒烟测试记录
export function checkHandoverHasTest(handoverScope: string, testRows: EntryRow[]): { hasTest: boolean; tests: string[] } {
  const matches = testRows.filter(r => String(r['测试目标'] ?? '').includes(handoverScope) || handoverScope.includes(String(r['测试目标'] ?? '')))
  return { hasTest: matches.length > 0, tests: matches.map(r => String(r['测试目标'] ?? '')) }
}

// 交接合规检查
export function handoverComplianceCheck(rows: EntryRow[]): { total: number; selfHandovers: number; missingTests: number; compliant: boolean } {
  const selfHandovers = findSelfHandovers(rows).length
  let compliant = true
  if (selfHandovers > 0) compliant = false
  return { total: rows.length, selfHandovers, missingTests: 0, compliant }
}

// 跨模块：检查交接涉及的发布版本是否完成了金丝雀发布
export function checkHandoverHasCanaryRelease(handoverScope: string, canaryRows: EntryRow[]): { hasCanary: boolean; versions: string[] } {
  const matches = canaryRows.filter(r => String(r['新版本号'] ?? '').includes(handoverScope) || handoverScope.includes(String(r['新版本号'] ?? '')))
  return { hasCanary: matches.length > 0, versions: matches.map(r => String(r['新版本号'] ?? '未知')) }
}

// 跨模块：检查交接涉及的发布版本是否有对应的版本对照
export function checkHandoverAgainstVersion(handoverScope: string, versionRows: EntryRow[]): { hasVersionDiff: boolean; diffs: string[] } {
  const matches = versionRows.filter(r => {
    const old = String(r['旧的版本'] ?? ''); const newV = String(r['新的版本'] ?? '')
    return old.includes(handoverScope) || handoverScope.includes(old) || newV.includes(handoverScope) || handoverScope.includes(newV)
  })
  return { hasVersionDiff: matches.length > 0, diffs: matches.map(r => `${r['旧的版本'] ?? '?'} -> ${r['新的版本'] ?? '?'}`) }
}

// 交接时间窗分析
export function handoverTimeWindowAnalysis(rows: EntryRow[]): { consecutive: boolean; maxGap: number; avgHandoverPerDay: string; recommendations: string[] } {
  const dates = rows.map(r => String(r['接班时间'] ?? '')).sort()
  const recommendations: string[] = []
  let maxGap = 0; let consecutive = true
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1]); const curr = new Date(dates[i])
    const gap = Math.abs((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24))
    if (gap > maxGap) maxGap = gap
    if (gap > 2) consecutive = false
  }
  const uniqueDates = new Set(dates).size
  const avgPerDay = uniqueDates > 0 ? (rows.length / uniqueDates).toFixed(1) : '0'
  if (!consecutive) recommendations.push('存在超过2天的交接空窗期')
  if (rows.length < 3) recommendations.push('交接记录不足，建议补充')
  return { consecutive, maxGap, avgHandoverPerDay: String(avgPerDay), recommendations }
}