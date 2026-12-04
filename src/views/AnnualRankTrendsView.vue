<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";

import PageHeader from "@/components/PageHeader.vue";
import {
  getAnnualRankTrends,
  type AnnualRankTrendData
} from "@/repositories/annualLeaderboardsRepository";
import { downloadWorkbook, exportAnnualRankTrendsWorkbook } from "@/repositories/excelExportRepository";
import {
  ANNUAL_REPRESENTATIVE_COLORS,
  annualLeaderboardPath,
  annualRankDisplay,
  annualRepresentativeColor
} from "@/utils/annualLeaderboards";

const data = ref<AnnualRankTrendData | null>(null);
const loading = ref(true);
const loadError = ref("");
const exporting = ref(false);
const exportError = ref("");
const startYear = ref(0);
const endYear = ref(0);
const currentYear = ref(new Date().getFullYear());
let yearTimer = 0;
const visibleData = computed<AnnualRankTrendData>(() => ({
  years: data.value?.years.filter((year) => year >= startYear.value && year <= endYear.value) ?? [],
  rows: data.value?.rows.map((person) => ({
    ...person,
    cells: person.cells.filter((cell) => cell.year >= startYear.value && cell.year <= endYear.value)
  })) ?? []
}));
let loadVersion = 0;

function showRecentYears(): void {
  const years = data.value?.years ?? [];
  startYear.value = years[Math.max(0, years.length - 10)] ?? 0;
  endYear.value = years.at(-1) ?? 0;
}

function showAllYears(): void {
  startYear.value = data.value?.years[0] ?? 0;
  endYear.value = data.value?.years.at(-1) ?? 0;
}

