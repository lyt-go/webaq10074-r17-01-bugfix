import type { EntryRow } from '@/data/types'

export const MODULE = 'test2'
export const ENTITY = '冒烟测试'
export const NAME = '冒烟测试'
export const OPERATION_TERM = "登记测试"
export const FIELDS = ["测试目标", "测试步骤", "通过标记", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["测试目标", "测试步骤", "通过标记"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记测试": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_RESULTS = ['通过', '未通过', '阻塞', '跳过', '部分通过']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['通过标记']?.trim() && !VALID_RESULTS.includes(values['通过标记'].trim())) errors.push(`通过标记必须为：${VALID_RESULTS.join('、')}`)
  if (values['测试目标']?.trim() && values['测试目标'].trim().length < 5) errors.push('测试目标描述过短，需至少5个字符')
  if (values['测试步骤']?.trim() && values['测试步骤'].trim().length < 10) errors.push('测试步骤描述过短，需至少10个字符')
  if (values['稿件标识']?.trim() && !/^TSMK-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 TSMK-XXXX')
  if (values['登记日期']?.trim() && !DATE_RE.test(values['登记日期'].trim())) errors.push('登记日期需符合 YYYY-MM-DD 格式')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const resultDist: Record<string, number> = {}; for (const r of rows) { resultDist[String(r['通过标记'] ?? '未知')] = (resultDist[String(r['通过标记'] ?? '未知')] || 0) + 1 }
  const passed = rows.filter(r => String(r['通过标记'] ?? '') === '通过').length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, resultDist, passed, passRate: rows.length > 0 ? ((passed / rows.length) * 100).toFixed(1) + '%' : '0%' }
}

// 按通过标记统计
export function testsByResult(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['通过标记'] ?? '未知')] = (d[String(r['通过标记'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function testsByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取通过的测试
export function passedTests(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['通过标记'] ?? '') === '通过') }

// 获取未通过的测试
export function failedTests(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['通过标记'] ?? '') === '未通过') }

// 获取阻塞的测试
export function blockedTests(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['通过标记'] ?? '') === '阻塞') }

// 获取被跳过的测试
export function skippedTests(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['通过标记'] ?? '') === '跳过') }

// 按日期统计
export function testsByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 冒烟测试健康度评分
export function smokeTestHealthScore(rows: EntryRow[]): { score: number; level: string; passed: number; total: number; blockingIssues: number } {
  const passed = passedTests(rows).length; const blocked = blockedTests(rows).length; const failed = failedTests(rows).length
  let score = 50
  if (rows.length > 0) score += Math.round((passed / rows.length) * 40) - Math.round((blocked / rows.length) * 30) - Math.round((failed / rows.length) * 20)
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '优秀' : score >= 60 ? '良好' : score >= 40 ? '需关注' : '严重问题'
  return { score, level, passed, total: rows.length, blockingIssues: blocked }
}

// 跨模块：检查测试目标是否在发布版本中有对应记录
export function checkTestTargetInRelease(target: string, releaseRows: EntryRow[]): { inRelease: boolean; matchedVersions: string[] } {
  const matches = releaseRows.filter(r => String(r['发布版本'] ?? '').includes(target) || target.includes(String(r['发布版本'] ?? '')))
  return { inRelease: matches.length > 0, matchedVersions: matches.map(r => String(r['发布版本'] ?? '')) }
}

// 跨模块：检查测试目标是否与资源清单相关
export function checkTestTargetInSource(target: string, sourceRows: EntryRow[]): { inSource: boolean; matchedSources: string[] } {
  const matches = sourceRows.filter(r => String(r['资源路径'] ?? '').includes(target) || target.includes(String(r['资源路径'] ?? '')))
  return { inSource: matches.length > 0, matchedSources: matches.map(r => String(r['资源路径'] ?? '')) }
}

// 测试步骤复杂度评估
export function testStepComplexity(rows: EntryRow[]): { simple: number; moderate: number; complex: number } {
  let simple = 0; let moderate = 0; let complex = 0
  for (const r of rows) {
    const steps = String(r['测试步骤'] ?? ''); const len = steps.length
    if (len < 30) simple++; else if (len < 80) moderate++; else complex++
  }
  return { simple, moderate, complex }
}

// 跨模块：检查测试目标是否关联了回滚预案
export function checkTestTargetHasRollback(target: string, rollbackRows: EntryRow[]): { hasRollback: boolean; plans: string[] } {
  const matches = rollbackRows.filter(r => String(r['预案对象'] ?? '').includes(target) || target.includes(String(r['预案对象'] ?? '')))
  return { hasRollback: matches.length > 0, plans: matches.map(r => String(r['预案对象'] ?? '')) }
}

// 跨模块：检查测试目标是否在发布交接中
export function checkTestTargetInHandover(target: string, handoverRows: EntryRow[]): { inHandover: boolean; scopes: string[] } {
  const matches = handoverRows.filter(r => String(r['发布范围'] ?? '').includes(target) || String(r['备注'] ?? '').includes(target))
  return { inHandover: matches.length > 0, scopes: matches.map(r => String(r['发布范围'] ?? '未知')) }
}

// 测试覆盖率与发布关系分析
export function testCoverageVsRelease(rows: EntryRow[], releaseRows: EntryRow[]): { totalTests: number; releaseRelated: number; standaloneTests: number; coverage: string } {
  let releaseRelated = 0
  for (const r of rows) {
    const target = String(r['测试目标'] ?? '')
    const { inRelease } = checkTestTargetInRelease(target, releaseRows)
    if (inRelease) releaseRelated++
  }
  return { totalTests: rows.length, releaseRelated, standaloneTests: rows.length - releaseRelated, coverage: rows.length > 0 ? ((releaseRelated / rows.length) * 100).toFixed(1) + '%' : '0%' }
}