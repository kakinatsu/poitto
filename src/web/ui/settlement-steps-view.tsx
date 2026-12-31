// 月次精算ウィザード Step 1〜3 の表示部品（要件 §5.3・§5.9、ui-design §6.6）
import { type ReactNode, useId, useState } from "react";
import { formatDate } from "../format/date";
import { formatYen, parseYen } from "../format/yen";
import { AccordionSection, SwitchRow } from "./controls";
import { BottomSheet } from "./dialog";
import { Badge, Banner } from "./feedback";
import { YenField } from "./fields";
import { AlertIcon, TrashIcon } from "./icons";
import { Button, Card, TextField } from "./parts";

export type CostGroupLabelKey = "living" | "subscription" | "debt_minimum" | "other";

export type Step2RowView =
  | {
      readonly key: string;
      readonly kind: "variable";
      readonly recurringCostId: number;
      readonly costGroup: CostGroupLabelKey;
      readonly chargeDay: number;
      readonly name: string;
      readonly amountText: string;
      readonly previousAmount: number | null;
    }
  | {
      readonly key: string;
      readonly kind: "occasional";
      readonly recurringCostId: number;
      readonly costGroup: CostGroupLabelKey;
      readonly chargeDay: number;
      readonly name: string;
      readonly enabled: boolean;
      readonly amountText: string;
      readonly hintPossible: boolean;
    }
  | {
      readonly key: string;
      readonly kind: "fixed_or_annual";
      readonly ruleKind: "fixed" | "annual_reserve";
      readonly recurringCostId: number;
      readonly costGroup: CostGroupLabelKey;
      readonly chargeDay: number;
      readonly name: string;
      readonly entryMode: "master" | "manual";
      readonly amountText: string;
      readonly masterAmount: number | null;
      readonly renewalReminder: boolean;
    }
  | {
      readonly key: string;
      readonly kind: "adhoc";
      readonly name: string;
      readonly amountText: string;
    };

const COST_GROUP_LABELS = {
  living: "生活費",
  subscription: "サブスク",
  debt_minimum: "最低返済",
  other: "その他",
} as const satisfies Record<CostGroupLabelKey, string>;

type Step1Props = {
  readonly salaryText: string;
  readonly salaryWasUnset: boolean;
  readonly extraIncomeText: string;
  readonly extraIncomeMemo: string;
  readonly salaryError: string | null;
  readonly extraIncomeError: string | null;
  readonly extraIncomeMemoError: string | null;
  readonly busy: boolean;
  readonly onSalaryChange: (text: string) => void;
  readonly onExtraIncomeChange: (text: string) => void;
  readonly onExtraIncomeMemoChange: (text: string) => void;
};

export const Step1IncomeView = (props: Step1Props) => {
  const hasExtra = props.extraIncomeText.trim() !== "" || props.extraIncomeMemo.trim() !== "";
  const extraParsed = parseYen(props.extraIncomeText);
  const extraSummary =
    props.extraIncomeText.trim() !== "" && extraParsed.ok
      ? formatYen(extraParsed.value)
      : hasExtra
        ? "入力あり"
        : "なし";

  return (
    <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-4">
      <Card>
        <YenField
          label="今月の給料"
          placeholder="例：250,000"
          value={props.salaryText}
          {...(props.salaryWasUnset
            ? {
                hint: "初期値として「1か月の計画」の「給料の見込み」を入れています。実際の額に直せます。",
              }
            : {})}
          error={props.salaryError}
          disabled={props.busy}
          onChange={props.onSalaryChange}
        />
      </Card>
      <AccordionSection
        title="臨時収入を追加する（任意）"
        summary={extraSummary}
        defaultOpen={hasExtra}
      >
        <YenField
          label="臨時収入"
          placeholder="例：10,000"
          value={props.extraIncomeText}
          hint="返金や立替分の入金も、ここに入れてください（0円〜1億円）。"
          error={props.extraIncomeError}
          disabled={props.busy}
          onChange={props.onExtraIncomeChange}
        />
        <TextField
          label="メモ（任意）"
          value={props.extraIncomeMemo}
          maxLength={200}
          hint="200 文字以内"
          error={props.extraIncomeMemoError}
          disabled={props.busy}
          onChange={props.onExtraIncomeMemoChange}
        />
      </AccordionSection>
    </fieldset>
  );
};

