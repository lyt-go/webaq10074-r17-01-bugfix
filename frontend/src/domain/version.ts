import type { EntryRow } from '@/data/types'

export const MODULE = 'version'
export const ENTITY = '版本对照'
export const NAME = '版本对照'
export const OPERATION_TERM = "生成对照"
export const FIELDS = ["旧的版本", "新的版本", "差异说明", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["旧的版本", "新的版本", "差异说明"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"生成对照": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const SEMVER_RE = /^\d+\.\d+\.\d+(-\w+\.?\d*)?$/
const DIFF_TYPES = ['架构变更', '功能新增', '功能修改', '功能删除', 'Bug修复', '性能优化', '安全修复', '依赖更新', '配置变更', '文档更新', '重构', '回退']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  if (values['旧的版本']?.trim() && !SEMVER_RE.test(values['旧的版本'].trim())) errors.push('旧的版本号需符合 semver 格式')
  if (values['新的版本']?.trim() && !SEMVER_RE.test(values['新的版本'].trim())) errors.push('新的版本号需符合 semver 格式')
  if (values['旧的版本']?.trim() && values['新的版本']?.trim() && values['旧的版本'].trim() === values['新的版本'].trim()) errors.push('旧的版本和新的版本号相同，无需对照')
  if (values['差异说明']?.trim() && values['差异说明'].trim().length < 5) errors.push('差异说明内容过短，需至少5个字符')
  if (values['差异说明']?.trim()) {
    const hasDiffType = DIFF_TYPES.some(t => values['差异说明'].trim().includes(t))
    if (!hasDiffType) errors.push(`差异说明需包含变更类型关键词，如：${DIFF_TYPES.slice(0, 5).join('、')}等`)
  }
  if (values['稿件标识']?.trim() && !/^VERS-\d{4}$/.test(values['稿件标识'].trim())) errors.push('稿件标识格式需为 VERS-XXXX')
  if (values['登记日期']?.trim() && !DATE_RE.test(values['登记日期'].trim())) errors.push('登记日期需符合 YYYY-MM-DD 格式')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]))
  const oldVersions = [...new Set(rows.map(r => String(r['旧的版本'] ?? '')))]
  const newVersions = [...new Set(rows.map(r => String(r['新的版本'] ?? '')))]
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus, oldVersionCount: oldVersions.length, newVersionCount: newVersions.length, uniqueVersionPairs: rows.length }
}

// 按旧的版本统计
export function versionsByOldVersion(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['旧的版本'] ?? '未知')] = (d[String(r['旧的版本'] ?? '未知')] || 0) + 1 } return d
}

// 按新的版本统计
export function versionsByNewVersion(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['新的版本'] ?? '未知')] = (d[String(r['新的版本'] ?? '未知')] || 0) + 1 } return d
}

// 按经手编辑统计
export function versionsByEditor(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['经手编辑'] ?? '未知')] = (d[String(r['经手编辑'] ?? '未知')] || 0) + 1 } return d
}

// 按差异说明中包含的变更类型统计
export function versionsByDiffType(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}
  for (const r of rows) {
    const desc = String(r['差异说明'] ?? '')
    for (const t of DIFF_TYPES) { if (desc.includes(t)) d[t] = (d[t] || 0) + 1 }
  }
  return d
}

// 检查是否有相同的版本对照
export function findDuplicateVersionPairs(rows: EntryRow[]): { oldV: string; newV: string; ids: string[] }[] {
  const pairs = new Map<string, string[]>(); const dupes: { oldV: string; newV: string; ids: string[] }[] = []
  for (const r of rows) {
    const key = `${r['旧的版本'] ?? ''}|${r['新的版本'] ?? ''}`
    const ids = pairs.get(key) || []; ids.push(String(r.id)); pairs.set(key, ids)
  }
  for (const [key, ids] of pairs) { if (ids.length > 1) { const [oldV, newV] = key.split('|'); dupes.push({ oldV, newV, ids }) } }
  return dupes
}

// 获取升级类型的版本对照（新版本号比旧的版本号大）
export function upgradeVersionPairs(rows: EntryRow[]): EntryRow[] {
  return rows.filter(r => {
    const oldV = String(r['旧的版本'] ?? '').replace(/[^\d.]/g, ''); const newV = String(r['新的版本'] ?? '').replace(/[^\d.]/g, '')
    return compareVersions(newV, oldV) > 0
  })
}

function compareVersions(a: string, b: string): number {
  const aParts = a.split('.').map(Number); const bParts = b.split('.').map(Number)
  for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) { const diff = (aParts[i] || 0) - (bParts[i] || 0); if (diff !== 0) return diff }
  return 0
}

// 获取降级类型的版本对照
export function downgradeVersionPairs(rows: EntryRow[]): EntryRow[] {
  return rows.filter(r => {
    const oldV = String(r['旧的版本'] ?? '').replace(/[^\d.]/g, ''); const newV = String(r['新的版本'] ?? '').replace(/[^\d.]/g, '')
    return compareVersions(newV, oldV) < 0
  })
}

// 按日期统计
export function versionsByDate(rows: EntryRow[]): Record<string, number> {
  const d: Record<string, number> = {}; for (const r of rows) { d[String(r['登记日期'] ?? '未知')] = (d[String(r['登记日期'] ?? '未知')] || 0) + 1 } return d
}

// 跨模块：检查版本号在发布列表中是否有记录
export function checkVersionInRelease(version: string, releaseRows: EntryRow[]): { inRelease: boolean; matched: string[] } {
  const matched = releaseRows.filter(r => String(r['发布版本'] ?? '').includes(version) || version.includes(String(r['发布版本'] ?? '')))
  return { inRelease: matched.length > 0, matched: matched.map(r => String(r['发布版本'] ?? '')) }
}

// 跨模块：检查版本号是否有金丝雀发布记录
export function checkVersionInCanary(version: string, canaryRows: EntryRow[]): { inCanary: boolean; matched: string[] } {
  const matched = canaryRows.filter(r => String(r['新版本号'] ?? '').includes(version) || version.includes(String(r['新版本号'] ?? '')))
  return { inCanary: matched.length > 0, matched: matched.map(r => String(r['新版本号'] ?? '')) }
}