import { Result } from "better-result";
import type { SetupRepository, SetupState } from "../ports";

export type NotSetUp = { readonly type: "NotSetUp" };

/** 初回セットアップが済むまで、ほかの操作はできない（要件 §5.9、domain-design §7） */
export const requireSetup = async (
  repository: SetupRepository,
): Promise<Result<SetupState, NotSetUp>> => {
  const state = await repository.load();
  return state === null ? Result.err({ type: "NotSetUp" }) : Result.ok(state);
};
