// 月次精算ウィザード Step 1〜3 の表示部品（要件 §5.3・§5.9、ui-design §6.6）
import { formatDate } from "../format/date";
import { formatYen, parseYen } from "../format/yen";
import { AccordionSection, SwitchRow } from "./controls";
import { Badge, Banner } from "./feedback";
import { YenField } from "./fields";
import { TrashIcon } from "./icons";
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
                hint: "初期値として基本設定の「給料の手取り目安」を入れています。実際の額に直せます。",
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
          title="毎月定額・年払い積立"
          summary={`${fixedOrAnnualRows.length}件`}
          defaultOpen={false}
          subline={
            props.renewalReminders.length > 0 ? (
              <p className="break-words font-medium text-warning">
                {`更新月リマインド：${props.renewalReminders.join("・")}`}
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
                    {row.ruleKind === "fixed" ? "毎月定額" : "年払い積立"}
                  </Badge>
                  <ChargeDay day={row.chargeDay} />
                  {row.renewalReminder ? <Badge tone="warning">今月が更新月</Badge> : null}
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
            placeholder="例：年払い不足分"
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

/** 写した残高にまだ反映されていない定期支出を選ぶ。引き落とし日を過ぎたばかりの項目がなければ出さない */
const RecentChargesCard = (
  props: Pick<Step3Props, "recentCharges" | "busy" | "onChargeUnreflectedChange">,
) =>
  props.recentCharges.length === 0 ? null : (
    <Card>
      <div className="flex flex-col gap-1">
        <h2 className="font-bold text-sm text-text">まだ引かれていない定期支出</h2>
        <p className="text-muted text-xs">
          上で写した残高からまだ引かれていないものを、オンにします。引き算はアプリがします。
        </p>
        <p className="text-muted text-xs">
          引き落とし日が土日祝なら、次の平日に引かれることがあります。カード払いの項目は、カードのアプリにまだ出ていなければオンにします。
        </p>
      </div>
      <ul className="flex min-w-0 flex-col gap-2">
        {props.recentCharges.map((charge) => (
          <li key={charge.recurringCostId}>
            <SwitchRow
              label={charge.name}
              description={`引き落とし日 ${formatDate(charge.chargedOn)}・${charge.amount === null ? "金額は未確定" : formatYen(charge.amount)}`}
              checked={charge.unreflected}
              disabled={props.busy}
              onChange={(checked) =>
                props.onChargeUnreflectedChange(charge.recurringCostId, checked)
              }
            />
          </li>
        ))}
      </ul>
    </Card>
  );

/** Step 3「残高を写す」（要件 §5.3-3、ui-design §6.6）。計算結果はここでは出さない */
export const Step3BalancesView = (props: Step3Props) => (
  <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-4">
    <Banner
      tone="warning"
      title="振替をする前に写してください"
      message="振替の後に写すと、その額が記録漏れに見えます。"
    />
    {props.stale ? (
      <Banner
        tone="warning"
        message="残高を写したあとに支出が変更されました。今の残高を写し直してください。"
      />
    ) : null}
    {props.cardsChanged ? (
      <Banner
        tone="warning"
        message="カードが追加・アーカイブされました。カードの欄を確かめてください。"
      />
    ) : null}

    <Card>
      <div className="flex flex-col gap-1">
        <h2 className="font-bold text-sm text-text">今の残高</h2>
        <p className="text-muted text-xs">
          銀行アプリなどに出ている残高を、そのまま写します。メンテナンス中などで少し前の残高でも構いません。使っていない場所は
          0 円のままで構いません。
        </p>
      </div>
      {PLACE_ORDER.map((place) => (
        <YenField
          key={place}
          label={PLACE_LABELS[place]}
          placeholder="0"
          value={props.places[place]}
          error={props.placeErrors[place] ?? null}
          disabled={props.busy}
          onChange={(text) => props.onPlaceChange(place, text)}
        />
      ))}
    </Card>

    <RecentChargesCard
      recentCharges={props.recentCharges}
      busy={props.busy}
      onChargeUnreflectedChange={props.onChargeUnreflectedChange}
    />

    <Card>
      <div className="flex flex-col gap-1">
        <h2 className="font-bold text-sm text-text">カードの未払い</h2>
        <p className="text-muted text-xs">
          上で写した残高からまだ引かれていない額を入れます。カード会社のアプリの「次回請求額」と「未確定の利用額」を、それぞれそのまま写します。足し算はアプリがします。
        </p>
        <p className="text-muted text-xs">
          引かれる前なのに「次回請求額」が翌月分に変わっていたら、今月分も足して入れます。
        </p>
      </div>
      {props.cards.length === 0 ? (
        <p className="text-muted text-sm">使っているカードはありません。</p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-3">
          {props.cards.map((card) => (
            <li
              key={card.cardId}
              className="min-w-0 rounded-control border border-border bg-surface-subtle p-3"
            >
              <fieldset className="flex min-w-0 flex-col gap-3">
                <legend className="mb-3 max-w-full break-words font-bold text-sm text-text">
                  {card.name}
                </legend>
                {card.savedTotal === null ? null : (
                  <p className="text-muted text-xs">
                    {`前に写した合計は ${formatYen(card.savedTotal)} です。変わっていなければ、2 つとも空欄のままで構いません。直すときは、2 つとも入れ直してください。`}
                  </p>
                )}
                <YenField
                  label="次回請求額"
                  {...(card.savedTotal === null ? { placeholder: "0" } : {})}
                  value={card.billedText}
                  error={card.billedError}
                  disabled={props.busy}
                  onChange={(text) => props.onCardChange(card.cardId, "billed", text)}
                />
                <YenField
                  label="未確定の利用額"
                  {...(card.savedTotal === null ? { placeholder: "0" } : {})}
                  value={card.pendingText}
                  error={card.pendingError}
                  disabled={props.busy}
                  onChange={(text) => props.onCardChange(card.cardId, "pending", text)}
                />
              </fieldset>
            </li>
          ))}
        </ul>
      )}
    </Card>
  </fieldset>
);
