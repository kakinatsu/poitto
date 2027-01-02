// 予算の余り（精算の完了画面と精算詳細で共用、Issue #203）
import { formatSignedYen } from "../format/yen";
import { Card } from "./parts";

/** API の BudgetLeftover の値をそのまま渡す。画面では計算しない */
export type BudgetLeftoverView = {
  readonly boxes: readonly {
    readonly budgetBoxId: number;
    readonly name: string;
    readonly leftover: number;
  }[];
  readonly unrecorded: number;
  readonly total: number;
};

/** マイナスのときは「余り」と呼ばず、超過として見せる */
export const leftoverLabel = (total: number): string => (total < 0 ? "予算の超過" : "予算の余り");

const LeftoverRow = (props: { readonly label: string; readonly amount: number }) => (
  <div className="flex min-w-0 items-baseline justify-between gap-2">
    <dt className="min-w-0 flex-1 break-words text-muted">{props.label}</dt>
    <dd className="shrink-0 font-bold text-text tabular-nums">{formatSignedYen(props.amount)}</dd>
  </div>
);

export const BudgetLeftoverCard = ({ leftover }: { readonly leftover: BudgetLeftoverView }) => (
  <Card>
    <h2 className="font-bold text-sm text-text">{leftoverLabel(leftover.total)}</h2>
    <p
      className={`font-bold text-hero tabular-nums wrap-anywhere ${
        leftover.total < 0 ? "text-danger" : "text-text"
      }`}
    >
      {formatSignedYen(leftover.total)}
    </p>
    <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
      {leftover.boxes.map((box) => (
        <LeftoverRow key={box.budgetBoxId} label={box.name} amount={box.leftover} />
      ))}
      {leftover.unrecorded === 0 ? null : (
        <LeftoverRow label="記録漏れ" amount={leftover.unrecorded} />
      )}
    </dl>
  </Card>
);
