import type { Result } from "better-result";
import { initialSetup, type SetUpAnswers } from "../../domain/settings/settings";
import type { Clock, SetupRepository, SetupState } from "../ports";

export type SetUpDeps = { readonly setup: SetupRepository; readonly clock: Clock };

/** 初回セットアップ（要件 §5.9）。設定と初回サイクルを 1 回のバッチで作る */
export const setUp = (
  deps: SetUpDeps,
  answers: SetUpAnswers,
): Promise<Result<SetupState, { readonly type: "AlreadySetUp" }>> =>
  deps.setup.setUp(initialSetup(answers, deps.clock.now()));
