import type { EntryRow } from '@/data/types'

export const MODULE = 'rollback2'
export const ENTITY = '回滚预案'
export const NAME = '回滚预案'
export const OPERATION_TERM = "确认预案"
export const FIELDS = ["预案对象", "触发条件", "回滚动作", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["预案对象", "触发条件", "回滚动作"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认预案": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_TRIGGERS = ['手动触发', '自动检测', '监控阈值', '打包失败', '测试不通过', '安全漏洞', '性能降级', '数据异常', '依赖变更', '环境故障']
const VALID_ACTIONS = ['版本回退', '代码回滚', '配置还原', '数据库回滚', 'DNS切换', '流量切回', '备份恢复', '热修复', '全部下线']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['触发条件']?.trim() && !VALID_TRIGGERS.includes(values['触发条件'].trim())) errors.push(`触发条件必须为：${VALID_TRIGGERS.join('、')}`)
  if (values['回滚动作']?.trim() && !VALID_ACTIONS.includes(values['回滚动作'].trim())) errors.push(`回滚动作必须为：${VALID_ACTIONS.join('、')}`)
  if (values['预案对象']?.trim() && values['预案对象'].trim().length < 3) errors.push('预案对象名称长度不足')
  if (values['稿件标识']?.trim() && !/^ROLB-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 ROLB-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const triggerDist: Record<string, number> = {}; for (const r of rows) { triggerDist[String(r['触发条件'] ?? '未知')] = (triggerDist[String(r['触发条件'] ?? '未知')] || 0) + 1 }
  const actionDist: Record<string, number> = {}; for (const r of rows) { actionDist[String(r['回滚动作'] ?? '未知')] = (actionDist[String(r['回滚动作'] ?? '未知')] || 0) + 1 }
  const autoTriggered = rows.filter(r => String(r['触发条件'] ?? '') === '自动检测' || String(r['触发条件'] ?? '') === '监控阈值').length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, triggerDist, actionDist, autoTriggered }
}

// 按触发条件统计
export function rollbacksByTrigger(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['触发条件'] ?? '未知')] = (d[String(r['触发条件'] ?? '未知')] || 0) + 1 } return d
}

// 按回滚动作统计
export function rollbacksByAction(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['回滚动作'] ?? '未知')] = (d[String(r['回滚动作'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function rollbacksByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取自动触发预案
export function autoTriggeredRollbacks(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['触发条件'] ?? '') === '自动检测' || String(r['触发条件'] ?? '') === '监控阈值') }

// 获取手动触发预案
export function manualTriggeredRollbacks(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['触发条件'] ?? '') === '手动触发') }

// 获取安全相关预案
export function securityRollbacks(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['触发条件'] ?? '') === '安全漏洞' || String(r['备注'] ?? '').includes('安全')) }

// 按日期统计
export function rollbacksByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 预案风险分析
export function rollbackRiskAnalysis(rows: EntryRow[]): { critical: number; major: number; minor: number; total: number; riskLevel: string } {
  let critical = 0; let major = 0; let minor = 0
  for (const r of rows) {
    const trigger = String(r['触发条件'] ?? '')
    if (trigger === '安全漏洞' || trigger === '数据异常') critical++
    else if (trigger === '监控阈值' || trigger === '性能降级' || trigger === '打包失败') major++
    else minor++
  }
  let riskLevel = '低'
  if (critical > 3) riskLevel = '严重'; else if (critical > 0) riskLevel = '高'; else if (major > 3) riskLevel = '中'
  return { critical, major, minor, total: rows.length, riskLevel }
}

// 跨模块：检查预案对象是否在发布版本中有记录
export function checkRollbackTarget(target: string, releaseRows: EntryRow[]): { inRelease: boolean; versions: string[] } {
  const matches = releaseRows.filter(r => String(r['发布版本'] ?? '').includes(target) || target.includes(String(r['发布版本'] ?? '')))
  return { inRelease: matches.length > 0, versions: matches.map(r => String(r['发布版本'] ?? '')) }
}

// 跨模块：检查预案是否有对应版本的对照记录
export function checkRollbackAgainstVersion(target: string, versionRows: EntryRow[]): { hasVersionDiff: boolean; diffs: string[] } {
  const matches = versionRows.filter(r => {
    const old = String(r['旧的版本'] ?? ''); const newV = String(r['新的版本'] ?? '')
    return old.includes(target) || target.includes(old) || newV.includes(target) || target.includes(newV)
  })
  return { hasVersionDiff: matches.length > 0, diffs: matches.map(r => `${r['旧的版本'] ?? '?'} -> ${r['新的版本'] ?? '?'}`) }
}

// 跨模块：检查预案对象是否有冒烟测试记录
export function checkRollbackHasTest(target: string, testRows: EntryRow[]): { hasTest: boolean; testResults: string[] } {
  const matches = testRows.filter(r => String(r['测试目标'] ?? '').includes(target) || target.includes(String(r['测试目标'] ?? '')))
  return { hasTest: matches.length > 0, testResults: matches.map(r => String(r['通过标记'] ?? '未知')) }
}

// 跨模块：检查回滚预案是否有对应的发布交接记录
export function checkRollbackHasHandover(target: string, handoverRows: EntryRow[]): { hasHandover: boolean; handoverPersons: string[] } {
  const matches = handoverRows.filter(r => String(r['发布范围'] ?? '').includes(target) || String(r['备注'] ?? '').includes(target))
  return { hasHandover: matches.length > 0, handoverPersons: matches.map(r => String(r['交接人'] ?? '未知')) }
}

// 预案完备性评估
export function rollbackCompletenessScore(rows: EntryRow[], releaseRows: EntryRow[], testRows: EntryRow[]): { score: number; level: string; covered: number; uncovered: number; recommendations: string[] } {
  const recommendations: string[] = []
  const allTargets = rows.map(r => String(r['预案对象'] ?? ''))
  let covered = 0
  for (const t of allTargets) {
    const { hasTest } = checkRollbackHasTest(t, testRows); const { inRelease } = checkRollbackTarget(t, releaseRows)
    if (hasTest || inRelease) covered++
  }
  let score = 50
  if (rows.length > 0) score += Math.round((covered / rows.length) * 40)
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '完善' : score >= 60 ? '良好' : score >= 40 ? '需补充' : '严重不足'
  if (covered < rows.length / 2) recommendations.push('超过半数的预案缺少测试或发布关联')
  return { score, level, covered, uncovered: rows.length - covered, recommendations }
}