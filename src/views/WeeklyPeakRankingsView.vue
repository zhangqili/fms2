<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";

import PageHeader from "@/components/PageHeader.vue";
import { downloadWorkbook, exportWeeklyPeakRankingsWorkbook, weeklyPeakRankingsExportFilename } from "@/repositories/excelExportRepository";
import { getWeeklyPeakRankings, type WeeklyPeakRankingRow } from "@/repositories/weeklyPeakRankingsRepository";
import { displayDate } from "@/utils/dates";

const rows = ref<WeeklyPeakRankingRow[]>([]);
const loading = ref(true);
const loadError = ref("");
const exporting = ref(false);
const exportError = ref("");
const query = ref("");
const page = ref(1);
const pageSize = 100;
const scoreFormatter = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 10 });
let loadVersion = 0;

const filteredRows = computed(() => {
  const term = query.value.trim().toLocaleLowerCase("zh-CN");
  if (!term) {
    return rows.value;
  }
  return rows.value.filter((row) =>
    `${row.personName} ${row.leaderboardTitle} ${row.leaderboardDate ?? ""}`.toLocaleLowerCase("zh-CN").includes(term)
  );
});
const pageCount = computed(() => Math.max(1, Math.ceil(filteredRows.value.length / pageSize)));
const visibleRows = computed(() => filteredRows.value.slice((page.value - 1) * pageSize, page.value * pageSize));

async function exportRankings(): Promise<void> {
  if (loading.value || exporting.value || loadError.value || !filteredRows.value.length) {
    return;
  }
  const snapshot = filteredRows.value;
  exporting.value = true;
  exportError.value = "";
  try {
    const workbook = await exportWeeklyPeakRankingsWorkbook(snapshot);
    await downloadWorkbook(workbook, weeklyPeakRankingsExportFilename());
  } catch (error) {
    exportError.value = error instanceof Error ? error.message : "导出失败，请重试。";
  } finally {
    exporting.value = false;
  }
}

async function loadData(): Promise<void> {
  const version = ++loadVersion;
  loading.value = true;
  loadError.value = "";
  exportError.value = "";
  try {
    const nextRows = await getWeeklyPeakRankings();
    if (version === loadVersion) {
      rows.value = nextRows;
      page.value = 1;
    }
  } catch (error) {
    if (version === loadVersion) {
      loadError.value = error instanceof Error ? error.message : "单周峰值排名加载失败，请重试。";
    }
  } finally {
    if (version === loadVersion) {
      loading.value = false;
    }
  }
}

watch(query, () => { page.value = 1; });
onMounted(() => { void loadData(); });
onUnmounted(() => { loadVersion += 1; });
</script>

