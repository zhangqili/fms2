import { db } from "@/db";
import { DB_SCHEMA_VERSION } from "@/db/schema";
import { nowIso } from "@/utils/dates";

export async function createJsonBackup(): Promise<string> {
  return db.transaction("r", db.tables, async () => {
    const payload = {
      exportedAt: nowIso(),
      appVersion: "0.1.0",
      schemaVersion: DB_SCHEMA_VERSION,
      people: await db.people.toArray(),
      tags: await db.tags.toArray(),
      person_tags: await db.person_tags.toArray(),
      leaderboards: await db.leaderboards.toArray(),
      leaderboard_entries: await db.leaderboard_entries.toArray(),
      annual_leaderboard_settings: await db.annual_leaderboard_settings.toArray(),
      app_settings: await db.app_settings.toArray()
    };

    return JSON.stringify(payload, null, 2);
  });
}

export function downloadJsonBackup(text: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
