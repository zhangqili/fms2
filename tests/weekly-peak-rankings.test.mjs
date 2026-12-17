import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

let vite;
let calculateWeeklyPeakRankings;
let exportWeeklyPeakRankingsWorkbook;

before(async () => {
  vite = await createServer({
    configFile: false,
    appType: "custom",
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    server: { middlewareMode: true, ws: false, watch: null }
  });
  ({ calculateWeeklyPeakRankings } = await vite.ssrLoadModule("/src/repositories/weeklyPeakRankingsRepository.ts"));
  ({ exportWeeklyPeakRankingsWorkbook } = await vite.ssrLoadModule("/src/repositories/excelExportRepository.ts"));
});

const person = (id, name = id, archived = false) => ({ id, name, archived });
const board = (id, boardDate = "2026-12-01", createdAt = "2026-12-01T12:00:00Z") => ({
  id, boardDate, createdAt, title: id
});
let nextEntry = 0;
const entry = (leaderboardId, personId, scoreSnapshot, rank = 1, includedInRanking = true) => ({
  id: `entry-${++nextEntry}`, leaderboardId, personId, scoreSnapshot, rank, includedInRanking
});

test("each person's scores in different saved leaderboards compete separately", () => {
  const people = [person("a"), person("b")];
  const boards = [board("one"), board("two", "2026-12-08")];
  const rows = calculateWeeklyPeakRankings(people, boards, [
    entry("one", "a", 100), entry("two", "a", 90), entry("one", "b", 95, 2)
  ]);
  assert.deepEqual(rows.map((row) => [row.personId, row.leaderboardId, row.score, row.rank]), [
    ["a", "one", 100, 1], ["b", "one", 95, 2], ["a", "two", 90, 3]
  ]);
});

test("multiple saved leaderboards on the same date or in the same calendar week remain separate weeks", () => {
  const boards = [board("one", "2026-12-01"), board("two", "2026-12-01"), board("three", "2026-12-02")];
  const rows = calculateWeeklyPeakRankings([person("a")], boards, [
    entry("one", "a", 10), entry("two", "a", 20), entry("three", "a", 30)
  ]);
  assert.deepEqual(rows.map((row) => row.score), [30, 20, 10]);
  assert.equal(rows.length, 3);
});

test("equal scores receive consecutive unique ranks, with earlier dates ahead of better weekly places", () => {
  const people = [person("a", "Alpha"), person("b", "Beta")];
  const boards = [board("older", "2025-01-01"), board("newer", "2026-12-01")];
  const entries = [entry("older", "a", 100, 9), entry("newer", "b", 100, 1), entry("newer", "a", 80, 3)];
  const original = structuredClone({ people, boards, entries });
  const rows = calculateWeeklyPeakRankings(people, boards, entries);
  assert.deepEqual(rows.map((row) => row.rank), [1, 2, 3]);
  assert.deepEqual(rows.map((row) => row.leaderboardId), ["older", "newer", "newer"]);
  assert.deepEqual(calculateWeeklyPeakRankings([...people].reverse(), [...boards].reverse(), [...entries].reverse()), rows);
  assert.deepEqual({ people, boards, entries }, original);
});

test("invalid, excluded, zero-score and orphan entries do not participate; archived people keep their history", () => {
  const people = [person("a", "Renamed", true)];
  const entries = [
    entry("one", "a", 10, 2), entry("one", "a", 999, 1, false), entry("two", "a", 0),
    entry("two", "a", -1), entry("two", "a", null), entry("two", "a", NaN),
    entry("two", "a", Infinity), entry("two", "a", 999, null), entry("two", "a", 999, 0),
    entry("two", "a", 999, NaN), entry("two", "a", 999, 1.5),
    entry("missing", "a", 999), entry("one", "deleted", 999)
  ];
  const rows = calculateWeeklyPeakRankings(people, [board("one"), board("two")], entries);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].personName, "Renamed");
  assert.equal(rows[0].score, 10);
  assert.equal(rows[0].weeklyRank, 2);
});

