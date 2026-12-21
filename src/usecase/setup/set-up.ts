import { Result } from "better-result";
import { OffsetDays, settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import {
  type InitialSetupError,
  initialSetup,
  type SetUpAnswers,
} from "../../domain/settings/settings";
import type { Clock, SetUpResult, SetupRepository } from "../ports";

export type SetUpDeps = { readonly setup: SetupRepository; readonly clock: Clock };

/** 合意した開始日と届いた日とで、初回サイクルの精算目安日が変わる。5 問目の日割りを確かめ直してもらう */
export type FirstCycleChanged = { readonly type: "FirstCycleChanged" };

/** 初回セットアップ（要件 §5.9）。設定・予算の枠・カード・初回サイクルを 1 回のバッチで作る */
export const setUp = async (
  deps: SetUpDeps,
  answers: SetUpAnswers,
): Promise<Result<SetUpResult, InitialSetupError | { readonly type: "AlreadySetUp" }>> => {
  const setup = initialSetup(answers, deps.clock.now());
  if (setup.isErr()) {
    return setup;
  }
  return deps.setup.setUp(setup.value);
};

/**
 * POST /api/setup。利用者が画面で合意した開始日（5 問目を出した日）を受け取り、届いた日と照らしてからセットアップする。
 * - 合意した日と届いた日とで、初回サイクルの精算目安日が同じなら、同じサイクルに合意したとみなして進める。
 *   サイクルは届いた時刻から始め、5 問目の額は送られたまま使う。
 * - 目安日が変わる（日付をまたぐあいだに給料日を越えた）か、合意した日が届いた日より後なら、FirstCycleChanged で戻す。
 *   日割りの日数が大きく変わり、合意した額の前提が崩れるため
 */
export const setUpAsAgreed = async (
  deps: SetUpDeps,
  answers: SetUpAnswers,
  agreedStart: PlainDate,
): Promise<
  Result<SetUpResult, InitialSetupError | { readonly type: "AlreadySetUp" } | FirstCycleChanged>
> => {
  const today = PlainDate.fromInstant(deps.clock.now());
  // 目安日が暦の範囲を超えるときは null どうしで等しくなり、initialSetup が CalendarOutOfRange を返す
  const target = (start: PlainDate) =>
    settlementTargetDate(start, answers.payday, OffsetDays.initial).unwrapOr(null);
  if (agreedStart > today || target(agreedStart) !== target(today)) {
    return Result.err({ type: "FirstCycleChanged" });
  }
  return setUp(deps, answers);
};
