import { Result } from "better-result";
import { eq } from "drizzle-orm";
import type { SettingsRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import { settings } from "../schema";
import { readSettings, settingsColumns } from "../settings-row";

export const settingsRepository = (db: Database): SettingsRepository => ({
  async save(values, now) {
    try {
      const rows = await db
        .update(settings)
        .set(settingsColumns(values, now))
        .where(eq(settings.id, 1))
        .returning();
      return Result.ok(readSettings(onlyRow(rows, "update settings")));
    } catch (error) {
      if (failedWith(error, "shortcut_category_not_found")) {
        return Result.err({ type: "CategoryNotFound" });
      }
      if (failedWith(error, "shortcut_category_already_archived")) {
        return Result.err({ type: "CategoryArchived" });
      }
      throw error;
    }
  },
});
