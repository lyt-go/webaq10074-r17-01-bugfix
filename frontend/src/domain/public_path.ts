import type { EntryRow } from '@/data/types'

export const MODULE = 'public_path'
export const ENTITY = '公开路径'
export const NAME = '公开路径'
export const OPERATION_TERM = "确认路径"
export const FIELDS = ["原始路径", "公开路径", "映射规则", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["原始路径", "公开路径", "映射规则"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认路径": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_RULES = ['别名映射', '代理重写', '正则替换', '固定重定向', '前缀移除', '路径拼接', '子路径挂载']
const PATH_RE = /^\/[a-zA-Z0-9_\-\/\.]*\/?$/

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['原始路径']?.trim() && !PATH_RE.test(values['原始路径'].trim())) errors.push('原始路径需以 / 开头')
  if (values['公开路径']?.trim() && !PATH_RE.test(values['公开路径'].trim())) errors.push('公开路径需以 / 开头')
  if (values['映射规则']?.trim() && !VALID_RULES.includes(values['映射规则'].trim())) errors.push(`映射规则必须为：${VALID_RULES.join('、')}`)
  if (values['原始路径']?.trim() && values['公开路径']?.trim() && values['原始路径'].trim() === values['公开路径'].trim()) errors.push('原始路径与公开路径相同，存在暴露风险')
  if (values['稿件标识']?.trim() && !/^PATH-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 PATH-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const ruleDist: Record<string, number> = {}; for (const r of rows) { ruleDist[String(r['映射规则'] ?? '未知')] = (ruleDist[String(r['映射规则'] ?? '未知')] || 0) + 1 }
  const identical = rows.filter(r => String(r['原始路径'] ?? '') === String(r['公开路径'] ?? '')).length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, ruleDist, identicalPaths: identical }
}

// 按映射规则统计
export function pathsByRule(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['映射规则'] ?? '未知')] = (d[String(r['映射规则'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function pathsByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取原始路径与公开路径相同的记录（安全风险）
export function findIdenticalPathMappings(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['原始路径'] ?? '') === String(r['公开路径'] ?? '')) }

// 检查是否有重复公开路径
export function findDuplicatePublicPaths(rows: EntryRow[]): string[] {
  const seen = new Map<string, number>(); const dupes: string[] = []
  for (const row of rows) { const p = String(row['公开路径'] ?? ''); const cnt = (seen.get(p) || 0) + 1; seen.set(p, cnt); if (cnt === 2) dupes.push(p) }
  return dupes
}

// 按映射规则分组统计
export function pathMappingGroups(rows: EntryRow[]): { rule: string; paths: number; examples: string[] }[] {
  const map = new Map<string, { paths: number; examples: string[] }>()
  for (const r of rows) {
    const rule = String(r['映射规则'] ?? '未知'); const m = map.get(rule) || { paths: 0, examples: [] }
    m.paths++; if (m.examples.length < 3) m.examples.push(`${r['原始路径'] ?? '?'} -> ${r['公开路径'] ?? '?'}`)
    map.set(rule, m)
  }
  return [...map.entries()].map(([rule, v]) => ({ rule, ...v }))
}

// 跨模块：检查原始路径是否在CDN分发中有记录
export function checkPathInCdn(sourcePath: string, cdnRows: EntryRow[]): boolean {
  return cdnRows.some(r => String(r['源路径'] ?? '').includes(sourcePath) || sourcePath.includes(String(r['源路径'] ?? '')))
}

// 跨模块：检查公开路径是否暴露了敏感内部路径
export function checkPathExposure(publicPath: string): { exposed: boolean; reason: string } {
  const sensitivePatterns = ['/admin/', '/api/internal/', '/config/', '/secret/', '/.env', '/debug/', '/swagger']
  for (const pattern of sensitivePatterns) {
    if (publicPath.includes(pattern)) return { exposed: true, reason: `公开路径包含敏感内部路径：${pattern}` }
  }
  return { exposed: false, reason: '路径安全' }
}

// 路径安全风险评估
export function evaluatePathSecurity(rows: EntryRow[]): { total: number; risk: number; safe: number; highRiskPaths: string[] } {
  const highRiskPaths: string[] = []
  for (const r of rows) {
    const op = String(r['公开路径'] ?? '')
    if (findIdenticalPathMappings([r]).length > 0) highRiskPaths.push(op)
    else { const check = checkPathExposure(op); if (check.exposed) highRiskPaths.push(op) }
  }
  return { total: rows.length, risk: highRiskPaths.length, safe: rows.length - highRiskPaths.length, highRiskPaths }
}

// 跨模块：检查公开路径是否在重定向规则中有配置
export function checkPublicPathHasRedirect(publicPath: string, redirectRows: EntryRow[]): { hasRedirect: boolean; redirects: string[] } {
  const matches = redirectRows.filter(r => String(r['来源路径'] ?? '').includes(publicPath) || publicPath.includes(String(r['来源路径'] ?? '')))
  return { hasRedirect: matches.length > 0, redirects: matches.map(r => `${r['来源路径'] ?? '?'} -> ${r['目标路径'] ?? '?'}`) }
}

// 跨模块：检查公开路径是否被禁止抓取
export function checkPublicPathBlockedByRobot(publicPath: string, robotRows: EntryRow[]): { blocked: boolean; rulePaths: string[] } {
  const matches = robotRows.filter(r => {
    const disallow = String(r['禁止列表'] ?? '')
    return disallow && (disallow.includes(publicPath) || publicPath.includes(disallow))
  })
  return { blocked: matches.length > 0, rulePaths: matches.map(r => String(r['规则路径'] ?? '')) }
}

// 公开路径映射完整性评分
export function publicPathMappingScore(rows: EntryRow[]): { score: number; level: string; riskCount: number; duplicateCount: number; recommendation: string } {
  const risk = evaluatePathSecurity(rows)
  const duplicates = findDuplicatePublicPaths(rows)
  const identical = findIdenticalPathMappings(rows)
  let score = 50
  if (rows.length > 0) {
    score -= Math.round((risk.risk / Math.max(rows.length, 1)) * 40) - Math.round((duplicates.length / Math.max(rows.length, 1)) * 20) - (identical.length * 10)
  }
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '良好' : score >= 60 ? '一般' : score >= 40 ? '存隐患' : '高风险'
  let recommendation = '路径映射配置合理'
  if (risk.risk > 0) recommendation = `发现${risk.risk}个高风险路径，需立即处理`
  return { score, level, riskCount: risk.risk, duplicateCount: duplicates.length, recommendation }
}