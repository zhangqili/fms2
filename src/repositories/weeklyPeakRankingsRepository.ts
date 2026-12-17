import { db } from "@/db";
import { isEffectiveScoredEntry, leaderboardDisplayDateSource } from "@/repositories/leaderboardsRepository";
import type { Leaderboard, LeaderboardEntry, Person } from "@/types/models";

export interface WeeklyPeakRankingRow {
  entryId: string;
  personId: string;
  personName: string;
  leaderboardId: string;
  leaderboardTitle: string;
  leaderboardDate: string | null;
  score: number;
  weeklyRank: number;
  rank: number;
}

export async function getWeeklyPeakRankings(): Promise<WeeklyPeakRankingRow[]> {
  return db.transaction("r", [db.people, db.leaderboards, db.leaderboard_entries], async () => {
    const [people, leaderboards, entries] = await Promise.all([
      db.people.toArray(), db.leaderboards.toArray(), db.leaderboard_entries.toArray()
    ]);
    return calculateWeeklyPeakRankings(people, leaderboards, entries);
  });
}

export function calculateWeeklyPeakRankings(
  people: Person[],
  leaderboards: Leaderboard[],
  entries: LeaderboardEntry[]
): WeeklyPeakRankingRow[] {
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const boardsById = new Map(leaderboards.map((board) => [board.id, board]));
  const rowsByPersonAndBoard = new Map<string, WeeklyPeakRankingRow>();

  for (const entry of entries) {
    const person = peopleById.get(entry.personId);
    const board = boardsById.get(entry.leaderboardId);
    if (!person || !board || !isEffectiveScoredEntry(entry) ||
        !Number.isFinite(entry.scoreSnapshot) || !Number.isInteger(entry.rank) || (entry.rank ?? 0) < 1) {
      continue;
    }
    const source = leaderboardDisplayDateSource(board);
    const row: WeeklyPeakRankingRow = {
      entryId: entry.id,
      personId: person.id,
      personName: person.name,
      leaderboardId: board.id,
      leaderboardTitle: board.title ?? "",
      leaderboardDate: source && Number.isFinite(Date.parse(source)) ? source : null,
      score: entry.scoreSnapshot!,
      weeklyRank: entry.rank!,
      rank: 0
    };
    const key = JSON.stringify([board.id, person.id]);
    const previous = rowsByPersonAndBoard.get(key);
    // A saved leaderboard is one week; duplicate entries for that person keep the best score.
    if (!previous || compareWeeklyPeaks(row, previous) < 0) {
      rowsByPersonAndBoard.set(key, row);
    }
  }

  let previousScore: string | null = null;
  let rank = 0;
  return [...rowsByPersonAndBoard.values()].sort(compareWeeklyPeaks).map((row, index) => {
    const scoreKey = row.score.toFixed(10);
    if (scoreKey !== previousScore) {
      rank = index + 1;
    }
    previousScore = scoreKey;
    return { ...row, rank };
  });
}

function compareWeeklyPeaks(left: WeeklyPeakRankingRow, right: WeeklyPeakRankingRow): number {
  const scoreDifference = right.score - left.score;
  if (scoreDifference !== 0) {
    return scoreDifference;
  }
  const leftTime = left.leaderboardDate ? Date.parse(left.leaderboardDate) : -Infinity;
  const rightTime = right.leaderboardDate ? Date.parse(right.leaderboardDate) : -Infinity;
  return (rightTime - leftTime) || left.weeklyRank - right.weeklyRank ||
    left.personName.localeCompare(right.personName, "zh-CN") || left.personId.localeCompare(right.personId) ||
    left.leaderboardId.localeCompare(right.leaderboardId) || left.entryId.localeCompare(right.entryId);
}
