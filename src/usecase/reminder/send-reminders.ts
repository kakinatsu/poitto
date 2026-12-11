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
  const afterCompletion =
    completed !== null && PlainDate.daysBetween(PlainDate.fromInstant(completed), today) === 1;
  const messages = [
    ...(elapsed === 0 ? ["精算の目安日です。"] : []),
    ...(afterCompletion || elapsed === 1 ? ["昨日の振り返りをしましょう。"] : []),
  ];
  if (messages.length === 0) return Result.ok(undefined);
  const subscriptions = await deps.reminders.list();
  const results = await Promise.allSettled(
    subscriptions.map(async (subscription) => {
      if ((await deps.send(subscription, messages.join(" "))) === "expired") {
        await deps.reminders.removeExpired(subscription);
      }
    }),
  );
  return results.some((result) => result.status === "rejected")
    ? Result.err("DeliveryFailed")
    : Result.ok(undefined);
};
