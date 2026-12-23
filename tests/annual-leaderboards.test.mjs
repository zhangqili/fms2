import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";
import { createPinia } from "pinia";

let vite;
let calculateAnnualLeaderboard;
let calculateAnnualRankTrends;
let calculatePersonOverallMetrics;
let useWorkspaceTabsStore;
let workspaceTabFallbackPath;
let parseAnnualLeaderboardYear;
let normalizeAnnualRepresentativeIds;
let validateAnnualRepresentativeIds;
let previewLegacyFmsWorkbook;
let importLegacyFmsWorkbook;
let exportAnnualRankTrendsWorkbook;
let annualRankDisplay;
let leaderboardDigitalDate;
let annualYearForDate;
let currentAnnualYear;
let annualDateRange;
let ganzhiYear;

before(async () => {
  const setupTimeout = setTimeout(() => {
    throw new Error("Timed out loading annual leaderboard modules.");
  }, 10_000);
  try {
    vite = await createServer({
      configFile: false,
      appType: "custom",
      optimizeDeps: { noDiscovery: true, include: [] },
      resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
      server: { middlewareMode: true, ws: false, watch: null }
    });
    ({ calculateAnnualLeaderboard, calculateAnnualRankTrends } = await vite.ssrLoadModule(
      "/src/repositories/annualLeaderboardsRepository.ts"
    ));
    ({ calculatePersonOverallMetrics } = await vite.ssrLoadModule(
      "/src/repositories/leaderboardsRepository.ts"
    ));
    ({ useWorkspaceTabsStore, workspaceTabFallbackPath } = await vite.ssrLoadModule(
      "/src/stores/workspaceTabsStore.ts"
    ));
    ({ parseAnnualLeaderboardYear, normalizeAnnualRepresentativeIds, validateAnnualRepresentativeIds, annualRankDisplay } =
      await vite.ssrLoadModule("/src/utils/annualLeaderboards.ts"));
    ({ annualYearForDate, currentAnnualYear, annualDateRange, ganzhiYear } =
      await vite.ssrLoadModule("/src/utils/annualCalendar.ts"));
    ({ previewLegacyFmsWorkbook, importLegacyFmsWorkbook } = await vite.ssrLoadModule(
      "/src/repositories/legacyFmsImportRepository.ts"
    ));
    ({ exportAnnualRankTrendsWorkbook, leaderboardDigitalDate } = await vite.ssrLoadModule(
      "/src/repositories/excelExportRepository.ts"
    ));
  } finally {
    clearTimeout(setupTimeout);
  }
});

function person(id, name = id, archived = false) {
  return { id, name, archived, note: "", createdAt: "2024-01-01T00:00:00Z", updatedAt: "2024-01-01T00:00:00Z" };
}

function board(id, boardDate, createdAt = "2026-01-01T12:00:00Z") {
  return { id, boardDate, createdAt };
}

let entryId = 0;
function entry(leaderboardId, personId, scoreSnapshot, rank, includedInRanking = true) {
  return { id: `entry-${++entryId}`, leaderboardId, personId, scoreSnapshot, rank, includedInRanking };
}

test("the inaugural 己亥 season includes all of 2019 and ends at the start of 2020 Lichun", () => {
  assert.equal(annualDateRange(2018), "2018-02-04 至 2018-12-31");
  assert.equal(annualDateRange(2019), "2019-01-01 至 2020-02-03");
  assert.equal(annualDateRange(2020), "2020-02-04 至 2021-02-02");
  assert.equal(annualDateRange(2025), "2025-02-03 至 2026-02-03");
  const days = ["2018-12-31", "2019-01-01", "2019-02-03", "2020-01-01", "2020-02-03", "2020-02-04"];
  assert.deepEqual(days.map(annualYearForDate), [2018, 2019, 2019, 2019, 2019, 2020]);
  const boards = days.slice(1, -1).map((day) => board(day, day));
  const entries = boards.map(({ id }, i) => entry(id, "a", i + 1, 1));
  assert.deepEqual(calculateAnnualRankTrends([person("a")], boards, entries, []).years, [2019]);
  assert.equal(calculateAnnualLeaderboard(2019, [person("a")], boards, entries)[0].weeklyAverageScore, 2.5);
});

