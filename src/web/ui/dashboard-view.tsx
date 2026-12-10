// ふだんの画面：実質あと使える額を一番上に出す（要件 §5.1）
import type { ReactNode } from "react";
import { formatDate } from "../format/date";
import { formatYen } from "../format/yen";
import { Card, Page, SuccessText } from "./parts";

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
  readonly onRecord: () => void;
  readonly recorded: { readonly amount: number; readonly categoryName: string } | null;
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

export const DashboardView = (props: Props) => (
  <Page>
    <header className="sticky top-0 flex items-center justify-between gap-2 bg-surface p-3">
      <h1 className="font-bold text-xl">ホーム</h1>
      <span className="rounded-pill bg-surface-subtle px-3 py-1 text-sm">
        {formatDate(props.cycleStartedOn)}〜
      </span>
    </header>
    {props.pace.kind === "settlement_due" && (
      <p className="rounded-card border border-warning-border bg-warning-soft p-3 text-warning">
        精算時期です（目安 {formatDate(props.settlementTargetDate)}）
      </p>
    )}
    <Card>
      <h2 className="text-muted text-sm">実質あと使える額</h2>
      <Amount value={props.spendableRemaining} className="font-bold text-hero" />
      <dl className="grid grid-cols-2 gap-2">
        <div>
          <dt>精算目安</dt>
          <dd>
            {formatDate(props.settlementTargetDate)}{" "}
            {props.pace.kind === "on_track" ? `あと ${props.pace.daysLeft} 日` : "精算時期"}
          </dd>
        </div>
        <div>
          <dt>{props.pace.kind === "on_track" ? "1 日目安" : "本日使える目安"}</dt>
          <dd>{formatYen(props.pace.perDay)}</dd>
        </div>
      </dl>
    </Card>
    {(props.dailyCap !== null || props.categoryLimits.length > 0) && (
      <Card>
        {props.dailyCap && (
          <>
            <h2>1 日上限 {formatYen(props.dailyCap.amount)}</h2>
            <dl className="grid grid-cols-2 gap-2">
              <div>
                <dt>今日の残り</dt>
                <dd>
                  <Amount value={props.dailyCap.todayRemaining} className="" />
                </dd>
              </div>
              <div>
                <dt>今週の残り</dt>
                <dd>
                  <Amount value={props.dailyCap.weekRemaining} className="" />
                </dd>
              </div>
            </dl>
          </>
        )}
        {props.categoryLimits.map((limit) => (
          <div key={limit.name}>
            <dl>
              <Row label={`${limit.name}（枠 ${formatYen(limit.limit)}）`}>
                <Amount value={limit.remaining} className="" />
                {limit.over && <span className="text-danger"> 枠超過</span>}
              </Row>
            </dl>
            <progress
              className="w-full accent-primary"
              aria-label={`${limit.name}の枠消化率`}
              max={limit.limit || 1}
              value={
                limit.limit === 0
                  ? Number(limit.over)
                  : Math.max(0, Math.min(limit.limit, limit.limit - limit.remaining))
              }
            />
          </div>
        ))}
      </Card>
    )}
    <Card>
      <dl className="grid grid-cols-2 gap-2">
        <div>
          <dt>デビット理論残高</dt>
          <dd>
            <Amount value={props.debitBalance} className="" />
          </dd>
        </div>
        <div>
          <dt>{props.external.label} 利用累計</dt>
          <dd>{formatYen(props.external.total)}</dd>
        </div>
      </dl>
    </Card>
    <div className="pb-24">
      <SuccessText
        message={
          props.recorded &&
          `${formatYen(props.recorded.amount)}（${props.recorded.categoryName}）を記録しました`
        }
      />
    </div>
    <nav
      aria-label="メイン"
      className="home-nav fixed inset-x-0 bottom-0 mx-auto grid max-w-md grid-cols-5 items-center gap-2 border-t border-border bg-surface p-2 text-center text-xs"
    >
      <a href="/" aria-current="page" className="grid min-h-11 place-items-center text-primary">
        ホーム
      </a>
      <span className="text-muted">明細</span>
      <button
        type="button"
        onClick={props.onRecord}
        className="min-h-11 rounded-pill bg-primary font-bold text-on-primary"
      >
        ＋ 記録
      </button>
      <span className="text-muted">精算</span>
      <span className="text-muted">設定</span>
    </nav>
    {props.form}
  </Page>
);
