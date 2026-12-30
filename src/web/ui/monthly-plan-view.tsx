// 1か月の計画画面（/settings/plan）の表示部品（Issue #192）
import { formatShortDate } from "../format/date";
import { formatYen } from "../format/yen";
import { ConfirmDialog } from "./dialog";
import { Badge, Banner, Toast } from "./feedback";
import { YenField } from "./fields";
import { ChevronRightIcon } from "./icons";
import { Card } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type PlanBoxView = {
  readonly id: number;
  readonly kind: "weekday" | "period";
  readonly name: string;
  readonly amountText: string;
  readonly amountError: string | null;
  readonly cycleAmount: number | null;
};

export type PlanRecurringCostsView = {
  readonly total: number;
  readonly includedCount: number;
  readonly unestimatedVariables: readonly { readonly id: number; readonly name: string }[];
  readonly occasional: readonly {
    readonly id: number;
    readonly name: string;
    readonly referenceAmount: number | null;
  }[];
};

export type PlanPeriodView = {
  readonly start: string;
  readonly end: string;
  readonly weekdays: number;
};

export type PreviousPlanActualView = {
  readonly startedOn: string;
  readonly completedOn: string;
  readonly salary: number;
  readonly recurringCostTotal: number;
  readonly variableTotal: number;
};

type Props = {
  readonly salaryText: string;
  readonly salaryError: string | null;
  readonly boxItems: readonly PlanBoxView[];
  readonly recurringCosts: PlanRecurringCostsView;
  readonly period: PlanPeriodView;
  readonly previousActual: PreviousPlanActualView | null;
  readonly surplus: number | null;
  readonly previewing: boolean;
  readonly previewError: string | null;
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly hasInputError: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly savedNotice: string | null;
  readonly discardConfirmOpen: boolean;
  readonly onRequestBack: () => void;
  readonly onOpenRecurringCosts: () => void;
  readonly onOpenBudgetBoxes: () => void;
  readonly onReload: () => void;
  readonly onRetryPreview: () => void;
  readonly onDismissSavedNotice: () => void;
  readonly onChangeSalary: (value: string) => void;
  readonly onChangeBoxAmount: (id: number, value: string) => void;
  readonly onSave: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onCancelDiscard: () => void;
};

const surplusHeading = (surplus: number | null): string =>
  surplus !== null && surplus < 0 ? "予算どおりだと足りない額" : "予算どおりなら余る額";

const surplusValue = (surplus: number | null): string => {
  if (surplus === null) {
    return "—";
  }
  return surplus < 0 ? formatYen(-surplus) : formatYen(surplus);
};

const surplusValueClass = (surplus: number | null): string => {
  if (surplus === null) {
    return "text-muted";
  }
  return surplus < 0 ? "text-danger" : "text-text";
};

const surplusBannerBgClass = (surplus: number | null): string =>
  surplus !== null && surplus < 0 ? "bg-danger-soft" : "bg-surface";

const boxLabel = (box: PlanBoxView): string => {
  switch (box.kind) {
    case "weekday":
      return `− ${box.name}（1日）`;
    case "period":
      return `− ${box.name}`;
  }
};

const variableActualLabel = (boxes: readonly PlanBoxView[]): string =>
  boxes.length === 0
    ? "変動費の前回の実績"
    : `${boxes.map((box) => box.name).join("＋")}の前回の実績`;

const formatOccasionalList = (items: PlanRecurringCostsView["occasional"]): string =>
  items
    .map((item) =>
      item.referenceAmount === null
        ? `${item.name}（目安なし）`
        : `${item.name} ${formatYen(item.referenceAmount)}`,
    )
    .join("・");

