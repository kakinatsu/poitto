import type { CycleBudgetBox } from "../budget/budget-box";
import type { Instant } from "../calendar/instant";
import type { CycleId } from "../ids";
import type { SignedBoundedYen } from "../money/yen";

/** 精算サイクル（domain-design §3.1、schema §4.1） */
export type OpenCycle = {
  readonly status: "open";
  readonly id: CycleId;
  readonly startedAt: Instant;
  readonly openingNetBalance: SignedBoundedYen;
  readonly boxes: readonly CycleBudgetBox[];
  readonly expenseChangeCount: number;
};

export type ClosedCycle = Omit<OpenCycle, "status"> & {
  readonly status: "closed";
  readonly closedAt: Instant;
};

export type Cycle = OpenCycle | ClosedCycle;
