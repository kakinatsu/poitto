// ふだんの画面：実質あと使える額を一番上に出す（要件 §5.1）
import type { ReactNode } from "react";
import { formatDate } from "../format/date";
import { formatYen } from "../format/yen";
import { Card, Note, Page } from "./parts";

export type PaceView =
  | { readonly kind: "on_track"; readonly daysLeft: number; readonly perDay: number }
  | { readonly kind: "settlement_due"; readonly perDay: number };

type Props = {
  readonly today: string;
  readonly cycleStartedOn: string;
  readonly settlementTargetDate: string;
  readonly spendableRemaining: number;
  readonly pace: PaceView;
  readonly debitBalance: number;
  readonly external: { readonly label: string; readonly total: number };
  readonly categoryLimits: readonly {
    readonly name: string;
    readonly limit: number;
    readonly remaining: number;
    readonly over: boolean;
  }[];
  readonly dailyCap: {
    readonly amount: number;
    readonly todayRemaining: number;
    readonly weekRemaining: number;
  } | null;
  /** 支出の記録欄 */
  readonly form: ReactNode;
};

/** 負の数は危険の色で出す（数の見せ方。警告を出すかの判定ではない） */
const Amount = ({ value, className }: { readonly value: number; readonly className: string }) => (
  <span className={`${className} ${value < 0 ? "text-danger" : ""}`}>{formatYen(value)}</span>
);

const Row = ({ label, children }: { readonly label: string; readonly children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-2">
    <dt className="text-muted text-sm">{label}</dt>
    <dd>{children}</dd>
  </div>
);

const paceText = (pace: PaceView, target: string) =>
  pace.kind === "on_track"
    ? `精算目安日の ${formatDate(target)} まであと ${pace.daysLeft} 日。1 日あたり ${formatYen(pace.perDay)} まで使えます。`
    : `精算時期です（目安日：${formatDate(target)}）。今日使えるのは ${formatYen(pace.perDay)} までです。`;

export const DashboardView = (props: Props) => (
  <Page>
    <Note>
      今日：{formatDate(props.today)}／このサイクルの開始：{formatDate(props.cycleStartedOn)}
    </Note>
    <Card>
      <p className="text-muted text-sm">実質あと使える額</p>
      <Amount value={props.spendableRemaining} className="font-bold text-hero" />
      <p className={props.pace.kind === "settlement_due" ? "font-bold text-sm" : "text-sm"}>
        {paceText(props.pace, props.settlementTargetDate)}
      </p>
    </Card>
    {props.form}
    <Card>
      <dl className="flex flex-col gap-2">
        <Row label="デビット口座の理論残高">
          <Amount value={props.debitBalance} className="" />
        </Row>
        <Row label={`${props.external.label} で使った額`}>{formatYen(props.external.total)}</Row>
        {props.dailyCap === null ? null : (
          <>
            <Row label={`今日の残り（1 日 ${formatYen(props.dailyCap.amount)}）`}>
              <Amount value={props.dailyCap.todayRemaining} className="" />
            </Row>
            <Row label="今週の残り">
              <Amount value={props.dailyCap.weekRemaining} className="" />
            </Row>
          </>
        )}
        {props.categoryLimits.map((limit) => (
          <Row key={limit.name} label={`${limit.name}（枠 ${formatYen(limit.limit)}）の残り`}>
            <Amount value={limit.remaining} className={limit.over ? "font-bold" : ""} />
            {limit.over ? <span className="ml-1 text-danger text-sm">枠を超えています</span> : null}
          </Row>
        ))}
      </dl>
    </Card>
  </Page>
);
