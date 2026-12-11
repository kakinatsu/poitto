import { Result } from "better-result";
import { settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { Clock, PushSender, ReminderRepository, SetupRepository } from "../ports";
import { requireSetup } from "../setup/require-setup";

export const sendReminders = async (deps: {
  readonly clock: Clock;
  readonly setup: SetupRepository;
  readonly reminders: ReminderRepository;
  readonly send: PushSender;
}): Promise<Result<void, "DeliveryFailed">> => {
  const state = await requireSetup(deps.setup);
  if (state.isErr() || !state.value.settings.pushEnabled) return Result.ok(undefined);
  const { cycle, settings } = state.value;
  const today = PlainDate.fromInstant(deps.clock.now());
  const target = settlementTargetDate(
    PlainDate.fromInstant(cycle.startedAt),
    settings.payday,
    settings.reminderOffsetDays,
  );
  const completed = await deps.reminders.latestCompletion();
  const elapsed = target.isOk() ? PlainDate.daysBetween(target.value, today) : null;
  const reflectionCycles = [
    ...(completed !== null && PlainDate.daysBetween(PlainDate.fromInstant(completed.at), today) >= 1
      ? [completed.cycleId]
      : []),
    ...(elapsed === 1 ? [cycle.id] : []),
  ];
  if (elapsed !== 0 && reflectionCycles.length === 0) return Result.ok(undefined);
  for (const id of reflectionCycles) await deps.reminders.startReflection(id);
  const subscriptions = await deps.reminders.list();
  const results = await Promise.allSettled(
    subscriptions.map(async (subscription) => {
      const claimed = (
        await Promise.all(
          reflectionCycles.map(async (id) =>
            (await deps.reminders.claimReflection(id, subscription.endpoint)) ? [id] : [],
          ),
        )
      ).flat();
      const messages = [
        ...(elapsed === 0 ? ["精算の目安日です。"] : []),
        ...(claimed.length ? ["昨日の振り返りをしましょう。"] : []),
      ];
      if (!messages.length) return true;
      const outcome = await deps.send(subscription, messages.join(" ")).catch(() => "failed");
      if (outcome === "failed") {
        for (const id of claimed) await deps.reminders.retryReflection(id, subscription.endpoint);
        return false;
      }
      if (outcome === "expired") await deps.reminders.removeExpired(subscription);
      return true;
    }),
  );
  return results.some((result) => result.status === "rejected" || !result.value)
    ? Result.err("DeliveryFailed")
    : Result.ok(undefined);
};
