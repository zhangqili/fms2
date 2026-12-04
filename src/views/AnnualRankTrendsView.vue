<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";

import PageHeader from "@/components/PageHeader.vue";
import {
  getAnnualRankTrends,
  type AnnualRankTrendData
} from "@/repositories/annualLeaderboardsRepository";
import { annualLeaderboardPath } from "@/utils/annualLeaderboards";

const data = ref<AnnualRankTrendData | null>(null);
const loading = ref(true);
const loadError = ref("");
let loadVersion = 0;

async function loadData(): Promise<void> {
  const version = ++loadVersion;
  loading.value = true;
  loadError.value = "";
  try {
    const nextData = await getAnnualRankTrends();
    if (version === loadVersion) {
      data.value = nextData;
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

onMounted(() => { void loadData(); });
onUnmounted(() => { loadVersion += 1; });
</script>

<template>
  <section class="page annual-trends-page">
    <PageHeader title="年榜走势" description="按总榜排名查看每个人历年的年榜名次。">
      <div class="header-actions">
        <RouterLink class="button" to="/annual-leaderboards">查看年榜</RouterLink>
        <button class="button" type="button" :disabled="loading" @click="loadData">刷新</button>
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
        <div class="section-title trends-summary">
          <span class="list-meta">共 {{ data.rows.length }} 人 · {{ data.years.length }} 年</span>
          <span class="trends-legend"><span class="representative-swatch" aria-hidden="true"></span>年度人物</span>
        </div>
        <p id="trends-help" class="list-meta trends-help">
          年份从早到晚排列；空白表示尚未上榜，OUT 表示曾上榜但该年无有效成绩。红色单元格表示该年代表人物，可点击年份查看和设置。
        </p>
        <div class="trends-scroll" role="region" aria-label="历年年榜名次" tabindex="0" aria-describedby="trends-help">
          <table class="trends-table" :style="{ minWidth: `${236 + data.years.length * 80}px` }">
            <thead>
              <tr>
                <th class="overall-column" scope="col" rowspan="2">总榜排名</th>
                <th class="name-column" scope="col" rowspan="2">姓名</th>
                <th scope="colgroup" :colspan="data.years.length">年榜记录</th>
              </tr>
              <tr>
                <th v-for="year in data.years" :key="year" scope="col">
                  <RouterLink :to="annualLeaderboardPath(year)" :aria-label="`查看 ${year} 年榜`">{{ year }}</RouterLink>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="person in data.rows" :key="person.personId">
                <td class="overall-column">{{ person.overallRank ?? "—" }}</td>
                <th class="name-column" scope="row">
                  <RouterLink :to="`/people/${person.personId}`">{{ person.personName }}</RouterLink>
                </th>
                <td
                  v-for="cell in person.cells"
                  :key="cell.year"
                  :class="{ 'representative-cell': cell.isRepresentative, 'out-cell': cell.rank === 'OUT' }"
                  :aria-label="`${person.personName}，${cell.year} 年，${cell.rank ?? '尚未上榜'}${cell.isRepresentative ? '，年度人物' : ''}`"
                  :title="cell.isRepresentative ? `${cell.year} 年度人物` : undefined"
                >{{ cell.rank }}</td>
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

.trends-legend {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #657276;
  font-size: 0.875rem;
}

.representative-swatch {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background: #c62828;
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
  color: #ffffff;
  background: #c62828;
  font-weight: 750;
}

.trends-error {
  color: #a33131;
}
</style>
