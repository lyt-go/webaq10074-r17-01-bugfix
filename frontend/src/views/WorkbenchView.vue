<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <a v-if="meta.key === 'preload'" class="btn" href="/reader-resource-planning.html">读者资源计划</a>
        <a v-if="meta.key === 'public_path'" class="btn" href="/route-readiness.html">公开读者路径预检</a>
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export-csv" type="button" @click="exportRows">
          导出CSV清单
        </button>
        <button class="btn" data-testid="export-json" type="button" @click="exportJSON">
          导出JSON
        </button>
        <button class="btn" data-testid="batch-confirm" type="button" @click="batchConfirmAll" :disabled="batchPending === 0">
          批量确认({{ batchPending }})
        </button>
        <button class="btn ghost" data-testid="batch-rollback" type="button" @click="batchRollbackAll" :disabled="confirmedCount === 0">
          批量撤回({{ confirmedCount }})
        </button>
      </div>
    </header>

    <details class="cross-module-panel" v-if="crossModuleData.length">
      <summary>跨模块关联数据</summary>
      <ul class="cross-list">
        <li v-for="item in crossModuleData" :key="item.label">
          <strong>{{ item.label }}</strong>：{{ item.value }}
        </li>
      </ul>
    </details>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="runAction(action, row)"
            >
              {{ action }}
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">
            暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
          </td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <footer class="page-foot">
      <span>共 {{ total }} 条{{ meta.name }}记录</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  createEntry,
  downloadEntries,
  downloadAllJSON,
  listEntries,
  moduleMeta,
  runAction as applyAction,
  batchConfirm,
  batchRollback,
} from '@/api/local-service'
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

const props = defineProps<{ moduleKey: string }>()
const meta = moduleMeta(props.moduleKey)
const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})
const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  {
    label: meta.metrics[2],
    value: rows.value.filter((row) => row.status === (meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1])).length,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)
const confirmedCount = computed(() => rows.value.filter(r => r.status === '已确认').length)
const batchPending = computed(() => rows.value.filter(r => r.status === '待确认').length)

// 跨模块关联数据展示
const crossModuleData = computed(() => {
  const items: { label: string; value: string }[] = []
  try {
    if (meta.key === 'release') {
      const versionRows = listRows('version')
      const canaryRows = listRows('canary')
      const relatedVersions = rows.value.filter(r => versionRows.some(v => String(v['旧的版本'] ?? '') === String(r['发布版本'] ?? '') || String(v['新的版本'] ?? '') === String(r['发布版本'] ?? ''))).length
      const relatedCanary = rows.value.filter(r => canaryRows.some(c => String(c['新版本号'] ?? '') === String(r['发布版本'] ?? ''))).length
      items.push({ label: '关联版本对照数', value: String(relatedVersions) })
      items.push({ label: '关联金丝雀数', value: String(relatedCanary) })
    }
    if (meta.key === 'source') {
      const cdnRows = listRows('cdn')
      const integrityRows = listRows('integrity')
      const preloadRows = listRows('preload')
      const relatedCdn = rows.value.filter(r => cdnRows.some(c => String(c['源路径'] ?? '') === String(r['资源路径'] ?? ''))).length
      const relatedIntegrity = rows.value.filter(r => integrityRows.some(i => String(i['校验对象'] ?? '') === String(r['资源路径'] ?? ''))).length
      const relatedPreload = rows.value.filter(r => preloadRows.some(p => String(p['预载资源'] ?? '') === String(r['资源路径'] ?? ''))).length
      items.push({ label: '关联CDN数', value: String(relatedCdn) })
      items.push({ label: '关联完整性校验数', value: String(relatedIntegrity) })
      items.push({ label: '关联预载清单数', value: String(relatedPreload) })
    }
    if (meta.key === 'cdn') {
      const sourceRows = listRows('source')
      const publicPathRows = listRows('public_path')
      items.push({ label: '资源清单数', value: String(sourceRows.length) })
      items.push({ label: '公开路径数', value: String(publicPathRows.length) })
    }
    if (meta.key === 'integrity') {
      const sourceRows = listRows('source')
      items.push({ label: '资源清单数', value: String(sourceRows.length) })
    }
    if (meta.key === 'canary') {
      const releaseRows = listRows('release')
      const rollback2Rows = listRows('rollback2')
      const versionRows = listRows('version')
      items.push({ label: '发布列表数', value: String(releaseRows.length) })
      items.push({ label: '回滚预案数', value: String(rollback2Rows.length) })
      items.push({ label: '版本对照数', value: String(versionRows.length) })
    }
    if (meta.key === 'version') {
      const releaseRows = listRows('release')
      const canaryRows = listRows('canary')
      items.push({ label: '发布列表数', value: String(releaseRows.length) })
      items.push({ label: '金丝雀发布数', value: String(canaryRows.length) })
    }
    if (meta.key === 'redirects') {
      const sitemapRows = listRows('sitemap')
      const robotRows = listRows('robot')
      items.push({ label: '站点地图数', value: String(sitemapRows.length) })
      items.push({ label: '抓取规则数', value: String(robotRows.length) })
    }
    if (meta.key === 'robot') {
      const sitemapRows = listRows('sitemap')
      items.push({ label: '站点地图数', value: String(sitemapRows.length) })
    }
    if (meta.key === 'header') {
      const redirectRows = listRows('redirects')
      const sitemapRows = listRows('sitemap')
      items.push({ label: '重定向规则数', value: String(redirectRows.length) })
      items.push({ label: '站点地图数', value: String(sitemapRows.length) })
    }
    if (meta.key === 'monitoring') {
      const headerRows = listRows('header')
      const redirectRows = listRows('redirects')
      items.push({ label: '响应头检查数', value: String(headerRows.length) })
      items.push({ label: '重定向规则数', value: String(redirectRows.length) })
    }
    if (meta.key === 'test2') {
      const releaseRows = listRows('release')
      const sourceRows = listRows('source')
      items.push({ label: '发布列表数', value: String(releaseRows.length) })
      items.push({ label: '资源清单数', value: String(sourceRows.length) })
    }
    if (meta.key === 'handover2') {
      const releaseRows = listRows('release')
      items.push({ label: '发布列表数', value: String(releaseRows.length) })
    }
  } catch { /* ignore */ }
  return items
})

function resetFilters() {
  filters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function exportJSON() {
  errorMessage.value = ''
  try { downloadAllJSON() } catch (error) { errorMessage.value = error instanceof Error ? error.message : 'JSON导出失败' }
}

async function batchConfirmAll() {
  errorMessage.value = ''
  try {
    const result = batchConfirm(meta.key)
    errorMessage.value = result.errors.length ? `批量确认：成功${result.processed}条，失败${result.failed}条` : `批量确认完成：处理${result.processed}条`
    await reload()
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : '批量确认失败' }
}

async function batchRollbackAll() {
  errorMessage.value = ''
  try {
    const result = batchRollback(meta.key)
    errorMessage.value = result.errors.length ? `批量撤回：成功${result.processed}条，失败${result.failed}条` : `批量撤回完成：处理${result.processed}条`
    await reload()
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : '批量撤回失败' }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const payload = await listEntries(meta.key, filters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

onMounted(reload)
</script>