test("Ganzhi names follow the sixty-year cycle independently of lunar new year", () => {
  assert.deepEqual([2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027].map(ganzhiYear),
    ["己亥年", "庚子年", "辛丑年", "壬寅年", "癸卯年", "甲辰年", "乙巳年", "丙午年", "丁未年"]);
  assert.equal(ganzhiYear(1984), "甲子年");
  assert.equal(ganzhiYear(2044), ganzhiYear(1984));
  assert.equal(new Set(Array.from({ length: 60 }, (_, i) => ganzhiYear(1984 + i))).size, 60);
});

test("Lichun dates follow the almanac and fall back to February 4 outside its range", () => {
  for (const [year, day] of [[1900, 4], [1901, 4], [1943, 5], [1980, 5], [2017, 3], [2021, 3],
    [2024, 4], [2025, 3], [2026, 4], [2027, 4], [2029, 3], [2050, 3], [2083, 3], [2100, 4], [2101, 4]]) {
    assert.equal(annualYearForDate(`${year}-02-0${day - 1}`), year - 1);
    assert.equal(annualYearForDate(`${year}-02-0${day}`), year);
    const before = new Date(year, 1, day - 1, 23, 59, 59, 999);
    const after = new Date(year, 1, day, 0, 0);
    assert.equal(currentAnnualYear(before), year - 1);
    assert.equal(currentAnnualYear(after), year);
    assert.equal(annualYearForDate(before.toISOString()), year - 1);
    assert.equal(annualYearForDate(after.toISOString()), year);
  }
  for (const value of [null, "", "not-a-date", "2025-02-29", "2026-02-31"]) {
    assert.equal(annualYearForDate(value), null);
  }
});