export const MonthlyPlanView = (props: Props) => {
  const pinnedHeader = (
    <div
      data-testid="plan-surplus-bar"
      className={`border-b border-border px-4 py-3 ${surplusBannerBgClass(props.surplus)}`}
    >
      <div className="flex min-w-0 items-baseline justify-between gap-3 lg:mx-auto lg:w-full lg:max-w-2xl">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="font-medium text-sm text-text">{surplusHeading(props.surplus)}</span>
          {props.previewing ? <span className="text-muted text-xs">計算中…</span> : null}
        </div>
        <span
          className={`shrink-0 font-bold text-2xl tabular-nums wrap-anywhere ${surplusValueClass(props.surplus)}`}
        >
          {surplusValue(props.surplus)}
        </span>
      </div>
      {props.previewError === null ? null : (
        <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2 lg:mx-auto lg:w-full lg:max-w-2xl">
          <span role="alert" className="min-w-0 flex-1 text-danger text-xs">
            {props.previewError}
          </span>
          <button
            type="button"
            onClick={props.onRetryPreview}
            className="min-h-11 shrink-0 rounded-control border border-border-strong bg-surface px-3 py-1.5 font-medium text-primary text-xs"
          >
            再計算
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <FocusShell
        title="1か月の計画"
        backLabel="設定"
        onBack={props.onRequestBack}
        topTrailing={props.dirty ? <Badge tone="warning">未保存</Badge> : undefined}
        pinnedHeader={pinnedHeader}
        footer={
          <StickyActionBar
            primaryLabel={props.saving ? "保存しています…" : "保存する"}
            onPrimary={props.onSave}
            primaryDisabled={props.saving || !props.dirty || props.hasInputError}
          />
        }
      >
        {props.bannerError === null ? null : (
          <Banner
            tone="danger"
            message={props.bannerError}
            {...(props.bannerReload
              ? { action: { label: "再読み込み", onClick: props.onReload } }
              : {})}
          />
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            props.onSave();
          }}
        >
          <fieldset disabled={props.saving} className="flex min-w-0 flex-col gap-4">
            <Card>
              <div className="flex min-w-0 flex-col divide-y divide-border">
                <div className="flex min-w-0 flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
                  <YenField
                    label="給料の見込み"
                    placeholder="例：250,000"
                    value={props.salaryText}
                    error={props.salaryError}
                    disabled={props.saving}
                    onChange={props.onChangeSalary}
                  />
                  {props.previousActual === null ? null : (
                    <p className="text-muted text-xs tabular-nums">
                      {`前回の実績 ${formatYen(props.previousActual.salary)}`}
                    </p>
                  )}
                </div>

                <div className="flex min-w-0 flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={props.onOpenRecurringCosts}
                    className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-control border border-border-strong bg-surface px-3 py-2 text-left"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-medium text-sm text-text">− 定期支出</span>
                      <span className="text-muted text-xs tabular-nums">
                        {`${props.recurringCosts.includedCount} 件`}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-bold text-base text-text tabular-nums">
                        {formatYen(props.recurringCosts.total)}
                      </span>
                      <span className="text-muted">
                        <ChevronRightIcon size="sm" />
                      </span>
                    </div>
                  </button>
                  {props.recurringCosts.unestimatedVariables.length === 0 ? null : (
                    <p className="break-words text-warning text-xs">
                      {`目安額なし：${props.recurringCosts.unestimatedVariables.map((item) => item.name).join("・")}`}
                    </p>
                  )}
                  {props.recurringCosts.occasional.length === 0 ? null : (
                    <p className="break-words text-muted text-xs tabular-nums">
                      {`不定期（発生した月だけ）：${formatOccasionalList(props.recurringCosts.occasional)}`}
                    </p>
                  )}
                  {props.previousActual === null ? null : (
                    <p className="text-muted text-xs tabular-nums">
                      {`前回の実績 ${formatYen(props.previousActual.recurringCostTotal)}`}
                    </p>
                  )}
                </div>

                {props.boxItems.map((box) => (
                  <div
                    key={box.id}
                    className="flex min-w-0 flex-col gap-1.5 py-4 first:pt-0 last:pb-0"
                  >
                    <YenField
                      label={boxLabel(box)}
                      placeholder={box.kind === "weekday" ? "例：600" : "例：38,000"}
                      value={box.amountText}
                      error={box.amountError}
                      disabled={props.saving}
                      onChange={(value) => props.onChangeBoxAmount(box.id, value)}
                    />
                    {box.kind === "weekday" ? (
                      <p className="text-muted text-xs tabular-nums">
                        {`× 平日 ${props.period.weekdays}日 ＝ ${box.cycleAmount === null ? "—" : formatYen(box.cycleAmount)}`}
                      </p>
                    ) : null}
                  </div>
                ))}

                {props.previousActual === null ? null : (
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 py-4 first:pt-0 last:pb-0">
                    <span className="text-muted text-xs">
                      {variableActualLabel(props.boxItems)}
                    </span>
                    <span className="shrink-0 font-medium text-sm text-text tabular-nums">
                      {formatYen(props.previousActual.variableTotal)}
                    </span>
                  </div>
                )}
              </div>
            </Card>

            <button
              type="button"
              onClick={props.onOpenBudgetBoxes}
              className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold text-sm text-text">枠の名前を変える</span>
                <span className="text-muted text-xs">ホームや計画に表示する名前を編集します</span>
              </div>
              <span className="shrink-0 text-muted">
                <ChevronRightIcon size="sm" />
              </span>
            </button>

            <Card variant="subtle">
              <ul className="flex flex-col gap-1 text-muted text-xs tabular-nums">
                {props.previousActual === null ? null : (
                  <li>
                    {`前回の実績は ${formatShortDate(props.previousActual.startedOn)}〜${formatShortDate(props.previousActual.completedOn)} の精算`}
                  </li>
                )}
                <li>予算の変更は次回の精算から</li>
                <li>
                  {`平日は ${formatShortDate(props.period.start)}〜${formatShortDate(props.period.end)} で数えています`}
                </li>
              </ul>
            </Card>
          </fieldset>
        </form>
      </FocusShell>

      <Toast message={props.savedNotice} onDismiss={props.onDismissSavedNotice} />

      <ConfirmDialog
        open={props.discardConfirmOpen}
        title="未保存の変更があります"
        description="保存していない変更を破棄してこの画面から移動しますか？"
        confirmLabel="破棄して移動"
        cancelLabel="編集を続ける"
        tone="danger"
        onConfirm={props.onConfirmDiscard}
        onCancel={props.onCancelDiscard}
      />
    </>
  );
};
