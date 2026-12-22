// 定期支出マスタおよび初回定期支出案内の表示部品（要件 §5.4・§5.9、ui-design §5.2・§6.1・§6.8）
import { useId } from "react";
import { formatYen, parseYen } from "../format/yen";
import { AccordionSection, ChipGroup } from "./controls";
import { BottomSheet, ConfirmDialog } from "./dialog";
import { Badge, Banner, EmptyState, Toast } from "./feedback";
import { YenField } from "./fields";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "./icons";
import { Button, Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type CostGroupView = "living" | "subscription" | "debt_minimum" | "other";
export type RecurringCostKindView = "fixed" | "annual_reserve" | "variable" | "occasional";

export type RecurringCostRowView = {
  readonly key: string;
  readonly id: number | null;
  readonly name: string;
  readonly costGroup: CostGroupView;
  readonly chargeDay: number;
  readonly kind: RecurringCostKindView;
  readonly amount: number;
  readonly annualAmount: number;
  readonly renewalMonth: number;
  readonly installment: number | null;
  readonly referenceAmount: number | null;
};

export type RecurringCostEditorView = {
  readonly mode: "add" | "edit";
  readonly name: string;
  readonly costGroup: CostGroupView;
  readonly chargeDayText: string;
  readonly kind: RecurringCostKindView;
  readonly amountText: string;
  readonly annualAmountText: string;
  readonly renewalMonth: number;
  readonly referenceAmountText: string;
  readonly originalAnnualAmount: number | null;
  readonly originalInstallment: number | null;
  readonly nameError: string | null;
  readonly chargeDayError: string | null;
  readonly amountError: string | null;
  readonly annualAmountError: string | null;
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
  { value: "annual_reserve", label: "年払い積立" },
  { value: "variable", label: "毎月変動" },
  { value: "occasional", label: "不定期" },
];

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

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
      return "年払い積立";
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
      return `年額 ${formatYen(item.annualAmount)}（${item.renewalMonth}月更新）`;
    case "variable":
    case "occasional":
      return item.referenceAmount !== null ? `目安 ${formatYen(item.referenceAmount)}` : "目安なし";
  }
};

const chargeDaySummary = (item: RecurringCostRowView): string =>
  item.kind === "annual_reserve"
    ? `引き落とし日：${item.renewalMonth}月${item.chargeDay}日`
    : `引き落とし日：毎月 ${item.chargeDay}日`;

type Props = {
  readonly mode: "settings" | "onboarding";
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
  readonly onChangeAnnualAmountText: (text: string) => void;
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
const estimatedInstallmentNote = (annualAmount: number): string =>
  `月割り積立の目安：${formatYen(Math.ceil(annualAmount / 12))}（保存時に確定）`;

const annualEditorInstallmentNote = (editor: RecurringCostEditorView): string => {
  const parsed = parseYen(editor.annualAmountText);
  if (
    parsed.ok &&
    editor.originalAnnualAmount !== null &&
    parsed.value === editor.originalAnnualAmount &&
    editor.originalInstallment !== null
  ) {
    return `月割り積立額：${formatYen(editor.originalInstallment)}`;
  }
  if (parsed.ok && parsed.value > 0) {
    return estimatedInstallmentNote(parsed.value);
  }
  return "月割り積立額は保存時に自動計算されます";
};

export const RecurringCostEditorView = (props: Props) => {
  // 出力するのは保存済みの内容なので、未保存の変更があるあいだは出さない（同じ場所に「未保存」を出す）
  const canExport = props.activeItems.length > 0 || props.archivedItems.length > 0;
  const monthFieldId = useId();
  const isOnboarding = props.mode === "onboarding";
  const footer = isOnboarding ? (
    <StickyActionBar
      secondaryLabel="あとで登録する"
      onSecondary={props.onSkipOnboarding}
      secondaryDisabled={props.saving}
      primaryLabel={props.saving ? "登録しています…" : "登録して完了"}
      onPrimary={props.onSave}
      primaryDisabled={props.saving || (!props.dirty && props.activeItems.length === 0)}
    />
  ) : (
    <StickyActionBar
      primaryLabel={props.saving ? "保存しています…" : "保存する"}
      onPrimary={props.onSave}
      primaryDisabled={props.saving || !props.dirty}
    />
  );

  return (
    <>
      <FocusShell
        title={isOnboarding ? "初期定期支出の登録" : "定期支出マスタ"}
        {...(isOnboarding ? {} : { backLabel: "設定", onBack: props.onRequestBack })}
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
              → 定期支出マスタ」でいつでも追加・編集できます。
            </Note>
          </Card>
        ) : null}

        {props.activeItems.length === 0 ? (
          <EmptyState
            title="使用中の定期支出はありません"
            description="家賃・光熱費・サブスク・最低返済などがある場合は下のボタンから追加できます。"
          />
        ) : (
          <ul className="flex min-w-0 flex-col gap-3">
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
                          : estimatedInstallmentNote(item.annualAmount)}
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

        <div className="flex">
          <Button variant="secondary" disabled={props.saving} onClick={props.onOpenAdd}>
            <span className="inline-flex items-center justify-center gap-1.5">
              <PlusIcon size="sm" />
              <span>定期支出を追加</span>
            </span>
          </Button>
        </div>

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
                    label="年額"
                    placeholder="例：12,000"
                    value={props.editor.annualAmountText}
                    error={props.editor.annualAmountError}
                    disabled={props.saving}
                    onChange={props.onChangeAnnualAmountText}
                  />
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <label htmlFor={monthFieldId} className="font-medium text-sm text-text">
                      更新月
                    </label>
                    <select
                      id={monthFieldId}
                      value={props.editor.renewalMonth}
                      disabled={props.saving}
                      onChange={(event) => props.onChangeRenewalMonth(Number(event.target.value))}
                      className="min-h-11 w-full min-w-0 rounded-control border border-border-strong bg-surface px-3 py-2 text-base text-text disabled:bg-surface-subtle disabled:opacity-50"
                    >
                      {MONTHS.map((month) => (
                        <option key={month} value={month}>
                          {`${month}月`}
                        </option>
                      ))}
                    </select>
                    {props.editor.renewalMonthError === null ? null : (
                      <span role="alert" className="text-danger text-xs">
                        {props.editor.renewalMonthError}
                      </span>
                    )}
                  </div>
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
