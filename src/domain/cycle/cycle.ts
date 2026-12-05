import type { Instant } from "../calendar/instant";
import type { CycleId } from "../ids";
import type { NonNegativeYen } from "../money/yen";

/** 精算サイクル（domain-design §3.1、schema §4.1） */
export type OpenCycle = {
  readonly status: "open";
  readonly id: CycleId;
  readonly startedAt: Instant;
  readonly debitOpeningBalance: NonNegativeYen;
  readonly variableBudget: NonNegativeYen;
  /** デビット関連の変更回数（schema §4.4） */
  readonly debitChangeCount: number;
};

export type ClosedCycle = Omit<OpenCycle, "status"> & {
  readonly status: "closed";
  readonly closedAt: Instant;
};

export type Cycle = OpenCycle | ClosedCycle;
