import type { EntryRow } from '@/data/types'

export const MODULE = 'preload'
export const ENTITY = '预载清单'
export const NAME = '预载清单'
export const OPERATION_TERM = "确认预载"
export const FIELDS = ["预载资源", "加载阶段", "优先级", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["预载资源", "加载阶段", "优先级"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认预载": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_PHASES = ['HTML解析阶段', '关键CSS渲染', '首屏JS加载', '延迟加载', '空闲预取', '用户交互触发']
const VALID_PRIORITIES = ['最高', '高', '中', '低', '最低']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['加载阶段']?.trim() && !VALID_PHASES.includes(values['加载阶段'].trim())) errors.push(`加载阶段必须为：${VALID_PHASES.join('、')}`)
  if (values['优先级']?.trim() && !VALID_PRIORITIES.includes(values['优先级'].trim())) errors.push(`优先级必须为：${VALID_PRIORITIES.join('、')}`)
  if (values['预载资源']?.trim() && values['预载资源'].trim().length < 3) errors.push('预载资源路径长度不足')
  if (values['稿件标识']?.trim() && !/^PREA-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 PREA-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const phaseDist: Record<string, number> = {}; for (const r of rows) { phaseDist[String(r['加载阶段'] ?? '未知')] = (phaseDist[String(r['加载阶段'] ?? '未知')] || 0) + 1 }
  const priorityDist: Record<string, number> = {}; for (const r of rows) { priorityDist[String(r['优先级'] ?? '未知')] = (priorityDist[String(r['优先级'] ?? '未知')] || 0) + 1 }
  const highPriority = rows.filter(r => String(r['优先级'] ?? '') === '最高' || String(r['优先级'] ?? '') === '高').length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, phaseDist, priorityDist, highPriorityCount: highPriority }
}

// 按加载阶段统计
export function preloadsByPhase(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['加载阶段'] ?? '未知')] = (d[String(r['加载阶段'] ?? '未知')] || 0) + 1 } return d
}

// 按优先级统计
export function preloadsByPriority(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['优先级'] ?? '未知')] = (d[String(r['优先级'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function preloadsByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取特定阶段的所有预载资源
export function preloadsByPhaseName(rows: EntryRow[], phase: string): EntryRow[] { return rows.filter(r => String(r['加载阶段'] ?? '') === phase) }

// 获取高优先级预载资源（最高 + 高）
export function highPriorityPreloads(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['优先级'] ?? '') === '最高' || String(r['优先级'] ?? '') === '高') }

// 按阶段和优先级交叉分析
export function preloadCrossAnalysis(rows: EntryRow[]): { phase: string; highPriority: number; mediumPriority: number; lowPriority: number }[] {
  const map = new Map<string, { highPriority: number; mediumPriority: number; lowPriority: number }>()
  for (const r of rows) {
    const phase = String(r['加载阶段'] ?? '未知'); const priority = String(r['优先级'] ?? '')
    const m = map.get(phase) || { highPriority: 0, mediumPriority: 0, lowPriority: 0 }
    if (priority === '最高' || priority === '高') m.highPriority++; else if (priority === '中') m.mediumPriority++; else m.lowPriority++
    map.set(phase, m)
  }
  return [...map.entries()].map(([phase, v]) => ({ phase, ...v }))
}

// 跨模块：检查预载资源是否在资源清单中存在
export function checkPreloadInSource(preloadResource: string, sourceRows: EntryRow[]): boolean {
  return sourceRows.some(r => String(r['资源路径'] ?? '').includes(preloadResource) || preloadResource.includes(String(r['资源路径'] ?? '')))
}

// 跨模块：检查预载资源是否在CDN分享中有记录
export function checkPreloadInCdn(preloadResource: string, cdnRows: EntryRow[]): { distributed: boolean; nodes: string[] } {
  const matches = cdnRows.filter(r => String(r['源路径'] ?? '').includes(preloadResource) || preloadResource.includes(String(r['源路径'] ?? '')))
  return { distributed: matches.length > 0, nodes: matches.map(r => String(r['分节点'] ?? '')).filter((v, i, a) => a.indexOf(v) === i) }
}

// 预载效能评估
export function preloadEfficiencyScore(rows: EntryRow[]): { score: number; level: string; criticalPath: number; lazyPath: number } {
  const criticalPhase = rows.filter(r => String(r['加载阶段'] ?? '') === 'HTML解析阶段' || String(r['加载阶段'] ?? '') === '关键CSS渲染' || String(r['加载阶段'] ?? '') === '首屏JS加载').length
  const lazyPhase = rows.filter(r => String(r['加载阶段'] ?? '') === '空闲预取' || String(r['加载阶段'] ?? '') === '用户交互触发').length
  const total = rows.length
  let score = 50
  if (total > 0) score += Math.round((criticalPhase / total) * 30) - Math.round((lazyPhase / total) * 20)
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '优秀' : score >= 60 ? '良好' : score >= 40 ? '一般' : '需优化'
  return { score, level, criticalPath: criticalPhase, lazyPath: lazyPhase }
}

// 跨模块：检查预载资源是否在兜底配置中有对应
export function checkPreloadHasFallback(preloadResource: string, fallbackRows: EntryRow[]): { hasFallback: boolean; fallbackResources: string[] } {
  const matches = fallbackRows.filter(r => String(r['原始资源'] ?? '').includes(preloadResource) || preloadResource.includes(String(r['原始资源'] ?? '')))
  return { hasFallback: matches.length > 0, fallbackResources: matches.map(r => String(r['兜底资源'] ?? '')) }
}

// 跨模块：检查预载资源是否已进行完整性校验
export function checkPreloadIntegrityStatus(preloadResource: string, integrityRows: EntryRow[]): { verified: boolean; result: string; algorithm: string } {
  const match = integrityRows.find(r => String(r['校验对象'] ?? '').includes(preloadResource) || preloadResource.includes(String(r['校验对象'] ?? '')))
  return { verified: !!match, result: String(match?.['校验结果'] ?? '未校验'), algorithm: String(match?.['校验算法'] ?? 'N/A') }
}

// 预载资源数量预测
export function preloadResourcePrediction(rows: EntryRow[]): { current: number; recommended: number; gap: number; recommendation: string } {
  const current = rows.length
  const recommended = Math.max(8, rows.length * 2)
  let recommendation = '预载数量合理'
  if (current < 5) recommendation = '预载数量不足，建议增加至8个以上'
  else if (current < 8) recommendation = '预载数量偏低，可增加关键路径资源'
  return { current, recommended, gap: recommended - current, recommendation }
}