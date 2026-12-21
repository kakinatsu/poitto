import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  FirstCycleQuery,
  FirstCycleResponse,
  SetUpRequest,
  SetUpResponse,
} from "../../contract/setup";
import { previewFirstCycle } from "../../usecase/setup/preview-first-cycle";
import { type SetUpDeps, setUp } from "../../usecase/setup/set-up";
import { internalError, toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toAmount, toDayOfMonth, toText } from "../to-domain";
import { firstCycleResponse, setUpResponse } from "../to-response";

/** POST /api/setup と GET /api/setup/first-cycle（要件 §5.9、domain-design §7.1） */
export const setupRoutes = (deps: SetUpDeps) =>
  new Hono()
    .get(
      "/setup/first-cycle",
      documented("初回サイクルの期間の見込み（5 問目の日割りの初期値用）", {
        status: 200,
        description: "サーバーの時計による JST の今日と、初回サイクルの精算目安日・日数",
        schema: FirstCycleResponse,
      }),
      validator("query", FirstCycleQuery, onInvalid),
      (c) => {
        const result = previewFirstCycle(deps, toDayOfMonth(c.req.valid("query").payday));
        return result.isOk()
          ? c.json(firstCycleResponse(result.value), 200)
          : fail(c, internalError);
      },
    )
    .post(
      "/setup",
      documented("初回セットアップ", {
        status: 201,
        description: "作った設定と初回サイクル",
        schema: SetUpResponse,
      }),
      validator("json", SetUpRequest, onInvalid),
      async (c) => {
        const body = c.req.valid("json");
        const result = await setUp(deps, {
          payday: toDayOfMonth(body.payday),
          defaultSalary: toAmount(body.defaultSalary),
          lunchDailyAmount: toAmount(body.lunchDailyAmount),
          otherCycleAmount: toAmount(body.otherCycleAmount),
          firstCycleOtherAmount: toAmount(body.firstCycleOtherAmount),
          balances: {
            main: toAmount(body.balances.main),
            debit: toAmount(body.balances.debit),
            suica: toAmount(body.balances.suica),
            paypay: toAmount(body.balances.paypay),
            cash: toAmount(body.balances.cash),
            cards: body.balances.cards.map((card) => ({
              name: toText(card.name),
              unpaid: toAmount(card.unpaid),
            })),
          },
        });
        if (result.isOk()) {
          return c.json(setUpResponse(result.value), 201);
        }
        return fail(
          c,
          result.error.type === "AlreadySetUp" ? toFailure(result.error) : internalError,
        );
      },
    );
