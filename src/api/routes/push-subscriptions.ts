import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  CreatePushSubscriptionRequest,
  DeletePushSubscriptionRequest,
  PushPublicKeyResponse,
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
  /** Worker の Secrets の VAPID_PUBLIC_KEY。未登録なら undefined */
  readonly vapidPublicKey?: string;
}) =>
  new Hono()
    .get(
      "/push-subscriptions/public-key",
      documented("端末で購読するときに使う VAPID の公開鍵を返す", {
        status: 200,
        description: "公開鍵。未登録か形が正しくなければ null",
        schema: PushPublicKeyResponse,
      }),
      (c) => {
        // 公開鍵は秘密ではないが、Secrets に登録された値なので、公開鍵の形を確かめたものだけを返す。
        // 秘密鍵（VAPID_PRIVATE_KEY）はこのルートに渡さない。取り違えて秘密鍵（43 文字）を登録しても null になる。
        // 空白は取り除かない。送信側（runtime/push-sender.ts）は値をそのまま使うので、ここで直すと
        // 画面ではオンにできるのに配信だけが失敗する。null にして「準備がまだ」と見せ、登録の誤りに気づけるようにする
        const parsed = PushPublicKeyResponse.safeParse({ publicKey: deps.vapidPublicKey ?? null });
        return c.json(parsed.success ? parsed.data : { publicKey: null }, 200);
      },
    )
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
