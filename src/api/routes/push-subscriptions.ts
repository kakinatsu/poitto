import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  CreatePushSubscriptionRequest,
  DeletePushSubscriptionRequest,
} from "../../contract/push-subscription";
import type { Clock, ReminderRepository, SetupRepository } from "../../usecase/ports";
import { requireSetup } from "../../usecase/setup/require-setup";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";

export const pushSubscriptionRoutes = (deps: {
  readonly setup: SetupRepository;
  readonly clock: Clock;
  readonly reminders: ReminderRepository;
}) =>
  new Hono()
    .post(
      "/push-subscriptions",
      zValidator("json", CreatePushSubscriptionRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const state = await requireSetup(deps.setup);
        if (state.isErr()) return fail(c, toFailure(state.error));
        await deps.reminders.save(c.req.valid("json"), deps.clock.now());
        return c.body(null, 204);
      },
    )
    .delete(
      "/push-subscriptions",
      zValidator("json", DeletePushSubscriptionRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const state = await requireSetup(deps.setup);
        if (state.isErr()) return fail(c, toFailure(state.error));
        await deps.reminders.remove(c.req.valid("json").endpoint);
        return c.body(null, 204);
      },
    );
