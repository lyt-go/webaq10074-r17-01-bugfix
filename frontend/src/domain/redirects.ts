import type { EntryRow } from '@/data/types'

export const MODULE = 'redirects'
export const ENTITY = '重定向规则'
export const NAME = '重定向规则'
export const OPERATION_TERM = "确认重定向"
export const FIELDS = ["来源路径", "目标路径", "状态码", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["来源路径", "目标路径", "状态码"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认重定向": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_STATUS_CODES = ['301', '302', '307', '308', '410']
const PATH_RE = /^\/[a-zA-Z0-9_\-\/\.\?\#=&%]*\/?$/

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['来源路径']?.trim() && !PATH_RE.test(values['来源路径'].trim())) errors.push('来源路径需以 / 开头')
  if (values['目标路径']?.trim() && !PATH_RE.test(values['目标路径'].trim())) errors.push('目标路径需以 / 开头')
  if (values['状态码']?.trim() && !VALID_STATUS_CODES.includes(values['状态码'].trim())) errors.push(`状态码必须为：${VALID_STATUS_CODES.join('、')}`)
  if (values['来源路径']?.trim() && values['目标路径']?.trim() && values['来源路径'].trim() === values['目标路径'].trim()) errors.push('来源路径与目标路径相同，会造成重定向循环')
  if (values['稿件标识']?.trim() && !/^REDR-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 REDR-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const codeDist: Record<string, number> = {}; for (const r of rows) { codeDist[String(r['状态码'] ?? '未知')] = (codeDist[String(r['状态码'] ?? '未知')] || 0) + 1 }
  const selfRef = rows.filter(r => String(r['来源路径'] ?? '') === String(r['目标路径'] ?? '')).length
  const isPermanent = rows.filter(r => String(r['状态码'] ?? '') === '301' || String(r['状态码'] ?? '') === '308').length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, codeDist, selfRefCount: selfRef, permanentRedirects: isPermanent }
}

// 按状态码统计
export function redirectsByStatusCode(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['状态码'] ?? '未知')] = (d[String(r['状态码'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function redirectsByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 检查重定向循环
export function findRedirectLoops(rows: EntryRow[]): { source: string; target: string; ids: string[] }[] {
  const loops: { source: string; target: string; ids: string[] }[] = []
  for (let i = 0; i < rows.length; i++) {
    const src = String(rows[i]['来源路径'] ?? '')
    if (src === String(rows[i]['目标路径'] ?? '')) { loops.push({ source: src, target: src, ids: [String(rows[i].id)] }); continue }
    for (let j = i + 1; j < rows.length; j++) {
      if (String(rows[i]['来源路径'] ?? '') === String(rows[j]['目标路径'] ?? '') && String(rows[i]['目标路径'] ?? '') === String(rows[j]['来源路径'] ?? '')) {
        loops.push({ source: src, target: String(rows[i]['目标路径'] ?? ''), ids: [String(rows[i].id), String(rows[j].id)] })
      }
    }
  }
  return loops
}

// 获取301永久重定向（持久性的重定向）
export function permanentRedirects(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['状态码'] ?? '') === '301' || String(r['状态码'] ?? '') === '308') }

// 获取302临时重定向
export function temporaryRedirects(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['状态码'] ?? '') === '302' || String(r['状态码'] ?? '') === '307') }

// 获取Gone(410)状态
export function goneResources(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['状态码'] ?? '') === '410') }

// 按状态码和类型分析
export function redirectTypeAnalysis(rows: EntryRow[]): { permanent: number; temporary: number; gone: number; permanentRatio: string } {
  const p = permanentRedirects(rows).length; const t = temporaryRedirects(rows).length; const g = goneResources(rows).length
  return { permanent: p, temporary: t, gone: g, permanentRatio: rows.length > 0 ? ((p / rows.length) * 100).toFixed(1) + '%' : '0%' }
}

// 跨模块：检查重定向来源路径是否在站点地图中
export function checkRedirectSourceInSitemap(sourcePath: string, sitemapRows: EntryRow[]): { inSitemap: boolean; matchedPaths: string[] } {
  const matched = sitemapRows.filter(r => sourcePath.includes(String(r['入口路径'] ?? '')) || String(r['入口路径'] ?? '').includes(sourcePath))
  return { inSitemap: matched.length > 0, matchedPaths: matched.map(r => String(r['入口路径'] ?? '')) }
}

// 跨模块：检查重定向是否与抓取规则冲突
export function checkRedirectAgainstRobot(sourcePath: string, robotRows: EntryRow[]): { conflict: boolean; rules: string[] } {
  const conflicts = robotRows.filter(r => {
    const disallow = String(r['禁止列表'] ?? '')
    return disallow.includes(sourcePath) || sourcePath.includes(disallow)
  })
  return { conflict: conflicts.length > 0, rules: conflicts.map(r => String(r['规则路径'] ?? '')) }
}

// 跨模块：检查重定向来源路径是否为公开路径
export function checkRedirectSourceIsPublic(sourcePath: string, publicPathRows: EntryRow[]): { isPublic: boolean; publicPaths: string[] } {
  const matches = publicPathRows.filter(r => String(r['原始路径'] ?? '').includes(sourcePath) || sourcePath.includes(String(r['原始路径'] ?? '')))
  return { isPublic: matches.length > 0, publicPaths: matches.map(r => String(r['公开路径'] ?? '')) }
}

// 重定向规则健康度评分
export function redirectHealthScore(rows: EntryRow[]): { score: number; level: string; loops: number; selfRefs: number; permanentCount: number; temporaryCount: number } {
  const loops = findRedirectLoops(rows)
  const selfRefs = rows.filter(r => String(r['来源路径'] ?? '') === String(r['目标路径'] ?? '')).length
  const p = permanentRedirects(rows).length; const t = temporaryRedirects(rows).length
  let score = 50
  if (rows.length > 0) score -= loops.length * 15 - selfRefs * 10
  score = Math.max(0, Math.min(100, score))
  const level = score >= 80 ? '健康' : score >= 60 ? '一般' : score >= 40 ? '需关注' : '严重异常'
  return { score, level, loops: loops.length, selfRefs, permanentCount: p, temporaryCount: t }
}

// 脚本跳转链深度分析
export function redirectChainDepth(rows: EntryRow[]): { maxDepth: number; avgDepth: string; recommendations: string[] } {
  const recommendations: string[] = []
  const pathMap = new Map<string, string>()
  for (const r of rows) pathMap.set(String(r['来源路径'] ?? ''), String(r['目标路径'] ?? ''))
  let maxDepth = 0; let totalDepth = 0; let chainCount = 0
  for (const r of rows) {
    let depth = 0; let current = String(r['来源路径'] ?? ''); const visited = new Set<string>()
    while (pathMap.has(current) && !visited.has(current)) {
      visited.add(current); current = pathMap.get(current)!; depth++
    }
    if (depth > 0) { chainCount++; totalDepth += depth + 1 }
    maxDepth = Math.max(maxDepth, depth + 1)
  }
  const avgDepth = chainCount > 0 ? (totalDepth / chainCount).toFixed(1) : '0'
  if (maxDepth > 3) recommendations.push(`存在超过3层深度的重定向链，建议简化`)
  return { maxDepth, avgDepth, recommendations }
}