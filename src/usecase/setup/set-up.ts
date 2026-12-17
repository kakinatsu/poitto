import type { Result } from "better-result";
import {
  type InitialSetupError,
  initialSetup,
  type SetUpAnswers,
} from "../../domain/settings/settings";
import type { Clock, SetUpResult, SetupRepository } from "../ports";

export type SetUpDeps = { readonly setup: SetupRepository; readonly clock: Clock };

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
