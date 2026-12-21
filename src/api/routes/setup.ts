import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  GetFirstCycleQuery,
  GetFirstCycleResponse,
  SetUpRequest,
  SetUpResponse,
} from "../../contract/setup";
import { getFirstCycle } from "../../usecase/setup/first-cycle";
import { type SetUpDeps, setUpAsAgreed } from "../../usecase/setup/set-up";
import { internalError, toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toAmount, toDayOfMonth, toPlainDate, toText } from "../to-domain";
import { firstCycleResponse, setUpResponse } from "../to-response";

/**
 * POST /api/setup と GET /api/setup/first-cycle（要件 §5.9、domain-design §7.1）。
 * first-cycle は、セットアップ前に 5 問目の初期値を作るために読むので、NotSetUp を返さない
 */
export const setupRoutes = (deps: SetUpDeps) =>
  new Hono()
    .get(
      "/setup/first-cycle",
      documented("初回サイクルの今日・目安日・日数", {
        status: 200,
        description: "今セットアップしたときの初回サイクル",
        schema: GetFirstCycleResponse,
      }),
      validator("query", GetFirstCycleQuery, onInvalid),
      (c) => {
        const result = getFirstCycle(deps, toDayOfMonth(c.req.valid("query").payday));
        return result.isOk()
          ? c.json(firstCycleResponse(result.value), 200)
          : fail(c, toFailure(result.error));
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
        const result = await setUpAsAgreed(
          deps,
          {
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
          },
          toPlainDate(body.firstCycleStartedOn),
        );
        if (result.isOk()) {
          return c.json(setUpResponse(result.value), 201);
        }
        return fail(
          c,
          result.error.type === "AlreadySetUp" || result.error.type === "FirstCycleChanged"
            ? toFailure(result.error)
            : internalError,
        );
      },
    );