type Step2Props = {
  readonly rows: readonly Step2RowView[];
  readonly rowErrors: Readonly<Record<string, string>>;
  readonly unconfirmedCount: number;
  readonly renewalReminders: readonly string[];
  readonly newAdhocName: string;
  readonly newAdhocAmountText: string;
  readonly adhocNameError: string | null;
  readonly adhocAmountError: string | null;
  readonly adhocSubmitError: string | null;
  readonly busy: boolean;
  readonly onAmountChange: (key: string, text: string) => void;
  readonly onFillVariablePrevious: (key: string, previousAmount: number) => void;
  readonly onResetMaster: (key: string) => void;
  readonly onToggleOccasional: (key: string, enabled: boolean) => void;
  readonly onAdhocNameChange: (text: string) => void;
  readonly onAdhocAmountChange: (text: string) => void;
  readonly onAddAdhoc: () => void;
  readonly onRemoveAdhoc: (key: string) => void;
};

const displayAdhocAmount = (amountText: string): string => {
  const parsed = parseYen(amountText);
  return parsed.ok ? formatYen(parsed.value) : `${amountText}円`;
};

/** 引き落とし日の小さな表示（例：27日）。引き落とし済みかどうかは尋ねない（ui-design §6.6） */
const ChargeDay = ({ day }: { readonly day: number }) => (
  <span className="text-muted text-xs tabular-nums">{`${day}日`}</span>
);