test("annual average counts only effective appearances; peak is the best weekly rank", () => {
  const boards = [
    board("w1", "2024-03-01"), board("w2", "2024-03-08"),
    board("w3", "2024-03-15"), board("w4", "2024-03-22"),
    board("w5", "2024-03-29"), board("w6", "2024-04-05")
  ];
  const rows = calculateAnnualLeaderboard(2024, [person("a"), person("b"), person("inactive")], boards, [
    entry("w1", "a", 10, 5), entry("w2", "a", 20, 2),
    entry("w3", "a", null, null, false), entry("w4", "a", 0, 1),
    entry("w5", "a", 99, null), entry("w6", "a", 100, 1, false),
    entry("w1", "b", 40, 1), entry("w2", "inactive", 0, 2)
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.find((row) => row.personId === "a"), {
    personId: "a", personName: "a", annualRank: 2,
    weeklyAverageScore: 15, annualPeakScore: 20, weeklyPeakRank: 2
  });
  assert.equal(rows.find((row) => row.personId === "b").weeklyAverageScore, 40);
  assert.equal(rows.find((row) => row.personId === "b").annualPeakScore, 40);
});

test("year boundaries use board dates before creation dates, with creation-date fallback", () => {
  const people = [person("a")];
  const boards = [
    board("dec", "2023-12-31"), board("jan", "2024-01-01"),
    board("fallback", null, "2024-07-01T12:00:00Z"),
    board("next", "2025-02-02"), board("invalid", "invalid-date"),
    board("lichun", "2025-02-03")
  ];
  const entries = [
    entry("dec", "a", 900, 1), entry("jan", "a", 12, 4),
    entry("fallback", "a", 24, 2), entry("next", "a", 800, 1),
    entry("invalid", "a", 700, 1), entry("missing-board", "a", 600, 1), entry("lichun", "a", 30, 3)
  ];
  assert.equal(calculateAnnualLeaderboard(2023, people, boards, entries)[0].weeklyAverageScore, 456);
  assert.equal(calculateAnnualLeaderboard(2024, people, boards, entries)[0].weeklyAverageScore, 412);
  assert.equal(calculateAnnualLeaderboard(2024, people, boards, entries)[0].annualPeakScore, 800);
  assert.equal(calculateAnnualLeaderboard(2025, people, boards, entries)[0].weeklyAverageScore, 30);
  assert.deepEqual(calculateAnnualLeaderboard(2022, people, boards, entries), []);
});

test("annual ranks match the existing overall algorithm, rather than average-score order", () => {
  const people = [person("steady"), person("single"), person("archived", "Archived", true)];
  const boards = [board("one", "2024-03-01"), board("two", "2024-03-02")];
  const entries = [
    entry("one", "steady", 30, 1), entry("two", "steady", 30, 1),
    entry("one", "single", 40, 2), entry("two", "archived", 10, 3)
  ];
  const rows = calculateAnnualLeaderboard(2024, people, boards, entries);
  const expectedOrder = calculatePersonOverallMetrics(people, entries)
    .filter((metric) => metric.effectiveEntryCount > 0)
    .sort((left, right) => left.overallRank - right.overallRank)
    .map((metric) => metric.personId);
  assert.deepEqual(rows.map((row) => row.personId), expectedOrder);
  assert.deepEqual(rows.map((row) => row.personId), ["steady", "single", "archived"]);
  assert.deepEqual(rows.map((row) => row.annualRank), [1, 2, 3]);
  assert.ok(rows[0].weeklyAverageScore < rows[1].weeklyAverageScore);
});

test("tied weekly scores and ranks still produce distinct annual ranks with deterministic ties", () => {
  const people = [person("b", "Beta"), person("a", "Alpha"), person("duplicate", "Alpha")];
  const boards = [board("w1", "2024-03-01")];
  const entries = people.map((item) => entry("w1", item.id, 15, 1));
  const rows = calculateAnnualLeaderboard(2024, people, boards, entries);
  assert.deepEqual(rows.map((row) => row.personId), ["a", "duplicate", "b"]);
  assert.deepEqual(rows.map((row) => row.annualRank), [1, 2, 3]);
  assert.ok(rows.every((row) => row.weeklyPeakRank === 1 && row.weeklyAverageScore === 15));
});

test("multiple boards in the same natural week each count as an appearance", () => {
  const rows = calculateAnnualLeaderboard(2024, [person("a")], [
    board("one", "2025-01-01"), board("two", "2025-01-02"), board("three", "2025-01-03")
  ], [entry("one", "a", 1, 1), entry("two", "a", 2, 1), entry("three", "a", 2, 1)]);
  assert.equal(rows[0].weeklyAverageScore, 5 / 3);
});

test("empty years and people without effective entries have no annual rows", () => {
  const boards = [board("w1", "2024-03-01")];
  assert.deepEqual(calculateAnnualLeaderboard(2024, [], boards, [entry("w1", "deleted-person", 10, 1)]), []);
  assert.deepEqual(calculateAnnualLeaderboard(2024, [person("a")], boards, [
    entry("w1", "a", 0, 1), entry("w1", "a", null, null, false)
  ]), []);
});

test("annual trends sort by global overall rank and match each independent annual leaderboard", () => {
  const people = [person("b"), person("a"), person("archived", "Archived", true), person("never")];
  const boards = [board("new", "2025-02-03"), board("old", "2023-12-31"), board("mid", "2024-06-01")];
  const entries = [
    entry("old", "a", 80, 1), entry("old", "b", 20, 2),
    entry("mid", "a", 10, 3), entry("mid", "b", 30, 2),
    entry("mid", "archived", 50, 1), entry("new", "a", 10, 2), entry("new", "b", 40, 1)
  ];
  const result = calculateAnnualRankTrends(people, boards, entries, []);
  assert.deepEqual(result.years, [2023, 2024, 2025]);
  const expectedOrder = calculatePersonOverallMetrics(people, entries)
    .sort((a, b) => (a.overallRank ?? Infinity) - (b.overallRank ?? Infinity));
  assert.deepEqual(result.rows.map((row) => row.personId), expectedOrder.map((metric) => metric.personId));
  for (const year of result.years) {
    const ranks = new Map(calculateAnnualLeaderboard(year, people, boards, entries)
      .map((row) => [row.personId, row.annualRank]));
    for (const row of result.rows) {
      const cell = row.cells.find((cell) => cell.year === year);
      assert.equal(typeof cell.rank === "number" ? cell.rank : null, ranks.get(row.personId) ?? null);
      assert.equal(cell.isRepresentative, false);
    }
  }
  assert.equal(result.rows.at(-1).overallRank, null);
  assert.ok(result.rows.some((row) => row.personId === "archived"));
});

test("annual trends leave pre-debut years blank and show OUT in missed years, allowing returns", () => {
  const people = [person("a"), person("never")];
  const boards = [2022, 2023, 2024, 2025, 2026].map((year) => board(String(year), `${year}-03-01`));
  const entries = [
    entry("2022", "a", 0, 1), entry("2023", "a", 10, 1),
    entry("2024", "a", 500, 1, false), entry("2024", "a", 100, null),
    entry("2025", "a", 20, 1), entry("2026", "a", null, null, false)
  ];
  const result = calculateAnnualRankTrends(people, boards, entries, []);
  assert.deepEqual(result.rows[0].cells.map((cell) => cell.rank), [null, 1, "OUT", 1, "OUT"]);
  assert.deepEqual(result.rows[1].cells.map((cell) => cell.rank), [null, null, null, null, null]);
});

test("annual trend highlights use the same per-year representative normalization as annual pages", () => {
  const people = ["a", "b", "c", "d", "absent"].map((id) => person(id));
  const boards = [board("old", "2025-01-01"), board("new", "2025-02-03")];
  const entries = ["a", "b", "c", "d"].flatMap((id, index) => [
    entry("old", id, 40 - index, index + 1), entry("new", id, 40 - index, index + 1)
  ]);
  const settings = [
    { year: 2024, representativePersonIds: ["missing", "absent", "c", "a", "c", "d", "b"] },
    { year: 2025, representativePersonIds: ["b"] },
    { year: 2030, representativePersonIds: ["a"] }
  ];
  const result = calculateAnnualRankTrends(people, boards, entries, settings);
  const highlighted = (year) => result.rows
    .filter((row) => row.cells.find((cell) => cell.year === year).isRepresentative)
    .map((row) => row.personId).sort();
  assert.deepEqual(highlighted(2024), ["a", "c", "d"]);
  assert.deepEqual(highlighted(2025), ["b"]);
  const order = (id, year) => result.rows.find((row) => row.personId === id)
    .cells.find((cell) => cell.year === year).representativeOrder;
  assert.deepEqual([order("c", 2024), order("a", 2024), order("d", 2024)], [1, 2, 3]);
  assert.equal(order("b", 2025), 1);
  assert.equal(order("a", 2025), null);
});

test("a January-only former representative does not move to the preceding year or promote the second choice", async () => {
  const people = [person("jan"), person("feb")];
  const boards = [board("a", "2025-02-02"), board("b", "2025-02-03")];
  const entries = [entry("a", "jan", 9, 1), entry("b", "feb", 6, 1)];
  const settings = [{ year: 2025, representativePersonIds: ["jan", "feb"] }];
  const result = calculateAnnualRankTrends(people, boards, entries, settings);
  assert.deepEqual(result.years, [2024, 2025]);
  assert.deepEqual(result.rows[0].cells.map((cell) => cell.rank), [1, "OUT"]);
  assert.deepEqual(result.rows[0].cells.map((cell) => cell.isRepresentative), [false, false]);
  assert.equal(result.rows[1].cells[1].representativeOrder, 2);
  assert.deepEqual((await exportAnnualRankTrendsWorkbook(result, 2025)).__fms2AnnualRepresentativeCells, []);
});

test("annual trends handle empty data, invalid dates and missing settings without mutating inputs", () => {
  assert.deepEqual(calculateAnnualRankTrends([], [], [], []), { years: [], rows: [] });
  const people = [person("b", "Same"), person("a", "Same")];
  const boards = [board("invalid", "invalid"), board("fallback", null, "2024-07-01T12:00:00Z")];
  const entries = [entry("fallback", "deleted", 50, 1)];
  const original = structuredClone({ people, boards, entries });
  const result = calculateAnnualRankTrends(people, boards, entries, []);
  assert.deepEqual(result.years, [2024]);
  assert.deepEqual(result.rows.map((row) => row.personId), ["a", "b"]);
  assert.ok(result.rows.every((row) => row.overallRank === null && row.cells[0].rank === null));
  assert.deepEqual({ people, boards, entries }, original);
});

async function legacyWorkbookFile(annualRows, withTags = true) {
  const { utils, write } = await import("xlsx");
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([
    [20240101, null, null, 20250101],
    ["Alpha", 20, null, "Alpha", 30],
    ["Beta", 10, null, "Beta", 25],
    ["First", null, null, "Second"]
  ]), "Sheet1");
  if (withTags) {
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([["#123456", "Tag", "Alpha"]]), "标签");
  }
  if (annualRows) {
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(annualRows), "年度人物");
  }
  return { arrayBuffer: async () => write(workbook, { bookType: "xlsx", type: "array" }) };
}