async function exportTrends(): Promise<void> {
  exporting.value = true;
  exportError.value = "";
  try {
    const snapshot = visibleData.value;
    const workbook = await exportAnnualRankTrendsWorkbook(snapshot, currentYear.value);
    await downloadWorkbook(workbook, `fms2-annual-rank-trends-${snapshot.years[0]}-${snapshot.years.at(-1)}.xlsx`);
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
  currentYear.value = new Date().getFullYear();
  try {
    const nextData = await getAnnualRankTrends();
    if (version === loadVersion) {
      data.value = nextData;
      if (!nextData.years.includes(startYear.value) || !nextData.years.includes(endYear.value)) {
        showRecentYears();
      }
    }
  } catch (error) {
    if (version === loadVersion) {
      loadError.value = error instanceof Error ? error.message : "年榜走势加载失败，请重试。";
    }
  } finally {
    if (version === loadVersion) {
      loading.value = false;
    }
  }
}

onMounted(() => {
  void loadData();
  yearTimer = window.setInterval(() => { currentYear.value = new Date().getFullYear(); }, 60_000);
});
onUnmounted(() => {
  loadVersion += 1;
  window.clearInterval(yearTimer);
});
</script>

<template>
  <section class="page annual-trends-page">
    <PageHeader title="年榜走势" description="按总榜排名查看每个人历年的年榜名次。">
      <div class="header-actions">
        <RouterLink class="button" to="/settings#legacy-fms-backup">旧 FMS 备份</RouterLink>
        <RouterLink class="button" to="/annual-leaderboards">查看年榜</RouterLink>
        <button class="button" type="button" :disabled="loading" @click="loadData">刷新</button>
        <button class="button primary" type="button" :disabled="loading || exporting || !visibleData.years.length || !visibleData.rows.length" @click="exportTrends">
          {{ exporting ? "导出中" : "导出 Excel" }}
        </button>
      </div>
    </PageHeader>

    <section class="panel trends-panel" aria-label="年榜走势统计">
      <p v-if="loading" class="empty" role="status">正在加载年榜走势...</p>
      <div v-else-if="loadError" role="alert">
        <p class="trends-error">{{ loadError }}</p>
        <button class="button" type="button" @click="loadData">重新加载</button>
      </div>
      <p v-else-if="!data?.years.length" class="empty">还没有榜单，创建榜单后即可查看年榜走势。</p>
      <p v-else-if="!data.rows.length" class="empty">还没有人员，添加人员并创建榜单后即可查看年榜走势。</p>
      <template v-else>
        <div class="trends-range" aria-label="显示年份范围">
          <label>从
            <select v-model.number="startYear" class="field" aria-label="开始年份">
              <option v-for="year in data.years" :key="year" :value="year" :disabled="year > endYear">{{ year }} 年</option>
            </select>
          </label>
          <label>到
            <select v-model.number="endYear" class="field" aria-label="结束年份">
              <option v-for="year in data.years" :key="year" :value="year" :disabled="year < startYear">{{ year }} 年</option>
            </select>
          </label>
          <button class="button" type="button" @click="showRecentYears">最近 10 年</button>
          <button class="button" type="button" @click="showAllYears">全部年份</button>
        </div>
        <div class="section-title trends-summary">
          <span class="list-meta">共 {{ data.rows.length }} 人 · {{ data.years.length }} 年，当前显示 {{ startYear }}–{{ endYear }} 年</span>
          <div class="trends-legend" aria-label="年度人物顺序颜色">
            <span v-for="(color, index) in ANNUAL_REPRESENTATIVE_COLORS" :key="index" class="legend-item">
              <span class="representative-swatch" :style="{ backgroundColor: color.backgroundColor }" aria-hidden="true"></span>
              年度人物 {{ index + 1 }}
            </span>
          </div>
        </div>
        <p id="trends-help" class="list-meta trends-help">
          年份从早到晚排列；空白表示尚未上榜，OUT 表示曾上榜但该年无有效成绩。红色单元格表示该年代表人物，可点击年份查看和设置。
          导出 Excel 使用当前显示的年份范围。
          * 表示当前年度未截止，名次未定，自然年结束后自动取消。
        </p>
        <p v-if="exportError" class="trends-error" role="alert">{{ exportError }}</p>
        <div class="trends-scroll" role="region" aria-label="历年年榜名次" tabindex="0" aria-describedby="trends-help">
          <table class="trends-table" :style="{ minWidth: `${236 + visibleData.years.length * 80}px` }">
            <thead>
              <tr>
                <th class="overall-column" scope="col" rowspan="2">总榜排名</th>
                <th class="name-column" scope="col" rowspan="2">姓名</th>
                <th scope="colgroup" :colspan="visibleData.years.length">年榜记录</th>
              </tr>
              <tr>
                <th v-for="year in visibleData.years" :key="year" scope="col">
                  <RouterLink :to="annualLeaderboardPath(year)" :aria-label="`查看 ${year} 年榜`">{{ year }}</RouterLink>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="person in visibleData.rows" :key="person.personId">
                <td class="overall-column">{{ person.overallRank ?? "—" }}</td>
                <th class="name-column" scope="row">
                  <RouterLink :to="`/people/${person.personId}`">{{ person.personName }}</RouterLink>
                </th>
                <td
                  v-for="cell in person.cells"
                  :key="cell.year"
                  :class="{ 'representative-cell': cell.isRepresentative, 'out-cell': cell.rank === 'OUT' }"
                  :style="cell.isRepresentative ? annualRepresentativeColor(cell.representativeOrder ?? 1) : undefined"
                  :aria-label="`${person.personName}，${cell.year} 年，${cell.rank ?? '尚未上榜'}${cell.year === currentYear && cell.rank !== null ? '，名次未定' : ''}${cell.isRepresentative ? `，年度人物第 ${cell.representativeOrder ?? 1} 位` : ''}`"
                  :title="cell.isRepresentative ? `${cell.year} 年度人物 第${cell.representativeOrder ?? 1}位` : undefined"
                >{{ annualRankDisplay(cell.rank, cell.year, currentYear) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </section>
  </section>
</template>

<style scoped>
.annual-trends-page {
  max-width: 1600px;
  min-width: 0;
}

.trends-panel {
  min-width: 0;
}

.trends-summary {
  flex-wrap: wrap;
}

.trends-range {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.trends-range label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #657276;
  font-size: 0.875rem;
}

.trends-range .field {
  width: 110px;
}

.trends-legend {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  color: #657276;
  font-size: 0.875rem;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.representative-swatch {
  width: 14px;
  height: 14px;
  border-radius: 3px;
}

.trends-help {
  margin: 0 0 12px;
  line-height: 1.6;
}

.trends-scroll {
  max-height: 70vh;
  overflow: auto;
  border: 1px solid #d8e3e0;
  border-radius: 6px;
}

.trends-table {
  width: 100%;
  table-layout: fixed;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
}

.trends-table th,
.trends-table td {
  min-width: 80px;
  height: 38px;
  padding: 8px 12px;
  border-right: 1px solid #d8e3e0;
  border-bottom: 1px solid #d8e3e0;
  text-align: center;
  white-space: nowrap;
  background: #ffffff;
}

.trends-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  height: 40px;
  background: #edf4f1;
  font-size: 0.875rem;
  font-weight: 650;
}

.trends-table thead tr:nth-child(2) th {
  top: 40px;
}

.trends-table .overall-column {
  position: sticky;
  left: 0;
  min-width: 96px;
  width: 96px;
}

.trends-table .name-column {
  position: sticky;
  left: 96px;
  min-width: 140px;
  width: 140px;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: left;
  font-weight: 600;
}

.trends-table tbody .overall-column,
.trends-table tbody .name-column {
  z-index: 1;
}

.trends-table thead .overall-column,
.trends-table thead .name-column {
  z-index: 3;
}

.trends-table tbody tr:hover > * {
  background: var(--theme-softer);
}

.trends-table a:hover {
  color: var(--theme-color);
  text-decoration: underline;
}

.trends-table .out-cell {
  color: #657276;
  font-size: 0.85rem;
}

.trends-table td.representative-cell,
.trends-table tbody tr:hover > .representative-cell {
  font-weight: 750;
}

.trends-error {
  color: #a33131;
}
</style>
