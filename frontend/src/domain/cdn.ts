import type { EntryRow } from '@/data/types'

export const MODULE = 'cdn'
export const ENTITY = 'CDN分发'
export const NAME = 'CDN分发'
export const OPERATION_TERM = "确认CDN"
export const FIELDS = ["分节点", "源路径", "缓存策略", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["分节点", "源路径", "缓存策略"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认CDN": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VALID_NODES = ['华东节点', '华南节点', '华北节点', '西南节点', '海外节点', '全节点']
const VALID_CACHE_POLICIES = ['永久缓存', '30天', '7天', '24小时', '12小时', '不缓存', '继承上级']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['分节点']?.trim() && !VALID_NODES.includes(values['分节点'].trim())) errors.push(`分节点必须为：${VALID_NODES.join('、')}`)
  if (values['缓存策略']?.trim() && !VALID_CACHE_POLICIES.includes(values['缓存策略'].trim())) errors.push(`缓存策略必须为：${VALID_CACHE_POLICIES.join('、')}`)
  if (values['源路径']?.trim() && !values['源路径'].trim().startsWith('/')) errors.push('源路径需以 / 开头')
  if (values['稿件标识']?.trim() && !/^CDNP-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 CDNP-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const nodeDist: Record<string, number> = {}; for (const r of rows) { nodeDist[String(r['分节点'] ?? '未知')] = (nodeDist[String(r['分节点'] ?? '未知')] || 0) + 1 }
  const policyDist: Record<string, number> = {}; for (const r of rows) { policyDist[String(r['缓存策略'] ?? '未知')] = (policyDist[String(r['缓存策略'] ?? '未知')] || 0) + 1 }
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, nodeDist, policyDist }
}

// 按分节点统计
export function cdnByNode(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['分节点'] ?? '未知')] = (d[String(r['分节点'] ?? '未知')] || 0) + 1 } return d
}

// 按缓存策略统计
export function cdnByCachePolicy(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['缓存策略'] ?? '未知')] = (d[String(r['缓存策略'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function cdnByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 检查是否有重复源路径
export function findDuplicateSourcePaths(rows: EntryRow[]): string[] {
  const seen = new Map<string, number>(); const dupes: string[] = []
  for (const row of rows) { const p = String(row['源路径'] ?? ''); const cnt = (seen.get(p) || 0) + 1; seen.set(p, cnt); if (cnt === 2) dupes.push(p) }
  return dupes
}

// 获取某节点的所有CDN配置
export function cdnByNodeName(rows: EntryRow[], nodeName: string): EntryRow[] { return rows.filter(r => String(r['分节点'] ?? '') === nodeName) }

// 按节点和策略交叉分析
export function cdnCrossAnalysis(rows: EntryRow[]): { node: string; policy: string; count: number }[] {
  const map = new Map<string, number>()
  for (const r of rows) { const key = `${r['分节点'] ?? '未知'}|${r['缓存策略'] ?? '未知'}`; map.set(key, (map.get(key) || 0) + 1) }
  return [...map.entries()].map(([key, count]) => { const [node, policy] = key.split('|'); return { node, policy, count } })
}

// 跨模块：检查CDN源路径是否在资源清单中有记录
export function checkCdnAgainstSource(sourcePath: string, sourceRows: EntryRow[]): boolean {
  return sourceRows.some(r => String(r['资源路径'] ?? '').includes(sourcePath) || sourcePath.includes(String(r['资源路径'] ?? '')))
}

// 跨模块：检查CDN源路径是否在公开路径中有记录
export function checkCdnAgainstPublicPath(sourcePath: string, publicPathRows: EntryRow[]): { mapped: boolean; publicPath: string } {
  const match = publicPathRows.find(r => String(r['原始路径'] ?? '') === sourcePath || sourcePath.includes(String(r['原始路径'] ?? '')))
  return { mapped: !!match, publicPath: String(match?.['公开路径'] ?? '未映射') }
}

// 获取缓存覆盖率
export function cacheCoverage(rows: EntryRow[]): { cached: number; notCached: number; rate: string } {
  const cached = rows.filter(r => String(r['缓存策略'] ?? '') !== '不缓存').length
  return { cached, notCached: rows.length - cached, rate: rows.length > 0 ? ((cached / rows.length) * 100).toFixed(1) + '%' : '0%' }
}

// 跨模块：检查CDN源路径是否有完整性校验记录
export function checkCdnIntegrityCoverage(sourcePath: string, integrityRows: EntryRow[]): { verified: boolean; algorithm: string; result: string } {
  const match = integrityRows.find(r => String(r['校验对象'] ?? '').includes(sourcePath) || sourcePath.includes(String(r['校验对象'] ?? '')))
  return { verified: !!match, algorithm: String(match?.['校验算法'] ?? '未知'), result: String(match?.['校验结果'] ?? '未校验') }
}

// 按来源路径分组分析CDN分布
export function cdnDistributionAnalysis(rows: EntryRow[]): { path: string; nodes: string[]; cachePolicies: string[]; nodeCount: number }[] {
  const map = new Map<string, { nodes: Set<string>; cachePolicies: Set<string> }>()
  for (const r of rows) {
    const path = String(r['源路径'] ?? '')
    const m = map.get(path) || { nodes: new Set<string>(), cachePolicies: new Set<string>() }
    m.nodes.add(String(r['分节点'] ?? '')); m.cachePolicies.add(String(r['缓存策略'] ?? '')); map.set(path, m)
  }
  return [...map.entries()].map(([path, v]) => ({ path, nodes: [...v.nodes], cachePolicies: [...v.cachePolicies], nodeCount: v.nodes.size }))
}

// CDN节点负载均衡评估
export function cdnLoadBalance(rows: EntryRow[]): { balanceScore: number; level: string; maxNodeLoad: number; minNodeLoad: number; nodesCount: number } {
  const nodeDist = cdnByNode(rows); const counts = Object.values(nodeDist)
  if (counts.length === 0) return { balanceScore: 0, level: '无数据', maxNodeLoad: 0, minNodeLoad: 0, nodesCount: 0 }
  const max = Math.max(...counts); const min = Math.min(...counts)
  const avg = counts.reduce((s, c) => s + c, 0) / counts.length; const score = max > 0 ? Math.round((avg / max) * 100) : 100
  const level = score >= 80 ? '均衡' : score >= 50 ? '一般' : '不均衡'
  return { balanceScore: score, level, maxNodeLoad: max, minNodeLoad: min, nodesCount: counts.length }
}