const annualHeaders = ["年份", "代表人物1", "代表人物2", "代表人物3"];

test("legacy xlsx preview reads annual selections in the same file, including empty selections", async () => {
  const file = await legacyWorkbookFile([annualHeaders, [2024, "Beta", "Alpha"], [2025]]);
  const preview = await previewLegacyFmsWorkbook(file);
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.annualYearCount, 2);
  assert.equal(preview.annualRepresentativeCount, 2);
  assert.equal(preview.leaderboardCount, 2);
  assert.equal(preview.tagCount, 1);
});

test("legacy xlsx accepts both pre-reform and Lichun years for saved January selections", async () => {
  const preview = await previewLegacyFmsWorkbook(await legacyWorkbookFile([
    annualHeaders, [2023, "Alpha"], [2025, "Beta"]
  ]));
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.annualRepresentativeCount, 2);
});

test("legacy xlsx files without annual metadata remain importable and an annual second sheet is not read as tags", async () => {
  const old = await previewLegacyFmsWorkbook(await legacyWorkbookFile(null));
  assert.deepEqual(old.errors, []);
  assert.equal(old.annualYearCount, 0);
  assert.equal(old.tagCount, 1);
  const annualOnly = await previewLegacyFmsWorkbook(await legacyWorkbookFile([annualHeaders, [2024, "Beta"]], false));
  assert.deepEqual(annualOnly.errors, []);
  assert.equal(annualOnly.tagCount, 0);
  assert.equal(annualOnly.peopleCount, 2);
  assert.equal(annualOnly.annualRepresentativeCount, 1);
});

