import { db } from "@/db";
import { calculateAnnualLeaderboard } from "@/repositories/annualLeaderboardsRepository";
import type { AnnualLeaderboardSettings, Leaderboard, LeaderboardEntry, Person } from "@/types/models";
import { normalizeAnnualRepresentativeIds, validateAnnualRepresentativeIds } from "@/utils/annualLeaderboards";
import { nowIso } from "@/utils/dates";

export interface AnnualRepresentativesBackupYear {
  year: number;
  representatives: { personId: string; personName: string }[];
}

const backupFormat = "fms2-annual-representatives";

export async function createAnnualRepresentativesBackup(): Promise<string> {
  return db.transaction(
    "r", [db.people, db.leaderboards, db.leaderboard_entries, db.annual_leaderboard_settings],
    async () => {
      const [people, leaderboards, entries, settings] = await Promise.all([
        db.people.toArray(), db.leaderboards.toArray(), db.leaderboard_entries.toArray(),
        db.annual_leaderboard_settings.toArray()
      ]);
      const years = settings.sort((left, right) => left.year - right.year).map((setting) => {
        const rows = calculateAnnualLeaderboard(setting.year, people, leaderboards, entries);
        const names = new Map(rows.map((row) => [row.personId, row.personName]));
        const ids = normalizeAnnualRepresentativeIds(setting.representativePersonIds, new Set(names.keys()));
        return {
          year: setting.year,
          representatives: ids.map((personId) => ({ personId, personName: names.get(personId)! }))
        };
      });
      if (!years.length) {
        throw new Error("还没有保存过年度人物，请先在年榜中选择并保存。");
      }
      return JSON.stringify({ format: backupFormat, version: 1, exportedAt: nowIso(), years }, null, 2);
    }
  );
}

export async function previewAnnualRepresentativesBackup(text: string): Promise<AnnualRepresentativesBackupYear[]> {
  return db.transaction("r", [db.people, db.leaderboards, db.leaderboard_entries], async () => {
    const [people, leaderboards, entries] = await Promise.all([
      db.people.toArray(), db.leaderboards.toArray(), db.leaderboard_entries.toArray()
    ]);
    return resolveAnnualRepresentativesBackup(text, people, leaderboards, entries);
  });
}

export async function restoreAnnualRepresentativesBackup(text: string): Promise<AnnualRepresentativesBackupYear[]> {
  return db.transaction(
    "rw", [db.people, db.leaderboards, db.leaderboard_entries, db.annual_leaderboard_settings],
    async () => {
      const [people, leaderboards, entries] = await Promise.all([
        db.people.toArray(), db.leaderboards.toArray(), db.leaderboard_entries.toArray()
      ]);
      const years = resolveAnnualRepresentativesBackup(text, people, leaderboards, entries);
      const updatedAt = nowIso();
      const settings: AnnualLeaderboardSettings[] = years.map(({ year, representatives }) => ({
        year, representativePersonIds: representatives.map((person) => person.personId), updatedAt
      }));
      await db.annual_leaderboard_settings.bulkPut(settings);
      return years;
    }
  );
}

export function resolveAnnualRepresentativesBackup(
  text: string,
  people: Person[],
  leaderboards: Leaderboard[],
  entries: LeaderboardEntry[]
): AnnualRepresentativesBackupYear[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("文件不是有效的 JSON 备份。");
  }
  const payload = backupRecord(value);
  let years: unknown;
  const isFullBackup = payload.format === undefined;
  if (payload.format === backupFormat && payload.version === 1) {
    years = payload.years;
  } else if (isFullBackup && Array.isArray(payload.people) && Array.isArray(payload.annual_leaderboard_settings)) {
    const names = new Map(payload.people.map((person) => {
      const row = backupRecord(person);
      return [row.id, row.name];
    }));
    years = payload.annual_leaderboard_settings.map((setting) => {
      const row = backupRecord(setting);
      if (!Array.isArray(row.representativePersonIds)) {
        throw new Error("年度人物备份中的人员列表格式不正确。");
      }
      return {
        year: row.year,
        representatives: row.representativePersonIds.map((personId) => ({
          personId, personName: names.get(personId)
        }))
      };
    });
  } else {
    throw new Error("请选择年度人物备份，或包含年度人物记录的 FMS2 JSON 备份。");
  }
  if (!Array.isArray(years) || !years.length) {
    throw new Error("备份中没有年度人物记录。");
  }
  const seenYears = new Set<number>();
  return years.map((value): AnnualRepresentativesBackupYear => {
    const row = backupRecord(value);
    const year = row.year;
    if (typeof year !== "number" || !Number.isInteger(year) || year < 1 || year > 9999 || seenYears.has(year)) {
      throw new Error("备份中的年份无效或重复。");
    }
    seenYears.add(year);
    if (!Array.isArray(row.representatives)) {
      throw new Error(`${year} 年的人员列表格式不正确。`);
    }
    const annualRows = calculateAnnualLeaderboard(year, people, leaderboards, entries);
    const eligibleNames = new Map(annualRows.map((person) => [person.personId, person.personName]));
    const ids = row.representatives.map((value) => {
      const person = backupRecord(value);
      if (typeof person.personId !== "string" || !person.personId ||
          typeof person.personName !== "string" || !person.personName) {
        throw new Error(`${year} 年的人员编号或姓名缺失。`);
      }
      if (eligibleNames.has(person.personId)) {
        return person.personId;
      }
      // Legacy workbook imports generate new IDs; use an unambiguous annual name as a fallback.
      const matches = annualRows.filter((row) => row.personName === person.personName);
      if (matches.length !== 1) {
        throw new Error(`${year} 年无法匹配“${person.personName}”，请先导入对应榜单，并确认姓名唯一。`);
      }
      return matches[0].personId;
    });
    const representativeIds = isFullBackup
      ? normalizeAnnualRepresentativeIds(ids, new Set(eligibleNames.keys()))
      : validateAnnualRepresentativeIds(ids);
    return {
      year,
      representatives: representativeIds.map((personId) => ({
        personId, personName: eligibleNames.get(personId)!
      }))
    };
  }).sort((left, right) => left.year - right.year);
}

function backupRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("年度人物备份格式不正确。");
  }
  return value as Record<string, unknown>;
}