<template>
  <section class="page weekly-peaks-page">
    <PageHeader title="单周峰值点数排名" description="每期榜单算一周，每个人在不同周的点数分别参与排名。">
      <div class="header-actions">
        <RouterLink class="button" to="/leaderboards">查看榜单</RouterLink>
        <button class="button" type="button" :disabled="loading" @click="loadData">刷新</button>
        <button class="button primary" type="button" :disabled="loading || exporting || !!loadError || !filteredRows.length" @click="exportRankings">
          {{ exporting ? "导出中" : "导出 Excel" }}
        </button>
      </div>
    </PageHeader>

    <section class="panel weekly-peaks-panel" aria-label="单周峰值点数统计">
      <p v-if="loading" class="empty" role="status">正在加载单周峰值排名...</p>
      <div v-else-if="loadError" role="alert">
        <p class="weekly-peaks-error">{{ loadError }}</p>
        <button class="button" type="button" @click="loadData">重新加载</button>
      </div>
      <p v-else-if="!rows.length" class="empty">还没有有效的单周成绩，保存榜单后即可查看。</p>
      <template v-else>
        <div class="toolbar weekly-peaks-toolbar">
          <input v-model="query" class="field" type="search" placeholder="搜索姓名、榜单或日期" aria-label="搜索单周成绩" />
          <span class="list-meta" role="status">共 {{ filteredRows.length }} 条单周记录</span>
        </div>
        <p id="weekly-peaks-help" class="list-meta weekly-peaks-help">
          按点数从高到低连续排名，同分时日期早的排前面。每人每期计入一次，搜索保留历史总排名，导出包含当前搜索结果的全部分页。
        </p>
        <p v-if="exportError" class="weekly-peaks-error" role="alert">{{ exportError }}</p>
        <p v-if="!filteredRows.length" class="empty">未找到匹配的单周记录。</p>
        <div v-else class="weekly-peaks-scroll" role="region" aria-label="单周峰值点数排行榜" aria-describedby="weekly-peaks-help" tabindex="0">
          <table class="weekly-peaks-table">
            <colgroup>
              <col style="width: 72px" />
              <col style="width: 112px" />
              <col style="width: 104px" />
              <col />
              <col style="width: 88px" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">点数排名</th>
                <th scope="col">姓名</th>
                <th scope="col">单周点数</th>
                <th scope="col">榜单日期 / 标题</th>
                <th scope="col">当期名次</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in visibleRows" :key="row.entryId">
                <td>{{ row.rank }}</td>
                <td><RouterLink :to="`/people/${row.personId}`">{{ row.personName }}</RouterLink></td>
                <td class="weekly-peak-score">{{ scoreFormatter.format(row.score) }}</td>
                <td>
                  <RouterLink :to="`/leaderboards/${row.leaderboardId}`" class="weekly-peak-board" :title="row.leaderboardTitle">
                    <span>{{ displayDate(row.leaderboardDate) }}</span>
                    <span v-if="row.leaderboardTitle" class="list-meta">{{ row.leaderboardTitle }}</span>
                  </RouterLink>
                </td>
                <td>{{ row.weeklyRank }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <nav v-if="pageCount > 1" class="weekly-peaks-pagination" aria-label="单周峰值排名分页">
          <button class="button" type="button" :disabled="page === 1" @click="page -= 1">上一页</button>
          <span class="list-meta" role="status">第 {{ page }} / {{ pageCount }} 页，每页 {{ pageSize }} 条</span>
          <button class="button" type="button" :disabled="page === pageCount" @click="page += 1">下一页</button>
        </nav>
      </template>
    </section>
  </section>
</template>

<style scoped>
.weekly-peaks-page,
.weekly-peaks-panel {
  min-width: 0;
}

.weekly-peaks-toolbar {
  align-items: center;
  margin-bottom: 8px;
}

.weekly-peaks-toolbar .field {
  flex: 1;
  width: 100%;
}

.weekly-peaks-help {
  margin: 0 0 8px;
  font-size: 0.75rem;
  line-height: 1.5;
}

.weekly-peaks-scroll {
  max-height: 70vh;
  overflow: auto;
  border: 1px solid #d8e3e0;
  border-radius: 6px;
}

.weekly-peaks-table {
  width: 100%;
  table-layout: fixed;
  min-width: 600px;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
  font-size: 0.8125rem;
  line-height: 1.35;
}

.weekly-peaks-table th,
.weekly-peaks-table td {
  padding: 6px 8px;
  border-bottom: 1px solid #edf2f0;
  text-align: right;
}

.weekly-peaks-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  color: #657276;
  background: #edf4f1;
  font-size: 0.75rem;
  white-space: nowrap;
}

.weekly-peaks-table :is(th, td):nth-child(2),
.weekly-peaks-table :is(th, td):nth-child(4) {
  text-align: left;
  overflow-wrap: anywhere;
}

.weekly-peaks-table tbody tr:hover {
  background: var(--theme-softer);
}

.weekly-peaks-table a:hover {
  color: var(--theme-color);
  text-decoration: underline;
}

.weekly-peak-score {
  color: var(--theme-color);
  font-weight: 750;
  overflow-wrap: anywhere;
}

.weekly-peak-board {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.weekly-peak-board > span:first-child {
  flex-shrink: 0;
}

.weekly-peak-board .list-meta {
  min-width: 0;
  overflow: hidden;
  font-size: 0.75rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.weekly-peaks-page :deep(.page-header h1) {
  font-size: 1.6rem;
}

.weekly-peaks-page :deep(.page-header p) {
  font-size: 0.875rem;
}

.weekly-peaks-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 14px;
}

.weekly-peaks-error {
  color: #a33131;
}
</style>
