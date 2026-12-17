import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  CreatePushSubscriptionRequest,
  DeletePushSubscriptionRequest,
} from "../../contract/push-subscription";
import type { Clock, ReminderRepository, SetupRepository } from "../../usecase/ports";
import { requireSetup } from "../../usecase/setup/require-setup";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";

export const pushSubscriptionRoutes = (deps: {
  readonly setup: SetupRepository;
  readonly clock: Clock;
  readonly reminders: ReminderRepository;
}) =>
  new Hono()
    .post(
      "/push-subscriptions",
      documented("プッシュ通知の購読を登録する", { status: 204, description: "登録した" }),
      validator("json", CreatePushSubscriptionRequest, onInvalid),
      async (c) => {
        const state = await requireSetup(deps.setup);
        if (state.isErr()) return fail(c, toFailure(state.error));
        await deps.reminders.save(c.req.valid("json"), deps.clock.now());
        return c.body(null, 204);
      },
    )
    .delete(
      "/push-subscriptions",
      documented("プッシュ通知の購読を削除する", { status: 204, description: "削除した" }),
      validator("json", DeletePushSubscriptionRequest, onInvalid),
      async (c) => {
        const state = await requireSetup(deps.setup);
        if (state.isErr()) return fail(c, toFailure(state.error));
        await deps.reminders.remove(c.req.valid("json").endpoint);
        return c.body(null, 204);
      },
    );
