import type { CycleBudgetBox } from "../budget/budget-box";
import type { Instant } from "../calendar/instant";
import type { CycleId } from "../ids";
import type { SignedBoundedYen } from "../money/yen";

/**
 * 精算サイクル（domain-design §3.1、schema §4.1）。正味残高で精算する要件の形。
 * cycle.ts の OpenCycle（デビットの残高で精算する形）と入れ替えるまで、別のファイルに置く。
 */
export type OpenCycle = {
  readonly status: "open";
  readonly id: CycleId;
  readonly startedAt: Instant;
  /** 前回の正味残高（schema §4.1） */
  readonly openingNetBalance: SignedBoundedYen;
  /** このサイクルの予算の枠（schema §4.2） */
  readonly boxes: readonly CycleBudgetBox[];
  /** 支出の変更回数（schema §4.4） */
  readonly expenseChangeCount: number;
};

export type ClosedCycle = Omit<OpenCycle, "status"> & {
  readonly status: "closed";
  readonly closedAt: Instant;
};

export type Cycle = OpenCycle | ClosedCycle;