test("legacy xlsx rejects malformed annual metadata before overwriting any database records", async () => {
  for (const [rows, pattern] of [
    [[["Wrong header"]], /表头/],
    [[annualHeaders, [0, "Alpha"]], /年份无效/],
    [[annualHeaders, [2024, "Alpha"], [2024, "Beta"]], /年份无效或重复/],
    [[annualHeaders, [2024, "Alpha", "Alpha"]], /姓名不能重复/],
    [[annualHeaders, [2024, "Alpha", "Beta", "Gamma", "Delta"]], /最多选择 3 人/],
    [[annualHeaders, [2024, "Missing"]], /未在当年有效上榜/],
    [[annualHeaders, [2026, "Alpha"]], /未在当年有效上榜/]
  ]) {
    const file = await legacyWorkbookFile(rows);
    const preview = await previewLegacyFmsWorkbook(file);
    assert.match(preview.errors.join("\n"), pattern);
    await assert.rejects(() => importLegacyFmsWorkbook(file), pattern);
  }
});

test("legacy export creation-date fallback uses the same local calendar as annual rankings", () => {
  const createdAt = "2025-12-31T23:30:00Z";
  const date = new Date(createdAt);
  const expected = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  assert.equal(leaderboardDigitalDate({ boardDate: null, legacyDigitalDate: null, createdAt }), expected);
  assert.equal(leaderboardDigitalDate({ boardDate: "2025-12-31", legacyDigitalDate: null, createdAt }), 20251231);
});