export const Step2CostsView = (props: Step2Props) => {
  const variableRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "variable" }> => row.kind === "variable",
  );
  const occasionalRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "occasional" }> =>
      row.kind === "occasional",
  );
  const fixedOrAnnualRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "fixed_or_annual" }> =>
      row.kind === "fixed_or_annual",
  );
  const adhocRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "adhoc" }> => row.kind === "adhoc",
  );

  const hasMasterRows =
    variableRows.length > 0 || occasionalRows.length > 0 || fixedOrAnnualRows.length > 0;

  return (
    <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-4">
      <Card variant="subtle">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-sm text-text">
            {props.unconfirmedCount === 0
              ? "すべて確定済み"
              : `未確定の項目：あと ${props.unconfirmedCount} 件`}
          </span>
          <Badge tone={props.unconfirmedCount === 0 ? "success" : "warning"}>
            {props.unconfirmedCount === 0 ? "完了" : "要入力"}
          </Badge>
        </div>
        <p className="text-muted text-xs">確定後の見込みは Step 4 で表示されます。</p>
      </Card>

      {variableRows.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-3">
          <h2 className="font-bold text-sm text-text">毎月変動（要入力）</h2>
          {variableRows.map((row) => {
            const unconfirmed = row.amountText.trim() === "";
            const prev = row.previousAmount;
            return (
              <section
                key={row.key}
                className={`flex min-w-0 flex-col gap-3 rounded-card border p-4 ${
                  unconfirmed ? "border-warning-border bg-warning-soft" : "border-border bg-surface"
                }`}
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 break-words font-bold text-sm text-text">
                      {row.name}
                    </span>
                    <Badge tone="neutral">{COST_GROUP_LABELS[row.costGroup]}</Badge>
                    <ChargeDay day={row.chargeDay} />
                  </div>
                  <Badge tone={unconfirmed ? "warning" : "success"}>
                    {unconfirmed ? "要入力" : "確定済み"}
                  </Badge>
                </div>
                <YenField
                  label={`${row.name}の金額`}
                  placeholder="例：5,000"
                  value={row.amountText}
                  hint={prev !== null ? `前月実績：${formatYen(prev)}` : "前月の実績はありません"}
                  error={props.rowErrors[row.key] ?? null}
                  disabled={props.busy}
                  {...(prev !== null
                    ? {
                        quickActions: [
                          {
                            label: `前月 ${formatYen(prev)} を入力`,
                            onClick: () => props.onFillVariablePrevious(row.key, prev),
                          },
                        ],
                      }
                    : {})}
                  onChange={(text) => props.onAmountChange(row.key, text)}
                />
              </section>
            );
          })}
        </div>
      ) : null}

      {occasionalRows.length > 0 ? (
        <Card>
          <h2 className="font-bold text-sm text-text">不定期（発生時のみ）</h2>
          <ul className="flex flex-col divide-y divide-border">
            {occasionalRows.map((row) => (
              <li key={row.key} className="flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0">
                {row.hintPossible ? (
                  <div className="flex">
                    <Badge tone="warning">今月請求の可能性あり</Badge>
                  </div>
                ) : null}
                <SwitchRow
                  label={row.name}
                  description={`${row.chargeDay}日・${row.enabled ? "今月の請求額を入力" : "今月なし（0円確定）"}`}
                  checked={row.enabled}
                  disabled={props.busy}
                  onChange={(checked) => props.onToggleOccasional(row.key, checked)}
                />
                {row.enabled ? (
                  <YenField
                    label={`${row.name}の金額`}
                    placeholder="例：6,000"
                    value={row.amountText}
                    error={props.rowErrors[row.key] ?? null}
                    disabled={props.busy}
                    onChange={(text) => props.onAmountChange(row.key, text)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {fixedOrAnnualRows.length > 0 ? (
        <AccordionSection
          title="毎月定額・まとめ払い積立"
          summary={`${fixedOrAnnualRows.length}件`}
          defaultOpen={false}
          subline={
            props.renewalReminders.length > 0 ? (
              <p className="break-words font-medium text-warning">
                {`今月引き落とし：${props.renewalReminders.join("・")}`}
              </p>
            ) : undefined
          }
        >
          <ul className="flex min-w-0 flex-col gap-3">
            {fixedOrAnnualRows.map((row) => (
              <li
                key={row.key}
                className="flex min-w-0 flex-col gap-2 rounded-control border border-border bg-surface p-3"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="min-w-0 break-words font-bold text-sm text-text">
                    {row.name}
                  </span>
                  <Badge tone="neutral">
                    {row.ruleKind === "fixed" ? "毎月定額" : "まとめ払い積立"}
                  </Badge>
                  <ChargeDay day={row.chargeDay} />
                  {row.renewalReminder ? <Badge tone="warning">今月引き落とし</Badge> : null}
                  {row.entryMode === "manual" ? <Badge tone="primary">手動変更</Badge> : null}
                </div>
                <YenField
                  label={`${row.name}の金額`}
                  value={row.amountText}
                  {...(row.entryMode === "master" && row.masterAmount === null
                    ? {
                        placeholder: "マスタ額に戻す予定",
                        hint: "保存するとマスタの基準額に戻ります。",
                      }
                    : {})}
                  error={props.rowErrors[row.key] ?? null}
                  disabled={props.busy}
                  onChange={(text) => props.onAmountChange(row.key, text)}
                />
                {row.entryMode === "manual" ? (
                  <div className="flex">
                    <Button
                      variant="secondary"
                      disabled={props.busy}
                      onClick={() => props.onResetMaster(row.key)}
                    >
                      マスタ額に戻す
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </AccordionSection>
      ) : null}

      {hasMasterRows ? null : (
        <Card variant="subtle">
          <p className="text-muted text-sm">登録済みの定期支出はありません。</p>
        </Card>
      )}

      <Card>
        <div className="flex flex-col gap-1">
          <h2 className="font-bold text-sm text-text">臨時固定費（任意）</h2>
          <p className="text-muted text-xs">
            その月限りの単発の固定支出（冠婚葬祭など）を追加します。今回の期間中に支払い済みのものを入れます。
          </p>
        </div>

        {adhocRows.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {adhocRows.map((row) => (
              <li
                key={row.key}
                className="flex min-w-0 items-center justify-between gap-2 rounded-control bg-surface-subtle p-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="min-w-0 break-words font-medium text-sm text-text">
                    {row.name}
                  </span>
                  <span className="font-bold text-sm text-text tabular-nums">
                    {displayAdhocAmount(row.amountText)}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`${row.name}を削除`}
                  disabled={props.busy}
                  onClick={() => props.onRemoveAdhoc(row.key)}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control border border-border-strong bg-surface text-danger disabled:opacity-50"
                >
                  <TrashIcon size="sm" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {props.adhocSubmitError === null ? null : (
          <Banner tone="danger" message={props.adhocSubmitError} />
        )}

        <div className="flex min-w-0 flex-col gap-3 border-t border-border pt-3">
          <TextField
            label="臨時固定費の項目名"
            placeholder="例：冠婚葬祭"
            value={props.newAdhocName}
            maxLength={50}
            error={props.adhocNameError}
            disabled={props.busy}
            onChange={props.onAdhocNameChange}
          />
          <YenField
            label="臨時固定費の金額"
            placeholder="例：5,000"
            value={props.newAdhocAmountText}
            error={props.adhocAmountError}
            disabled={props.busy}
            onChange={props.onAdhocAmountChange}
          />
          <div className="flex">
            <Button variant="secondary" disabled={props.busy} onClick={props.onAddAdhoc}>
              臨時固定費を追加
            </Button>
          </div>
        </div>
      </Card>
    </fieldset>
  );
};

export type BalancePlaceKey = "main" | "debit" | "suica" | "paypay" | "cash";

const PLACE_LABELS = {
  main: "メイン口座",
  debit: "デビット口座",
  suica: "Suica",
  paypay: "PayPay",
  cash: "現金",
} as const satisfies Record<BalancePlaceKey, string>;

const PLACE_ORDER = [
  "main",
  "debit",
  "suica",
  "paypay",
  "cash",
] as const satisfies readonly BalancePlaceKey[];

export type CardAmountKey = "billed" | "pending";

export type Step3CardView = {
  readonly cardId: number;
  readonly name: string;
  /** 前に写した合計。2 つの額の内訳が分からないときだけ入る */
  readonly savedTotal: number | null;
  readonly billedText: string;
  readonly pendingText: string;
  readonly billedError: string | null;
  readonly pendingError: string | null;
};

/** 引き落とし日を過ぎたばかりの定期支出。unreflected は「まだ引かれていない」と選んだか */
export type RecentChargeView = {
  readonly recurringCostId: number;
  readonly name: string;
  readonly chargedOn: string;
  /** 毎月変動の金額が未確定なら null */
  readonly amount: number | null;
  readonly unreflected: boolean;
};

type Step3Props = {
  readonly places: Readonly<Record<BalancePlaceKey, string>>;
  readonly placeErrors: Readonly<Partial<Record<BalancePlaceKey, string>>>;
  readonly recentCharges: readonly RecentChargeView[];
  readonly cards: readonly Step3CardView[];
  readonly stale: boolean;
  readonly cardsChanged: boolean;
  readonly busy: boolean;
  readonly onPlaceChange: (place: BalancePlaceKey, text: string) => void;
  readonly onChargeUnreflectedChange: (recurringCostId: number, unreflected: boolean) => void;
  readonly onCardChange: (cardId: number, field: CardAmountKey, text: string) => void;
};

type Step3HelpTopic = "balances" | "charges" | "cards";

type HelpItem = {
  readonly question: string;
  readonly answer: string;
  readonly example?: string;
  readonly warn?: boolean;
};

const helpSheetContent = (
  topic: Step3HelpTopic,
): { readonly title: string; readonly items: readonly HelpItem[] } => {
  switch (topic) {
    case "balances":
      return {
        title: "今の残高の写し方",
        items: [
          {
            question: "銀行アプリなどがメンテナンス中のとき",
            answer: "少し前の残高をそのまま写して構いません。",
          },
          {
            question: "使っていない口座・電子マネー",
            answer: "空欄のままで大丈夫です（0 円として扱います）。",
          },
        ],
      };
    case "charges":
      return {
        title: "まだ引かれていない定期支出",
        items: [
          {
            question: "オンにするとどうなる？",
            answer: "写した残高から、アプリが自動で引きます（自分で引き算しなくて大丈夫です）。",
          },
          {
            question: "引き落とし日が土日祝のとき",
            answer:
              "次の平日に引かれることがあります。銀行の残高からまだ引かれていなければオンにします。",
          },
        ],
      };
    case "cards":
      return {
        title: "カードの未払いの写し方",
        items: [
          {
            question: "どの額を入れる？",
            answer: "写した残高から、まだ引かれていない額を入れます。",
          },
          {
            question: "2 つの欄の入れ方",
            answer:
              "カード会社のアプリの「次回請求額」と「未確定の利用額」をそのまま写します。2 欄の足し算はアプリがします。",
          },
          {
            question: "引き落とし前に「次回請求額」が翌月分に変わっていたら",
            answer:
              "まだ口座から引かれていない今月分を、自分で足してから「次回請求額」に入れます。",
            example: "例：今月分 30,000円（未引落）＋ 翌月分 20,000円 →「次回請求額」に 50,000",
            warn: true,
          },
        ],
      };
  }
};

const Step3HelpSheet = ({
  topic,
  onClose,
}: {
  readonly topic: Step3HelpTopic | null;
  readonly onClose: () => void;
}) => {
  const content = topic === null ? null : helpSheetContent(topic);
  return (
    <BottomSheet open={content !== null} title={content?.title ?? ""} onClose={onClose}>
      {content === null ? null : (
        <ul className="flex min-w-0 flex-col gap-2">
          {content.items.map((item) => (
            <li
              key={item.question}
              className={
                item.warn === true
                  ? "flex min-w-0 flex-col gap-1.5 rounded-control border border-warning-border bg-warning-soft px-3 py-2.5"
                  : "flex min-w-0 flex-col gap-1 rounded-control border border-border bg-surface-subtle px-3 py-2.5"
              }
            >
              <p
                className={
                  item.warn === true
                    ? "flex items-start gap-1.5 break-words font-bold text-sm text-warning"
                    : "break-words font-bold text-sm text-text"
                }
              >
                {item.warn === true ? (
                  <span className="mt-0.5 shrink-0">
                    <AlertIcon size="sm" />
                  </span>
                ) : null}
                <span>{item.question}</span>
              </p>
              <p
                className={
                  item.warn === true
                    ? "break-words text-text text-xs leading-relaxed"
                    : "break-words text-muted text-xs leading-relaxed"
                }
              >
                {item.answer}
              </p>
              {item.example === undefined ? null : (
                <p className="break-words rounded-control border border-warning-border bg-surface px-2.5 py-1.5 font-semibold text-text text-xs tabular-nums">
                  {item.example}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
};

const Step3Notice = ({
  message,
  bold = false,
}: {
  readonly message: string;
  readonly bold?: boolean;
}) => (
  <div
    role="alert"
    className={`flex min-w-0 gap-2 rounded-control border border-warning-border bg-warning-soft px-3 py-2.5 text-warning text-xs ${
      bold ? "items-center font-bold" : "items-start"
    }`}
  >
    <span className={bold ? "shrink-0" : "mt-0.5 shrink-0"}>
      <AlertIcon size="sm" />
    </span>
    <p className="min-w-0 flex-1 break-words">{message}</p>
  </div>
);

const HelpButton = ({
  ariaLabel,
  onClick,
}: {
  readonly ariaLabel: string;
  readonly onClick: () => void;
}) => (
  <button
    type="button"
    aria-label={ariaLabel}
    aria-haspopup="dialog"
    onClick={onClick}
    className="-my-2 -mr-2.5 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-pill"
  >
    <span
      aria-hidden="true"
      className="inline-flex size-7 items-center justify-center rounded-pill border border-border-strong bg-surface font-bold text-primary text-sm leading-none"
    >
      ？
    </span>
  </button>
);

const InlineYenRow = ({
  label,
  prefix,
  labelWidth,
  value,
  placeholder,
  error,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly prefix?: string;
  readonly labelWidth: "place" | "card";
  readonly value: string;
  readonly placeholder?: string;
  readonly error: string | null;
  readonly disabled: boolean;
  readonly onChange: (text: string) => void;
}) => {
  const inputId = useId();
  const errorId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1 py-1.5 first:pt-0 last:pb-0">
      <div className="flex min-h-11 min-w-0 items-center justify-between gap-1.5">
        <span
          className={
            labelWidth === "place"
              ? "w-24 shrink-0 break-words font-medium text-sm text-text"
              : "w-26 shrink-0 break-words font-medium text-muted text-xs"
          }
        >
          {prefix === undefined ? null : <span aria-hidden="true">{prefix}</span>}
          <label htmlFor={inputId}>{label}</label>
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <input
            id={inputId}
            type="text"
            inputMode="numeric"
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={error !== null}
            aria-describedby={error !== null ? errorId : undefined}
            onChange={(event) => onChange(event.target.value)}
            className={`min-h-11 w-full min-w-0 rounded-control border bg-surface px-2 py-2 text-right font-semibold text-base text-text tabular-nums disabled:bg-surface-subtle disabled:opacity-50 ${
              error !== null ? "border-danger" : "border-border-strong"
            }`}
          />
          <span className="shrink-0 font-medium text-sm text-text">円</span>
        </div>
      </div>
      {error === null ? null : (
        <p id={errorId} role="alert" className="break-words text-danger text-xs">
          {error}
        </p>
      )}
    </div>
  );
};

const CompactCard = ({ children }: { readonly children: ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-2.5 rounded-card border border-border bg-surface px-3 py-3">
    {children}
  </section>
);

/** 写した残高にまだ反映されていない定期支出を選ぶ。引き落とし日を過ぎたばかりの項目がなければ出さない */
const RecentChargesCard = (
  props: Pick<Step3Props, "recentCharges" | "busy" | "onChargeUnreflectedChange"> & {
    readonly onOpenHelp: () => void;
  },
) =>
  props.recentCharges.length === 0 ? null : (
    <CompactCard>
      <div className="flex flex-col gap-1">
        <div className="flex min-h-7 min-w-0 items-center justify-between gap-2">
          <h2 className="min-w-0 break-words font-bold text-sm text-text">
            まだ引かれていない定期支出
          </h2>
          <HelpButton
            ariaLabel="まだ引かれていない定期支出の説明を見る"
            onClick={props.onOpenHelp}
          />
        </div>
        <p className="text-muted text-xs">写した残高からまだ引かれていないものをオンにします。</p>
        <p className="text-muted text-xs">カード払いは、カードアプリに未反映ならオンにします。</p>
      </div>
      <ul className="flex min-w-0 flex-col gap-2">
        {props.recentCharges.map((charge) => (
          <li key={charge.recurringCostId}>
            <SwitchRow
              label={charge.name}
              description={`${formatDate(charge.chargedOn)} 引き落とし・${charge.amount === null ? "金額は未確定" : formatYen(charge.amount)}`}
              checked={charge.unreflected}
              disabled={props.busy}
              onChange={(checked) =>
                props.onChargeUnreflectedChange(charge.recurringCostId, checked)
              }
            />
          </li>
        ))}
      </ul>
    </CompactCard>
  );

const Step3CardItem = ({
  card,
  stale,
  busy,
  expanded,
  onExpand,
  onCollapse,
  onCardChange,
}: {
  readonly card: Step3CardView;
  readonly stale: boolean;
  readonly busy: boolean;
  readonly expanded: boolean;
  readonly onExpand: () => void;
  readonly onCollapse: () => void;
  readonly onCardChange: (cardId: number, field: CardAmountKey, text: string) => void;
}) => {
  const hasInputOrError =
    card.billedText !== "" ||
    card.pendingText !== "" ||
    card.billedError !== null ||
    card.pendingError !== null;
  const isEditing = card.savedTotal === null || stale || expanded || hasInputOrError;

  return (
    <li className="min-w-0 rounded-control border border-border bg-surface-subtle px-2.5 py-2.5">
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="sr-only">{card.name}</legend>
        {!isEditing && card.savedTotal !== null ? (
          <div className="flex min-h-11 min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="break-words font-bold text-sm text-text">{card.name}</span>
              <span className="break-words text-muted text-xs tabular-nums">
                {`この下書きで写した合計 ${formatYen(card.savedTotal)}（変更なければそのまま）`}
              </span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onExpand}
              className="min-h-11 shrink-0 rounded-control border border-border-strong bg-surface px-3 py-2 font-bold text-primary text-xs disabled:opacity-50"
            >
              入れ直す
            </button>
          </div>
        ) : (
          <>
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span className="min-w-0 break-words font-bold text-sm text-text">{card.name}</span>
              {card.savedTotal !== null && !stale && !hasInputOrError ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCollapse}
                  className="min-h-11 shrink-0 rounded-control border border-border-strong bg-surface px-2.5 py-2 font-semibold text-muted text-xs disabled:opacity-50"
                >
                  やめる
                </button>
              ) : null}
            </div>
            {card.savedTotal === null ? null : (
              <p className="break-words text-muted text-xs tabular-nums">
                {`この下書きで写した合計 ${formatYen(card.savedTotal)}・直すときは 2 欄とも入力（なければ 0）`}
              </p>
            )}
            <div className="flex min-w-0 flex-col divide-y divide-border">
              <InlineYenRow
                label="次回請求額"
                labelWidth="card"
                {...(card.savedTotal === null ? { placeholder: "0" } : {})}
                value={card.billedText}
                error={card.billedError}
                disabled={busy}
                onChange={(text) => onCardChange(card.cardId, "billed", text)}
              />
              <InlineYenRow
                prefix="＋ "
                label="未確定の利用額"
                labelWidth="card"
                {...(card.savedTotal === null ? { placeholder: "0" } : {})}
                value={card.pendingText}
                error={card.pendingError}
                disabled={busy}
                onChange={(text) => onCardChange(card.cardId, "pending", text)}
              />
            </div>
          </>
        )}
      </fieldset>
    </li>
  );
};

/** Step 3「残高を写す」（要件 §5.3-3、ui-design §6.6）。計算結果はここでは出さない */
export const Step3BalancesView = (props: Step3Props) => {
  const [helpTopic, setHelpTopic] = useState<Step3HelpTopic | null>(null);
  const [expandedCardIds, setExpandedCardIds] = useState<readonly number[]>([]);

  const expandCard = (cardId: number) => {
    setExpandedCardIds((current) => (current.includes(cardId) ? current : [...current, cardId]));
  };
  const collapseCard = (cardId: number) => {
    setExpandedCardIds((current) => current.filter((id) => id !== cardId));
  };

  return (
    <>
      <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-3">
        <Step3Notice bold={true} message="振替をする前に写す（後だと記録漏れに見えます）" />
        {props.cardsChanged ? (
          <Step3Notice message="カードが変更されました。下の「カードの未払い」を確かめてください。" />
        ) : null}

        <CompactCard>
          <div className="flex min-h-7 min-w-0 items-center justify-between gap-2">
            <h2 className="min-w-0 break-words font-bold text-sm text-text">今の残高</h2>
            <div className="flex shrink-0 items-center gap-2">
              <Badge tone="neutral">空欄は 0 円</Badge>
              <HelpButton
                ariaLabel="今の残高の写し方を見る"
                onClick={() => setHelpTopic("balances")}
              />
            </div>
          </div>
          {props.stale ? (
            <Step3Notice message="残高を写したあとに支出が変更されました。今の残高とカードの未払いを確かめ直してください。" />
          ) : null}
          <div className="flex min-w-0 flex-col divide-y divide-border">
            {PLACE_ORDER.map((place) => (
              <InlineYenRow
                key={place}
                label={PLACE_LABELS[place]}
                labelWidth="place"
                placeholder="0"
                value={props.places[place]}
                error={props.placeErrors[place] ?? null}
                disabled={props.busy}
                onChange={(text) => props.onPlaceChange(place, text)}
              />
            ))}
          </div>
        </CompactCard>

        <RecentChargesCard
          recentCharges={props.recentCharges}
          busy={props.busy}
          onChargeUnreflectedChange={props.onChargeUnreflectedChange}
          onOpenHelp={() => setHelpTopic("charges")}
        />

        <CompactCard>
          <div className="flex min-h-7 min-w-0 items-center justify-between gap-2">
            <h2 className="min-w-0 break-words font-bold text-sm text-text">カードの未払い</h2>
            <HelpButton
              ariaLabel="カードの未払いの写し方を見る"
              onClick={() => setHelpTopic("cards")}
            />
          </div>
          {props.stale && props.cards.length > 0 ? (
            <Step3Notice message="残高を写したあとに支出が変更されました。カードの未払いも確かめ直してください。" />
          ) : null}
          {props.cardsChanged ? (
            <Step3Notice message="カードが追加・アーカイブされました。下の欄を確かめてください。" />
          ) : null}
          {props.cards.length === 0 ? (
            <p className="text-muted text-sm">使っているカードはありません。</p>
          ) : (
            <ul className="flex min-w-0 flex-col gap-2.5">
              {props.cards.map((card) => (
                <Step3CardItem
                  key={card.cardId}
                  card={card}
                  stale={props.stale}
                  busy={props.busy}
                  expanded={expandedCardIds.includes(card.cardId)}
                  onExpand={() => expandCard(card.cardId)}
                  onCollapse={() => collapseCard(card.cardId)}
                  onCardChange={props.onCardChange}
                />
              ))}
            </ul>
          )}
        </CompactCard>
      </fieldset>

      <Step3HelpSheet topic={helpTopic} onClose={() => setHelpTopic(null)} />
    </>
  );
};
