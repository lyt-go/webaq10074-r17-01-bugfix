import type { EntryRow } from '@/data/types'

export const MODULE = 'fallback'
export const ENTITY = '兜底资源'
export const NAME = '兜底资源'
export const OPERATION_TERM = "确认兜底"
export const FIELDS = ["原始资源", "兜底资源", "切换条件", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["原始资源", "兜底资源", "切换条件"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认兜底": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_CONDITIONS = ['HTTP 5xx', 'HTTP 4xx', '超时', '连接失败', 'DNS解析失败', '证书错误', '内容校验失败', '自定义规则']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['原始资源']?.trim() && values['原始资源'].trim().length < 3) errors.push('原始资源路径长度不足')
  if (values['兜底资源']?.trim() && values['兜底资源'].trim().length < 3) errors.push('兜底资源路径长度不足')
  if (values['切换条件']?.trim() && !VALID_CONDITIONS.includes(values['切换条件'].trim())) errors.push(`切换条件必须为：${VALID_CONDITIONS.join('、')}`)
  if (values['原始资源']?.trim() && values['兜底资源']?.trim() && values['原始资源'].trim() === values['兜底资源'].trim()) errors.push('原始资源与兜底资源相同，不会触发切换')
  if (values['稿件标识']?.trim() && !/^FALL-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 FALL-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const conditionDist: Record<string, number> = {}; for (const r of rows) { conditionDist[String(r['切换条件'] ?? '未知')] = (conditionDist[String(r['切换条件'] ?? '未知')] || 0) + 1 }
  const selfRef = rows.filter(r => String(r['原始资源'] ?? '') === String(r['兜底资源'] ?? '')).length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, conditionDist, selfReferencing: selfRef }
}

// 按切换条件统计
export function fallbacksByCondition(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['切换条件'] ?? '未知')] = (d[String(r['切换条件'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function fallbacksByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 检查自有引用（原始资源 = 兜底资源）
export function findSelfReferencing(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['原始资源'] ?? '') === String(r['兜底资源'] ?? '')) }

// 获取特定切换条件的所有兜底配置
export function fallbacksByConditionType(rows: EntryRow[], condition: string): EntryRow[] { return rows.filter(r => String(r['切换条件'] ?? '') === condition) }

// 检查是否有循环引用（A->B 且 B->A）
export function findCircularReferences(rows: EntryRow[]): string[][] {
  const raw = rows.map(r => String(r['原始资源'] ?? '')); const fallback = rows.map(r => String(r['兜底资源'] ?? ''))
  const circular: string[][] = []  
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      if (raw[i] === fallback[j] && fallback[i] === raw[j]) circular.push([String(rows[i].id), String(rows[j].id)])
    }
  }
  return circular
}

// 按日期统计兜底配置
export function fallbacksByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 跨模块：检查原始资源是否在资源清单中存在
export function checkFallbackSourceInResources(sourceRes: string, sourceRows: EntryRow[]): boolean {
  return sourceRows.some(r => String(r['资源路径'] ?? '').includes(sourceRes) || sourceRes.includes(String(r['资源路径'] ?? '')))
}

// 跨模块：检查兜底资源是否有完整性校验记录
export function checkFallbackIntegrity(fallbackRes: string, integrityRows: EntryRow[]): { checked: boolean; result: string } {
  const match = integrityRows.find(r => String(r['校验对象'] ?? '').includes(fallbackRes) || fallbackRes.includes(String(r['校验对象'] ?? '')))
  return { checked: !!match, result: match ? String(match['校验结果'] ?? '未知') : '未校验' }
}

// 兜底覆盖率
export function fallbackCoverage(rows: EntryRow[]): { total: number; healthy: number; hasIssues: number; coverage: string } {
  const healthy = rows.filter(r => {
    const cond = String(r['切换条件'] ?? '')
    return cond !== 'HTTP 5xx' && cond !== '连接失败' && cond !== 'DNS解析失败'
  }).length
  return { total: rows.length, healthy, hasIssues: rows.length - healthy, coverage: rows.length > 0 ? ((healthy / rows.length) * 100).toFixed(1) + '%' : '0%' }
}

// 跨模块：检查兜底资源是否在资源清单分发的CDN节点上
export function checkFallbackCdnDistribution(fallbackRes: string, cdnRows: EntryRow[]): { distributed: boolean; nodes: string[] } {
  const matches = cdnRows.filter(r => String(r['源路径'] ?? '').includes(fallbackRes) || fallbackRes.includes(String(r['源路径'] ?? '')))
  return { distributed: matches.length > 0, nodes: [...new Set(matches.map(r => String(r['分节点'] ?? '')))] }
}

// 跨模块：检查原始资源是否有预载配置
export function checkFallbackSourceHasPreload(originalRes: string, preloadRows: EntryRow[]): { hasPreload: boolean; phases: string[] } {
  const matches = preloadRows.filter(r => String(r['预载资源'] ?? '').includes(originalRes) || originalRes.includes(String(r['预载资源'] ?? '')))
  return { hasPreload: matches.length > 0, phases: [...new Set(matches.map(r => String(r['加载阶段'] ?? '')))] }
}

// 兜底方案可靠性评分
export function fallbackReliabilityScore(rows: EntryRow[], cdnRows: EntryRow[]): { score: number; level: string; coveredResources: number; uncoveredResources: number } {
  let covered = 0; let uncovered = 0
  for (const r of rows) {
    const original = String(r['原始资源'] ?? ''); const fallback = String(r['兜底资源'] ?? '')
    const { distributed } = checkFallbackCdnDistribution(fallback, cdnRows)
    if (distributed && original !== fallback) covered++; else uncovered++
  }
  let score = 50
  if (rows.length > 0) score += Math.round((covered / rows.length) * 40) - uncovered * 10
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '可靠' : score >= 60 ? '良好' : score >= 40 ? '需改善' : '不可靠'
  return { score, level, coveredResources: covered, uncoveredResources: uncovered }
}