test("provisional ranks and OUT persist through January and settle at Lichun", () => {
  const january = currentAnnualYear(new Date(2026, 0, 1));
  assert.equal(annualRankDisplay(2, 2025, january), "2*");
  assert.equal(annualRankDisplay("OUT", 2025, january), "OUT*");
  assert.equal(annualRankDisplay(2, 2025, currentAnnualYear(new Date(2026, 1, 4))), 2);
  assert.equal(annualRankDisplay(1, 2026, 2026), "1*");
  assert.equal(annualRankDisplay("OUT", 2026, 2026), "OUT*");
  assert.equal(annualRankDisplay(null, 2026, 2026), null);
  assert.equal(annualRankDisplay(1, 2025, 2026), 1);
  assert.equal(annualRankDisplay(1, 2026, 2027), 1);
});

test("annual trend Excel preserves displayed years, ordering, OUT, empty cells and provisional ranks", async () => {
  const { utils } = await import("xlsx");
  const data = {
    years: [2025, 2026],
    rows: [
      { personId: "a", personName: "Alpha", overallRank: 1, cells: [
        { year: 2025, rank: 2, isRepresentative: true, representativeOrder: 2 },
        { year: 2026, rank: 1, isRepresentative: true, representativeOrder: 1 }
      ] },
      { personId: "b", personName: "Beta", overallRank: 2, cells: [
        { year: 2025, rank: null, isRepresentative: false }, { year: 2026, rank: "OUT", isRepresentative: false }
      ] },
      { personId: "c", personName: "Gamma", overallRank: 3, cells: [
        { year: 2025, rank: null, isRepresentative: false },
        { year: 2026, rank: 3, isRepresentative: true, representativeOrder: 3 }
      ] }
    ]
  };
  const workbook = await exportAnnualRankTrendsWorkbook(data, 2026);
  assert.deepEqual(utils.sheet_to_json(workbook.Sheets["年榜走势"], { header: 1, defval: null }), [
    ["总榜排名", "姓名", "乙巳年（2025）", "丙午年（2026）"], [1, "Alpha", 2, "1*"], [2, "Beta", null, "OUT*"], [3, "Gamma", null, "3*"]
  ]);
  assert.deepEqual(workbook.__fms2AnnualRepresentativeCells, [{ ref: "D2", order: 1 }]);
  assert.equal(workbook.__fms2FreezeColumns, 2);
  assert.equal(workbook.Sheets["年榜走势"].C1.c[0].t, "2025-02-03 至 2026-02-03");
  assert.match(workbook.Sheets["年榜走势"].D1.c[0].t, /未截止.*立春/);
  assert.deepEqual(data.rows[0].cells.map((cell) => cell.rank), [2, 1]);
});

test("invalid year inputs are rejected", () => {
  for (const year of [0, 10000, 2024.5, NaN, Infinity]) {
    assert.throws(() => calculateAnnualLeaderboard(year, [], [], []), /请选择有效年份/);
  }
});

