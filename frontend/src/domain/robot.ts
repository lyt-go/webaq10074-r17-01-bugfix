import type { EntryRow } from '@/data/types'

export const MODULE = 'robot'
export const ENTITY = '抓取规则'
export const NAME = '抓取规则'
export const OPERATION_TERM = "确认抓取"
export const FIELDS = ["规则路径", "允许列表", "禁止列表", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["规则路径", "允许列表", "禁止列表"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认抓取": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_BOTS = ['*', 'Googlebot', 'Bingbot', 'Baiduspider', 'Sogouspider', '360Spider', 'YandexBot', 'DuckDuckBot', 'Applebot', 'Slurp']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['规则路径']?.trim() && !values['规则路径'].trim().startsWith('/')) errors.push('规则路径需以 / 开头')
  if (values['允许列表']?.trim() && !values['允许列表'].trim()) errors.push('允许列表不能为空')
  if (values['禁止列表']?.trim() && !values['禁止列表'].trim()) errors.push('禁止列表不能为空')
  if (values['允许列表']?.trim() && values['禁止列表']?.trim() && values['允许列表'].trim().includes(values['禁止列表'].trim())) errors.push('允许列表和禁止列表存在重叠')
  if (values['稿件标识']?.trim() && !/^ROBT-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 ROBT-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const botDist: Record<string, number> = {}; for (const r of rows) {
    const allow = String(r['允许列表'] ?? ''); const disallow = String(r['禁止列表'] ?? '')
    for (const bot of VALID_BOTS) { if (allow.includes(bot) || disallow.includes(bot)) botDist[bot] = (botDist[bot] || 0) + 1 }
  }
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, botReferences: botDist }
}

// 按规则路径分类
export function robotRulesByPath(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['规则路径'] ?? '未知')] = (d[String(r['规则路径'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function robotRulesByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 检查规则是否禁止所有爬虫（*）
export function blocksAllBots(rows: EntryRow[]): EntryRow[] { return rows.filter(r => String(r['禁止列表'] ?? '').includes('*') && String(r['允许列表'] ?? '').includes('/')) }

// 检查允许和禁止列表是否有重叠
export function findOverlapRules(rows: EntryRow[]): { id: string; overlapping: string[] }[] {
  const results: { id: string; overlapping: string[] }[] = []
  for (const r of rows) {
    const allow = String(r['允许列表'] ?? ''); const disallow = String(r['禁止列表'] ?? ''); const overlapping: string[] = []
    for (const bot of VALID_BOTS) { if (allow.includes(bot) && disallow.includes(bot)) overlapping.push(bot) }
    if (overlapping.length) results.push({ id: String(r.id), overlapping })
  }
  return results
}

// 检查特定路径是否被禁止抓取
export function isPathDisallowed(path: string, rows: EntryRow[]): { disallowed: boolean; rules: string[] } {
  const matched = rows.filter(r => String(r['禁止列表'] ?? '').includes(path) || path.includes(String(r['禁止列表'] ?? '')))
  return { disallowed: matched.length > 0, rules: matched.map(r => String(r['规则路径'] ?? '')) }
}

// 按日期统计
export function robotRulesByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 跨模块：检查规则路径是否在站点地图中
export function checkRobotPathInSitemap(rulePath: string, sitemapRows: EntryRow[]): { inSitemap: boolean; matchedPaths: string[] } {
  const matched = sitemapRows.filter(r => rulePath.includes(String(r['入口路径'] ?? '')) || String(r['入口路径'] ?? '').includes(rulePath))
  return { inSitemap: matched.length > 0, matchedPaths: matched.map(r => String(r['入口路径'] ?? '')) }
}

// 跨模块：检查规则路径是否有重定向记录
export function checkRobotPathAgainstRedirect(rulePath: string, redirectRows: EntryRow[]): { hasRedirect: boolean; redirects: string[] } {
  const matched = redirectRows.filter(r => String(r['来源路径'] ?? '').includes(rulePath) || rulePath.includes(String(r['来源路径'] ?? '')))
  return { hasRedirect: matched.length > 0, redirects: matched.map(r => `${r['来源路径'] ?? ''} -> ${r['目标路径'] ?? ''} (${r['状态码'] ?? '?'})`) }
}

// 规则宽松程度分析
export function robotRuleStrictnessAnalysis(rows: EntryRow[]): { strict: number; lenient: number; blocked: number; openCount: number } {
  let strict = 0; let lenient = 0; let openCount = 0
  for (const r of rows) {
    const disallow = String(r['禁止列表'] ?? '')
    if (disallow.includes('*') || disallow.length > 100) strict++
    else if (disallow.length < 20) lenient++
    if (String(r['禁止列表'] ?? '').trim().length === 0) openCount++
  }
  return { strict, lenient, blocked: strict, openCount }
}

// 跨模块：检查规则路径是否有对应的重定向记录（互斥场景）
export function checkRobotPathHasExclusiveRedirect(rulePath: string, redirectRows: EntryRow[]): { hasRedirect: boolean; isProblematic: boolean; redirects: string[] } {
  const matches = redirectRows.filter(r => {
    const source = String(r['来源路径'] ?? '')
    return source.includes(rulePath) || rulePath.includes(source)
  })
  const problematic = matches.some(r => {
    const source = String(r['来源路径'] ?? '')
    return rulePath.startsWith('/dist/') || rulePath.startsWith('/api/')
  })
  return { hasRedirect: matches.length > 0, isProblematic: problematic, redirects: matches.map(r => `${r['来源路径'] ?? '?'} -> ${r['目标路径'] ?? '?'}`) }
}

// 搜索引擎可见性分析
export function robotVisibilityAnalysis(rows: EntryRow[]): { visible: number; restricted: number; fullyBlocked: number; seoImpact: string } {
  let visible = 0; let restricted = 0; let fullyBlocked = 0
  for (const r of rows) {
    const allow = String(r['允许列表'] ?? ''); const disallow = String(r['禁止列表'] ?? '')
    if (disallow.includes('*') && !allow.includes('Googlebot') && !allow.includes('Bingbot')) fullyBlocked++
    else if (disallow.includes('*') && (allow.includes('Googlebot') || allow.includes('Bingbot'))) restricted++
    else visible++
  }
  let seoImpact = '良好'
  if (fullyBlocked > visible) seoImpact = '严重影响'
  else if (fullyBlocked > restricted) seoImpact = '需关注'
  return { visible, restricted, fullyBlocked, seoImpact }
}