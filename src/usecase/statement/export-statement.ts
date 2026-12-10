import { Result } from "better-result";
import type { CycleId } from "../../domain/ids";
import { renderStatement } from "../../domain/statement/render-statement";
import type { SetupRepository, StatementRepository } from "../ports";
import { requireSetup } from "../setup/require-setup";

export const exportStatement = async (
  deps: { readonly statements: StatementRepository; readonly setup: SetupRepository },
  cycleId: CycleId,
) => {
  const setup = await requireSetup(deps.setup);
  if (setup.isErr()) return Result.err(setup.error);
  const data = await deps.statements.load(cycleId);
  if (data === null) return Result.err({ type: "CycleNotFound" } as const);
  return Result.ok(renderStatement(data.rows, data.adjustments));
};