test("duplicate records for the same person and board keep one best score without merging other periods", () => {
  const people = [person("a")];
  const boards = [board("one"), board("two")];
  const entries = [entry("one", "a", 20, 3), entry("one", "a", 30, 2),
    entry("one", "a", 30, 1), entry("two", "a", 25)];
  const rows = calculateWeeklyPeakRankings(people, boards, entries);
  assert.deepEqual(rows.map((row) => [row.score, row.weeklyRank]), [[30, 1], [25, 1]]);
  assert.deepEqual(calculateWeeklyPeakRankings(people, boards, [...entries].reverse()), rows);
});

test("board dates take priority with creation-date fallback, and invalid dates leave valid scores visible", () => {
  const boards = [board("dated", "2020-01-01"), board("fallback", null), board("invalid", "bad-date")];
  const rows = calculateWeeklyPeakRankings([person("a")], boards, boards.map((b) => entry(b.id, "a", 10)));
  assert.deepEqual(rows.map((row) => row.leaderboardId), ["dated", "fallback", "invalid"]);
  assert.equal(rows[0].leaderboardDate, "2020-01-01");
  assert.equal(rows[1].leaderboardDate, "2026-12-01T12:00:00Z");
  assert.equal(rows[2].leaderboardDate, null);
});

test("decimal scores keep their full numeric order and distinct positions", () => {
  const rows = calculateWeeklyPeakRankings([person("a"), person("b"), person("c")], [board("one")], [
    entry("one", "a", 10.00000000001), entry("one", "b", 10.00000000002), entry("one", "c", 9.5)
  ]);
  assert.deepEqual(rows.map((row) => row.rank), [1, 2, 3]);
  assert.deepEqual(rows.map((row) => row.personId), ["b", "a", "c"]);
});

test("scores on the same date still have unique stable ranks", () => {
  const people = [person("b", "Beta"), person("a", "Alpha")];
  const entries = people.map((person) => entry("one", person.id, 100, 1));
  const rows = calculateWeeklyPeakRankings(people, [board("one")], entries);
  assert.deepEqual(rows.map((row) => [row.personId, row.rank]), [["a", 1], ["b", 2]]);
  assert.deepEqual(calculateWeeklyPeakRankings(people, [board("one")], [...entries].reverse()), rows);
});

test("Excel keeps selected rows, original ranks, dates and numeric point values", async () => {
  const { utils } = await import("xlsx");
  const rows = calculateWeeklyPeakRankings([person("a", "Alpha"), person("b", "Beta")],
    [board("older", "2025-01-01"), board("newer", "2026-12-01")], [
      entry("older", "a", 100, 2), entry("older", "b", 95, 3), entry("newer", "a", 90, 1)
    ]).filter((row) => row.personId === "a");
  const workbook = await exportWeeklyPeakRankingsWorkbook(rows);
  const sheet = workbook.Sheets["单周峰值排名"];
  assert.deepEqual(utils.sheet_to_json(sheet, { header: 1 }), [
    ["点数排名", "姓名", "单周点数", "榜单日期", "榜单标题", "当期名次"],
    [1, "Alpha", 100, "2025/01/01", "older", 2],
    [3, "Alpha", 90, "2026/12/01", "newer", 1]
  ]);
  assert.equal(sheet.C2.t, "n");
  assert.equal(sheet.A3.t, "n");
});

test("Excel supports header-only results without invalid ranges", async () => {
  const { utils } = await import("xlsx");
  const workbook = await exportWeeklyPeakRankingsWorkbook([]);
  const sheet = workbook.Sheets["单周峰值排名"];
  assert.equal(utils.sheet_to_json(sheet, { header: 1 }).length, 1);
  assert.equal(sheet["!autofilter"].ref, "A1:F1");
});

test("empty data returns an empty ranking", () => {
  assert.deepEqual(calculateWeeklyPeakRankings([], [], []), []);
});

after(() => vite?.close());
