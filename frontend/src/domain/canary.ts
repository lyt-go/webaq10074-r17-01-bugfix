import type { EntryRow } from '@/data/types'

export const MODULE = 'canary'
export const ENTITY = '金丝雀发布'
export const NAME = '金丝雀发布'
export const OPERATION_TERM = "确认金丝雀"
export const FIELDS = ["新版本号", "流量比例", "观察时长", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["新版本号", "流量比例", "观察时长"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认金丝雀": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const SEMVER_RE = /^\d+\.\d+\.\d+(-\w+\.?\d*)?$/
const TRAFFIC_RE = /^\d{1,3}%$/
const OBSERVATION_DURATIONS = ['30m', '1h', '2h', '4h', '8h', '24h', '48h', '72h', '7d']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['新版本号']?.trim() && !SEMVER_RE.test(values['新版本号'].trim())) errors.push('新版本号需符合 semver 格式，如 3.2.0')
  if (values['流量比例']?.trim() && !TRAFFIC_RE.test(values['流量比例'].trim())) errors.push('流量比例需为百分比格式，如 10%、50%、100%')
  if (values['观察时长']?.trim() && !OBSERVATION_DURATIONS.includes(values['观察时长'].trim())) errors.push(`观察时长必须为：${OBSERVATION_DURATIONS.join('、')}`)
  if (values['流量比例']?.trim()) {
    const pct = parseInt(String(values['流量比例']).replace('%', ''))
    if (pct < 1 || pct > 100) errors.push('流量比例需在 1%-100% 之间')
    if (pct > 50) errors.push('建议金丝雀发布流量比例不超过50%')
  }
  if (values['稿件标识']?.trim() && !/^CANA-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 CANA-XXXX')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const durationDist: Record<string, number> = {}; for (const r of rows) { durationDist[String(r['观察时长'] ?? '未知')] = (durationDist[String(r['观察时长'] ?? '未知')] || 0) + 1 }
  const highTraffic = rows.filter(r => { const pct = parseInt(String(r['流量比例'] ?? '0%').replace('%', '')); return pct > 50 }).length
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, durationDist, highTrafficPct: highTraffic, versionSet: [...new Set(rows.map(r => String(r['新版本号'] ?? '')))] }
}

// 按新版本号统计
export function canaryByVersion(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['新版本号'] ?? '未知')] = (d[String(r['新版本号'] ?? '未知')] || 0) + 1 } return d
}

// 按流量比例统计
export function canaryByTraffic(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['流量比例'] ?? '未知')] = (d[String(r['流量比例'] ?? '未知')] || 0) + 1 } return d
}

// 按观察时长统计
export function canaryByDuration(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['观察时长'] ?? '未知')] = (d[String(r['观察时长'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function canaryByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 获取高风险金丝雀（流量 > 50%）
export function highTrafficCanary(rows: EntryRow[]): EntryRow[] { return rows.filter(r => { const pct = parseInt(String(r['流量比例'] ?? '0%').replace('%', '')); return pct > 50 }) }

// 获取长时间观察的金丝雀（>= 24h）
export function longObservationCanary(rows: EntryRow[]): EntryRow[] { return rows.filter(r => { const dur = String(r['观察时长'] ?? ''); return dur === '24h' || dur === '48h' || dur === '72h' || dur === '7d' }) }

// 获取短时间观察的金丝雀（<= 2h）
export function shortObservationCanary(rows: EntryRow[]): EntryRow[] { return rows.filter(r => { const dur = String(r['观察时长'] ?? ''); return dur === '30m' || dur === '1h' || dur === '2h' }) }

// 按日期统计
export function canaryByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 金丝雀风险评估
export function canaryRiskAssessment(rows: EntryRow[]): { safe: number; moderate: number; risky: number; total: number; overallRisk: string } {
  let safe = 0; let moderate = 0; let risky = 0
  for (const r of rows) {
    const pct = parseInt(String(r['流量比例'] ?? '0%').replace('%', '')); const dur = String(r['观察时长'] ?? '')
    if (pct <= 10 && (dur === '24h' || dur === '48h' || dur === '72h')) safe++
    else if (pct > 30 || dur === '30m' || dur === '1h') risky++
    else moderate++
  }
  let overallRisk = '低'; if (risky > safe) overallRisk = '高'; else if (risky > 0) overallRisk = '中'
  return { safe, moderate, risky, total: rows.length, overallRisk }
}

// 跨模块：检查金丝雀版本是否在发布列表中有记录
export function checkCanaryInRelease(version: string, releaseRows: EntryRow[]): { inRelease: boolean; matchedVersions: string[] } {
  const matches = releaseRows.filter(r => String(r['发布版本'] ?? '').includes(version) || version.includes(String(r['发布版本'] ?? '')))
  return { inRelease: matches.length > 0, matchedVersions: matches.map(r => String(r['发布版本'] ?? '')) }
}

// 跨模块：检查版本是否有回滚预案
export function checkCanaryHasRollback(version: string, rollbackRows: EntryRow[]): { hasRollback: boolean; plans: string[] } {
  const matches = rollbackRows.filter(r => String(r['预案对象'] ?? '').includes(version) || version.includes(String(r['预案对象'] ?? '')))
  return { hasRollback: matches.length > 0, plans: matches.map(r => String(r['预案对象'] ?? '')) }
}