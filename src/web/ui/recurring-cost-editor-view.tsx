// 定期支出マスタおよび初回定期支出案内の表示部品（要件 §5.4・§5.9、ui-design §5.2・§6.1・§6.8）
import { formatFullDate, parseIntervalMonths } from "../format/date";
import { formatYen, parseYen } from "../format/yen";
import { AccordionSection, ChipGroup } from "./controls";
import { BottomSheet, ConfirmDialog } from "./dialog";
import { Badge, Banner, EmptyState, Toast } from "./feedback";
import { YenField } from "./fields";
import { ArrowDownIcon, ArrowUpIcon } from "./icons";
import { Button, Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";
import { useRevealAddedRow } from "./use-reveal-added-row";

export type CostGroupView = "living" | "subscription" | "debt_minimum" | "other";
export type RecurringCostKindView = "fixed" | "annual_reserve" | "variable" | "occasional";
export type IntervalPresetView = 2 | 3 | 4 | 6 | 12 | 24 | "custom";

export type RecurringCostRowView = {
  readonly key: string;
  readonly id: number | null;
  readonly name: string;
  readonly costGroup: CostGroupView;
  readonly chargeDay: number;
  readonly kind: RecurringCostKindView;
  readonly amount: number;
  readonly chargeAmount: number;
  readonly intervalMonths: number;
  readonly renewalYear: number;
  readonly renewalMonth: number;
  readonly installment: number | null;
  readonly nextChargeDate: string | null;
  readonly referenceAmount: number | null;
};

export type RecurringCostEditorView = {
  readonly mode: "add" | "edit";
  readonly name: string;
  readonly costGroup: CostGroupView;
  readonly chargeDayText: string;
  readonly kind: RecurringCostKindView;
  readonly amountText: string;
  readonly chargeAmountText: string;
  readonly intervalPreset: IntervalPresetView;
  readonly customIntervalText: string;
  readonly renewalYear: number;
  readonly renewalMonth: number;
  readonly referenceAmountText: string;
  readonly originalChargeAmount: number | null;
  readonly originalIntervalMonths: number | null;
  readonly originalInstallment: number | null;
  readonly nameError: string | null;
  readonly chargeDayError: string | null;
  readonly amountError: string | null;
  readonly chargeAmountError: string | null;
  readonly intervalMonthsError: string | null;
  readonly renewalYearError: string | null;
  readonly renewalMonthError: string | null;
  readonly referenceAmountError: string | null;
};

const COST_GROUP_OPTIONS: readonly { readonly value: CostGroupView; readonly label: string }[] = [
  { value: "living", label: "生活費" },
  { value: "subscription", label: "サブスク" },
  { value: "debt_minimum", label: "最低返済" },
  { value: "other", label: "その他" },
];

const KIND_OPTIONS: readonly { readonly value: RecurringCostKindView; readonly label: string }[] = [
  { value: "fixed", label: "毎月定額" },
  { value: "annual_reserve", label: "まとめ払い積立" },
  { value: "variable", label: "毎月変動" },
  { value: "occasional", label: "不定期" },
];

const INTERVAL_PRESET_OPTIONS: readonly {
  readonly value: IntervalPresetView;
  readonly label: string;
}[] = [
  { value: 2, label: "2か月ごと" },
  { value: 3, label: "3か月ごと" },
  { value: 4, label: "4か月ごと" },
  { value: 6, label: "6か月ごと" },
  { value: 12, label: "12か月ごと（年払い）" },
  { value: 24, label: "24か月ごと" },
  { value: "custom", label: "そのほか" },
];

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const yearOptions = (todayYear: number, selectedYear: number): readonly number[] => {
  const start = Math.max(1900, todayYear - 1);
  const end = Math.min(9999, todayYear + 5);
  const range = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  return [...new Set([...range, selectedYear])].toSorted((a, b) => a - b);
};

const costGroupLabel = (group: CostGroupView): string => {
  switch (group) {
    case "living":
      return "生活費";
    case "subscription":
      return "サブスク";
    case "debt_minimum":
      return "最低返済";
    case "other":
      return "その他";
  }
};

const kindLabel = (kind: RecurringCostKindView): string => {
  switch (kind) {
    case "fixed":
      return "毎月定額";
    case "annual_reserve":
      return "まとめ払い積立";
    case "variable":
      return "毎月変動";
    case "occasional":
      return "不定期";
  }
};

const itemAmountSummary = (item: RecurringCostRowView): string => {
  switch (item.kind) {
    case "fixed":
      return `毎月 ${formatYen(item.amount)}`;
    case "annual_reserve":
      return item.intervalMonths === 12
        ? `年額 ${formatYen(item.chargeAmount)}`
        : `${item.intervalMonths}か月ごと ${formatYen(item.chargeAmount)}`;
    case "variable":
    case "occasional":
      return item.referenceAmount !== null ? `目安 ${formatYen(item.referenceAmount)}` : "目安なし";
  }
};

const chargeDaySummary = (item: RecurringCostRowView): string => {
  if (item.kind !== "annual_reserve") {
    return `引き落とし日：毎月 ${item.chargeDay}日`;
  }
  return item.nextChargeDate !== null
    ? `次の引き落とし日：${formatFullDate(item.nextChargeDate)}`
    : `引き落とし日：${item.renewalYear}年${item.renewalMonth}月${item.chargeDay}日（保存時に確定）`;
};

type Props = {
  readonly mode: "settings" | "onboarding";
  readonly todayYear: number;
  readonly activeItems: readonly RecurringCostRowView[];
  readonly archivedItems: readonly RecurringCostRowView[];
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly savedNotice: string | null;
  readonly editor: RecurringCostEditorView | null;
  readonly discardConfirmOpen: boolean;
  readonly onRequestBack: () => void;
  readonly onOpenExport: () => void;
  readonly onSkipOnboarding: () => void;
  readonly onReload: () => void;
  readonly onDismissSavedNotice: () => void;
  readonly onOpenAdd: () => void;
  readonly onOpenEdit: (key: string) => void;
  readonly onCloseEditor: () => void;
  readonly onChangeName: (name: string) => void;
  readonly onChangeCostGroup: (group: CostGroupView) => void;
  readonly onChangeChargeDayText: (text: string) => void;
  readonly onChangeKind: (kind: RecurringCostKindView) => void;
  readonly onChangeAmountText: (text: string) => void;
  readonly onChangeChargeAmountText: (text: string) => void;
  readonly onChangeIntervalPreset: (preset: IntervalPresetView) => void;
  readonly onChangeCustomIntervalText: (text: string) => void;
  readonly onChangeRenewalYear: (year: number) => void;
  readonly onChangeRenewalMonth: (month: number) => void;
  readonly onChangeReferenceAmountText: (text: string) => void;
  readonly onApplyEditor: () => void;
  readonly onMoveUp: (key: string) => void;
  readonly onMoveDown: (key: string) => void;
  readonly onArchive: (key: string) => void;
  readonly onRestore: (key: string) => void;
  readonly onSave: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onCancelDiscard: () => void;
};

// 保存前の目安表示に限る（ui-design §7.2）。確定値は保存後のサーバー応答 installment を正とする。
const estimatedInstallmentNote = (chargeAmount: number, intervalMonths: number): string =>
  `月割り積立の目安：${formatYen(Math.ceil(chargeAmount / intervalMonths))}（保存時に確定）`;

const editorIntervalMonths = (editor: RecurringCostEditorView): number | null =>
  editor.intervalPreset === "custom"
    ? parseIntervalMonths(editor.customIntervalText)
    : editor.intervalPreset;

const annualEditorInstallmentNote = (editor: RecurringCostEditorView): string => {
  const parsedAmount = parseYen(editor.chargeAmountText);
  const interval = editorIntervalMonths(editor);
  if (
    parsedAmount.ok &&
    interval !== null &&
    editor.originalChargeAmount !== null &&
    editor.originalIntervalMonths !== null &&
    parsedAmount.value === editor.originalChargeAmount &&
    interval === editor.originalIntervalMonths &&
    editor.originalInstallment !== null
  ) {
    return `月割り積立額：${formatYen(editor.originalInstallment)}`;
  }
  if (parsedAmount.ok && parsedAmount.value > 0 && interval !== null) {
    return estimatedInstallmentNote(parsedAmount.value, interval);
  }
  return "月割り積立額は保存時に自動計算されます";
};

export const RecurringCostEditorView = (props: Props) => {
  // 出力するのは使用中の、保存済みの内容なので、未保存の変更があるあいだは出さない（同じ場所に「未保存」を出す）
  const canExport = props.activeItems.length > 0;
  const isOnboarding = props.mode === "onboarding";
  const listRef = useRevealAddedRow(props.activeItems.length, props.editor?.mode === "add");
  const addAction = {
    label: "定期支出を追加",
    onClick: props.onOpenAdd,
    disabled: props.saving,
  };
  const footer = isOnboarding ? (
    <StickyActionBar
      addAction={addAction}
      secondaryLabel="あとで登録する"
      onSecondary={props.onSkipOnboarding}
      secondaryDisabled={props.saving}
      primaryLabel={props.saving ? "登録しています…" : "登録して完了"}
      onPrimary={props.onSave}
      primaryDisabled={props.saving || (!props.dirty && props.activeItems.length === 0)}
    />
  ) : (
    <StickyActionBar
      addAction={addAction}
      primaryLabel={props.saving ? "保存しています…" : "保存する"}
      onPrimary={props.onSave}
      primaryDisabled={props.saving || !props.dirty}
    />
  );

  return (
    <>
      <FocusShell
        title={isOnboarding ? "初期定期支出の登録" : "定期支出マスタ"}
        {...(isOnboarding ? {} : { backLabel: "計画", onBack: props.onRequestBack })}
        topTrailing={
          isOnboarding ? (
            <Badge tone="neutral">導入 3 / 3</Badge>
          ) : props.dirty ? (
            <Badge tone="warning">未保存</Badge>
          ) : canExport ? (
            <Button variant="secondary" onClick={props.onOpenExport}>
              出力
            </Button>
          ) : undefined
        }
        footer={footer}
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

        {isOnboarding ? (
          <Card variant="subtle">
            <h2 className="break-words font-bold text-base text-text">
              毎月の決まった支払いを登録できます
            </h2>
            <Note>
              家賃・光熱費・サブスク・借り入れや奨学金の最低返済額など、毎月の決まった支払い（口座引き落とし・カード払い）を登録します。スキップしてあとから「設定
              → 1か月の計画」の定期支出からいつでも追加・編集できます。
            </Note>
          </Card>
        ) : null}

        {props.activeItems.length === 0 ? (
          <EmptyState
            title="使用中の定期支出はありません"
            description="家賃・光熱費・サブスク・最低返済などがある場合は下のボタンから追加できます。"
          />
        ) : (
          <ul ref={listRef} className="flex min-w-0 flex-col gap-3">
            {props.activeItems.map((item, index) => (
              <li key={item.key}>
                <Card>
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="min-w-0 break-words font-bold text-base text-text">
                        {item.name}
                      </span>
                      <Badge tone="neutral">{costGroupLabel(item.costGroup)}</Badge>
                      <Badge tone="primary">{kindLabel(item.kind)}</Badge>
                    </div>
                    <p className="break-words text-sm text-text tabular-nums">
                      {itemAmountSummary(item)}
                    </p>
                    <p className="break-words text-muted text-xs tabular-nums">
                      {chargeDaySummary(item)}
                    </p>
                    {item.kind === "annual_reserve" ? (
                      <p className="break-words text-muted text-xs tabular-nums">
                        {item.installment !== null
                          ? `月割り積立 ${formatYen(item.installment)}`
                          : estimatedInstallmentNote(item.chargeAmount, item.intervalMonths)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
                    <button
                      type="button"
                      aria-label={`${item.name}を上に移動`}
                      disabled={props.saving || index === 0}
                      onClick={() => props.onMoveUp(item.key)}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border border-border-strong bg-surface text-text disabled:opacity-50"
                    >
                      <ArrowUpIcon size="sm" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${item.name}を下に移動`}
                      disabled={props.saving || index === props.activeItems.length - 1}
                      onClick={() => props.onMoveDown(item.key)}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border border-border-strong bg-surface text-text disabled:opacity-50"
                    >
                      <ArrowDownIcon size="sm" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${item.name}を編集`}
                      disabled={props.saving}
                      onClick={() => props.onOpenEdit(item.key)}
                      className="min-h-11 flex-1 whitespace-nowrap rounded-control border border-border-strong bg-surface px-3 py-2 font-medium text-sm text-text disabled:opacity-50"
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      aria-label={
                        item.id === null ? `${item.name}を削除` : `${item.name}をアーカイブ`
                      }
                      disabled={props.saving}
                      onClick={() => props.onArchive(item.key)}
                      className="min-h-11 whitespace-nowrap rounded-control border border-border-strong bg-surface px-3 py-2 font-medium text-danger text-sm disabled:opacity-50"
                    >
                      {item.id === null ? "削除" : "アーカイブ"}
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}

        {props.archivedItems.length > 0 ? (
          <AccordionSection
            title="アーカイブ済み"
            summary={`${props.archivedItems.length} 件`}
            defaultOpen={false}
          >
            <ul className="flex min-w-0 flex-col gap-2">
              {props.archivedItems.map((item) => (
                <li
                  key={item.key}
                  className="flex min-w-0 flex-col gap-2 rounded-control border border-border bg-surface p-3"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 break-words font-medium text-sm text-text">
                      {item.name}
                    </span>
                    <Badge tone="neutral">{costGroupLabel(item.costGroup)}</Badge>
                    <Badge tone="neutral">{kindLabel(item.kind)}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted text-xs tabular-nums">
                      {`${itemAmountSummary(item)} ・ ${chargeDaySummary(item)}`}
                    </span>
                    <button
                      type="button"
                      aria-label={`${item.name}を復元`}
                      disabled={props.saving}
                      onClick={() => props.onRestore(item.key)}
                      className="min-h-11 shrink-0 rounded-control border border-border-strong bg-surface px-3 py-2 font-medium text-primary text-xs disabled:opacity-50"
                    >
                      復元
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </AccordionSection>
        ) : null}
      </FocusShell>

      <Toast message={props.savedNotice} onDismiss={props.onDismissSavedNotice} />

      <BottomSheet
        open={props.editor !== null}
        title={props.editor?.mode === "edit" ? "定期支出を編集" : "定期支出を追加"}
        onClose={props.onCloseEditor}
        dismissible={!props.saving}
      >
        {props.editor === null ? null : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              props.onApplyEditor();
            }}
          >
            <fieldset disabled={props.saving} className="flex min-w-0 flex-col gap-4">
              <TextField
                label="項目名"
                placeholder="例：家賃"
                maxLength={50}
                value={props.editor.name}
                error={props.editor.nameError}
                disabled={props.saving}
                onChange={props.onChangeName}
              />
              <ChipGroup
                legend="区分"
                options={COST_GROUP_OPTIONS}
                value={props.editor.costGroup}
                disabled={props.saving}
                onChange={props.onChangeCostGroup}
              />
              <ChipGroup
                legend="発生パターン"
                options={KIND_OPTIONS}
                value={props.editor.kind}
                disabled={props.saving}
                onChange={props.onChangeKind}
              />

              {props.editor.kind === "fixed" ? (
                <YenField
                  label="毎月の金額"
                  placeholder="例：80,000"
                  value={props.editor.amountText}
                  error={props.editor.amountError}
                  disabled={props.saving}
                  onChange={props.onChangeAmountText}
                />
              ) : null}

              {props.editor.kind === "annual_reserve" ? (
                <>
                  <YenField
                    label="1回の額"
                    placeholder="例：12,000"
                    value={props.editor.chargeAmountText}
                    error={props.editor.chargeAmountError}
                    disabled={props.saving}
                    onChange={props.onChangeChargeAmountText}
                  />
                  <ChipGroup
                    legend="間隔"
                    options={INTERVAL_PRESET_OPTIONS}
                    value={props.editor.intervalPreset}
                    disabled={props.saving}
                    onChange={props.onChangeIntervalPreset}
                  />
                  {props.editor.intervalPreset === "custom" ? (
                    <TextField
                      label="間隔（か月）"
                      placeholder="例：5"
                      inputMode="numeric"
                      suffix="か月ごと"
                      hint="2〜60 の整数で入れてください"
                      value={props.editor.customIntervalText}
                      error={props.editor.intervalMonthsError}
                      disabled={props.saving}
                      onChange={props.onChangeCustomIntervalText}
                    />
                  ) : null}
                  <fieldset className="flex min-w-0 flex-col gap-1.5">
                    <legend className="font-medium text-sm text-text">次の引き落とし月</legend>
                    <div className="flex min-w-0 gap-2">
                      <select
                        aria-label="次の引き落とし年"
                        value={props.editor.renewalYear}
                        disabled={props.saving}
                        onChange={(event) => props.onChangeRenewalYear(Number(event.target.value))}
                        className="min-h-11 min-w-0 flex-1 rounded-control border border-border-strong bg-surface px-3 py-2 text-base text-text disabled:bg-surface-subtle disabled:opacity-50"
                      >
                        {yearOptions(props.todayYear, props.editor.renewalYear).map((year) => (
                          <option key={year} value={year}>
                            {`${year}年`}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="次の引き落とし月"
                        value={props.editor.renewalMonth}
                        disabled={props.saving}
                        onChange={(event) => props.onChangeRenewalMonth(Number(event.target.value))}
                        className="min-h-11 min-w-0 flex-1 rounded-control border border-border-strong bg-surface px-3 py-2 text-base text-text disabled:bg-surface-subtle disabled:opacity-50"
                      >
                        {MONTHS.map((month) => (
                          <option key={month} value={month}>
                            {`${month}月`}
                          </option>
                        ))}
                      </select>
                    </div>
                    {props.editor.renewalYearError === null ? null : (
                      <span role="alert" className="text-danger text-xs">
                        {props.editor.renewalYearError}
                      </span>
                    )}
                    {props.editor.renewalMonthError === null ? null : (
                      <span role="alert" className="text-danger text-xs">
                        {props.editor.renewalMonthError}
                      </span>
                    )}
                  </fieldset>
                  <Note>{annualEditorInstallmentNote(props.editor)}</Note>
                </>
              ) : null}

              {props.editor.kind === "variable" || props.editor.kind === "occasional" ? (
                <YenField
                  label="目安額（任意）"
                  placeholder="例：8,000"
                  hint="空欄のままにすると「目安なし」になります"
                  value={props.editor.referenceAmountText}
                  error={props.editor.referenceAmountError}
                  disabled={props.saving}
                  onChange={props.onChangeReferenceAmountText}
                />
              ) : null}

              <TextField
                label="引き落とし日"
                placeholder="例：27"
                inputMode="numeric"
                suffix="日"
                hint="1〜31 日。カード払いなら、カードで決済される日を入れてください（その月にない日は月末日扱い）。"
                value={props.editor.chargeDayText}
                error={props.editor.chargeDayError}
                disabled={props.saving}
                onChange={props.onChangeChargeDayText}
              />

              <div className="flex gap-2">
                <Button variant="secondary" onClick={props.onCloseEditor} disabled={props.saving}>
                  キャンセル
                </Button>
                <Button type="submit" disabled={props.saving}>
                  {props.editor.mode === "edit" ? "変更を反映" : "追加する"}
                </Button>
              </div>
            </fieldset>
          </form>
        )}
      </BottomSheet>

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