test("annual tabs are independent per year and opening the same year only activates it", () => {
  const store = useWorkspaceTabsStore(createPinia());
  const first = store.openAnnualLeaderboardTab(2025);
  const second = store.openAnnualLeaderboardTab(2024);
  assert.notEqual(first, second);
  assert.deepEqual(store.tabs.map(({ title, routePath, kind }) => ({ title, routePath, kind })), [
    { title: "乙巳年榜 · 2025", routePath: "/annual-leaderboards/2025", kind: "annual-leaderboard" },
    { title: "甲辰年榜 · 2024", routePath: "/annual-leaderboards/2024", kind: "annual-leaderboard" }
  ]);
  assert.equal(store.openAnnualLeaderboardTab(2025), first);
  assert.equal(store.tabs.length, 2);
  assert.equal(store.activeTabId, first);
});

test("annual tabs coexist with person and weekly tabs and use the existing neighbor-close order", () => {
  const store = useWorkspaceTabsStore(createPinia());
  const personTab = store.openPersonTab("2025", "Person");
  const annualTab = store.openAnnualLeaderboardTab(2025);
  const weeklyTab = store.openLeaderboardTab("2025", "Weekly");
  assert.equal(new Set([personTab, annualTab, weeklyTab]).size, 3);
  store.activateTab(annualTab);
  assert.equal(store.closeTab(annualTab).id, weeklyTab);
  assert.equal(store.activeTabId, weeklyTab);
  assert.equal(store.closeTab(personTab).id, weeklyTab);
  assert.equal(store.activeTabId, weeklyTab);
  assert.equal(store.closeTab(weeklyTab), null);
  assert.equal(store.activeTabId, null);
});

test("closing the last annual tab returns home rather than reopening the latest annual board", () => {
  const store = useWorkspaceTabsStore(createPinia());
  const id = store.openAnnualLeaderboardTab(2025);
  assert.equal(store.closeTab(id), null);
  assert.equal(store.tabs.length, 0);
  assert.equal(workspaceTabFallbackPath("annual-leaderboard"), "/");
  assert.equal(workspaceTabFallbackPath("person"), "/people");
  assert.equal(workspaceTabFallbackPath("leaderboard"), "/leaderboards");
});

test("year route parameters reject invalid values and invalid tabs leave state unchanged", () => {
  assert.equal(parseAnnualLeaderboardYear("2025"), 2025);
  assert.equal(parseAnnualLeaderboardYear("1"), 1);
  for (const value of [undefined, "", "0", "10000", "2025.5", "bad-year", ["2025"]]) {
    assert.equal(parseAnnualLeaderboardYear(value), null);
  }
  const store = useWorkspaceTabsStore(createPinia());
  assert.throws(() => store.openAnnualLeaderboardTab(0), /请选择有效年份/);
  assert.equal(store.tabs.length, 0);
  assert.equal(store.activeTabId, null);
});

test("legacy representative settings keep saved order, remove invalid IDs and expose at most three people", () => {
  const eligibleIds = new Set(["a", "b", "c", "d"]);
  assert.deepEqual(normalizeAnnualRepresentativeIds(["c", "missing", "b", "c", "d", "a"], eligibleIds), ["c", "b", "d"]);
  assert.deepEqual(normalizeAnnualRepresentativeIds([], eligibleIds), []);
  assert.deepEqual(normalizeAnnualRepresentativeIds(["missing"], eligibleIds), []);
});

test("saving representatives preserves order and rejects more than three unique selections", () => {
  assert.deepEqual(validateAnnualRepresentativeIds(["c", "a", "b"]), ["c", "a", "b"]);
  assert.deepEqual(validateAnnualRepresentativeIds(["c", "a", "c", "b"]), ["c", "a", "b"]);
  assert.deepEqual(validateAnnualRepresentativeIds([]), []);
  assert.throws(() => validateAnnualRepresentativeIds(["a", "b", "c", "d"]), /最多选择 3 人/);
});

after(() => vite?.close());
