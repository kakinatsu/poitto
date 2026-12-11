import { and, desc, eq, sql } from "drizzle-orm";
import type { ReminderRepository } from "../../usecase/ports";
import type { Database } from "../client";
import { readId, readInstant, writeInstant } from "../column-codec";
import {
  cycles,
  reflectionDeliveries,
  settlements,
  pushSubscriptions as subscriptions,
} from "../schema";

export const reminderRepository = (db: Database): ReminderRepository => ({
  async save({ endpoint, keys }, at) {
    await db
      .insert(subscriptions)
      .values({ endpoint, ...keys, createdAt: writeInstant(at) })
      .onConflictDoUpdate({ target: subscriptions.endpoint, set: keys });
  },
  async remove(endpoint) {
    await db.delete(subscriptions).where(eq(subscriptions.endpoint, endpoint));
  },
  async removeExpired({ endpoint, keys }) {
    await db
      .delete(subscriptions)
      .where(
        and(
          eq(subscriptions.endpoint, endpoint),
          eq(subscriptions.p256dh, keys.p256dh),
          eq(subscriptions.auth, keys.auth),
        ),
      );
  },
  async list() {
    const rows = await db.select().from(subscriptions);
    return rows.map(({ endpoint, p256dh, auth }) => ({ endpoint, keys: { p256dh, auth } }));
  },
  async latestCompletion() {
    const [row] = await db
      .select({ cycleId: settlements.cycleId, at: settlements.completedAt })
      .from(settlements)
      .where(eq(settlements.status, "completed"))
      .orderBy(desc(settlements.completedAt))
      .limit(1);
    return row?.at
      ? {
          cycleId: readId<"Cycle">(row.cycleId, "settlements.cycle_id"),
          at: readInstant(row.at, "settlements.completed_at"),
        }
      : null;
  },

  async startReflection(cycleId) {
    await db.batch([
      db
        .insert(reflectionDeliveries)
        .select(sql`SELECT c.id, s.id, 0 FROM cycles c CROSS JOIN push_subscriptions s
        WHERE c.id = ${cycleId} AND c.reflection_started = 0`),
      db
        .update(cycles)
        .set({ reflectionStarted: 1 })
        .where(and(eq(cycles.id, cycleId), eq(cycles.reflectionStarted, 0))),
    ]);
  },
  async claimReflection(cycleId, endpoint) {
    const rows = await db
      .update(reflectionDeliveries)
      .set({ claimed: 1 })
      .where(
        and(
          eq(reflectionDeliveries.cycleId, cycleId),
          eq(reflectionDeliveries.claimed, 0),
          eq(
            reflectionDeliveries.subscriptionId,
            db
              .select({ id: subscriptions.id })
              .from(subscriptions)
              .where(eq(subscriptions.endpoint, endpoint)),
          ),
        ),
      )
      .returning({ id: reflectionDeliveries.subscriptionId });
    return rows.length > 0;
  },
  async retryReflection(cycleId, endpoint) {
    await db
      .update(reflectionDeliveries)
      .set({ claimed: 0 })
      .where(
        and(
          eq(reflectionDeliveries.cycleId, cycleId),
          eq(
            reflectionDeliveries.subscriptionId,
            db
              .select({ id: subscriptions.id })
              .from(subscriptions)
              .where(eq(subscriptions.endpoint, endpoint)),
          ),
        ),
      );
  },
});
