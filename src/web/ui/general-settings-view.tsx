// 基本設定・配分ルール画面（/settings/general）の表示部品（要件 §5.4、ui-design §5.2・§6.8）
import { useId } from "react";
import { ChipGroup } from "./controls";
import { ConfirmDialog } from "./dialog";
import { Badge, Banner, Toast } from "./feedback";
import { PercentField, YenField } from "./fields";
import { Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type SweepRuleKindView = "savings_only" | "fixed" | "ratio";

const SWEEP_RULE_OPTIONS: readonly { readonly value: SweepRuleKindView; readonly label: string }[] =
  [
    { value: "savings_only", label: "全額貯金" },
    { value: "fixed", label: "固定額＋貯金" },
    { value: "ratio", label: "比率（%）＋貯金" },
  ];

type Props = {
  readonly activeCategories: readonly { readonly id: number; readonly name: string }[];
  readonly paydayText: string;
  readonly reminderOffsetDaysText: string;
  readonly defaultSalaryText: string;
  readonly variableBudgetText: string;
  readonly dailyCapAmountText: string;
  readonly externalPaymentLabel: string;
  readonly shortcutDefaultCategoryId: number | null;
  readonly sweepRuleKind: SweepRuleKindView;
  readonly sweepLabel: string;
  readonly sweepFixedAmountText: string;
  readonly sweepRatioText: string;
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly savedNotice: string | null;
  readonly discardConfirmOpen: boolean;
  readonly paydayError: string | null;
  readonly reminderOffsetDaysError: string | null;
  readonly defaultSalaryError: string | null;
  readonly variableBudgetError: string | null;
  readonly dailyCapAmountError: string | null;
  readonly externalPaymentLabelError: string | null;
  readonly sweepLabelError: string | null;
  readonly sweepFixedAmountError: string | null;
  readonly sweepRatioError: string | null;
  readonly onRequestBack: () => void;
  readonly onReload: () => void;
  readonly onDismissSavedNotice: () => void;
  readonly onChangePayday: (value: string) => void;
  readonly onChangeOffsetDays: (value: string) => void;
  readonly onChangeDefaultSalary: (value: string) => void;
  readonly onChangeVariableBudget: (value: string) => void;
  readonly onChangeDailyCapAmount: (value: string) => void;
  readonly onChangeExternalPaymentLabel: (value: string) => void;
  readonly onChangeShortcutDefaultCategoryId: (id: number | null) => void;
  readonly onChangeSweepRuleKind: (kind: SweepRuleKindView) => void;
  readonly onChangeSweepLabel: (value: string) => void;
  readonly onChangeSweepFixedAmount: (value: string) => void;
  readonly onChangeSweepRatio: (value: string) => void;
  readonly onSave: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onCancelDiscard: () => void;
};

export const GeneralSettingsView = (props: Props) => {
  const shortcutSelectId = useId();
  const shortcutHintId = useId();

  return (
    <>
      <FocusShell
        title="基本設定・配分ルール"
        backLabel="設定"
        onBack={props.onRequestBack}
        topTrailing={props.dirty ? <Badge tone="warning">未保存</Badge> : undefined}
        footer={
          <StickyActionBar
            primaryLabel={props.saving ? "保存しています…" : "保存する"}
            onPrimary={props.onSave}
            primaryDisabled={props.saving || !props.dirty}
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
              <h2 className="font-bold text-base text-text">給料日・精算サイクル</h2>
              <TextField
                label="給料日"
                placeholder="例：25"
                inputMode="numeric"
                suffix="日"
                hint="1〜31 日。その月にない日（31 日など）は月末日として扱います。"
                value={props.paydayText}
                error={props.paydayError}
                disabled={props.saving}
                onChange={props.onChangePayday}
              />
              <TextField
                label="精算目安オフセット"
                placeholder="例：3"
                inputMode="numeric"
                suffix="日後"
                hint="給料日から何日後を精算の目安日にするか（0〜27 日）。"
                value={props.reminderOffsetDaysText}
                error={props.reminderOffsetDaysError}
                disabled={props.saving}
                onChange={props.onChangeOffsetDays}
              />
              <YenField
                label="給料の手取り目安"
                placeholder="例：250,000"
                hint="毎月の精算 Step 1 の初期値になります。"
                value={props.defaultSalaryText}
                error={props.defaultSalaryError}
                disabled={props.saving}
                onChange={props.onChangeDefaultSalary}
              />
            </Card>

            <Card>
              <h2 className="font-bold text-base text-text">変動費・ペース</h2>
              <YenField
                label="変動費の月枠"
                placeholder="例：50,000"
                hint="※変更は次回の精算から適用されます（進行中サイクルの枠は変わりません）。"
                value={props.variableBudgetText}
                error={props.variableBudgetError}
                disabled={props.saving}
                onChange={props.onChangeVariableBudget}
              />
              <YenField
                label="1 日キャップ上限額（任意）"
                placeholder="例：1,000"
                hint="空欄にすると 1 日キャップを無効にします。※変更はホームに即時反映されます。"
                value={props.dailyCapAmountText}
                error={props.dailyCapAmountError}
                disabled={props.saving}
                onChange={props.onChangeDailyCapAmount}
              />
            </Card>

            <Card>
              <h2 className="font-bold text-base text-text">外部払い・ショートカット</h2>
              <TextField
                label="外部払いの表示名"
                placeholder="例：Suica"
                maxLength={50}
                value={props.externalPaymentLabel}
                error={props.externalPaymentLabelError}
                disabled={props.saving}
                onChange={props.onChangeExternalPaymentLabel}
              />
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={shortcutSelectId} className="font-medium text-sm text-text">
                  ショートカット既定カテゴリ
                </label>
                <select
                  id={shortcutSelectId}
                  aria-describedby={shortcutHintId}
                  value={
                    props.shortcutDefaultCategoryId === null
                      ? ""
                      : String(props.shortcutDefaultCategoryId)
                  }
                  disabled={props.saving}
                  onChange={(event) =>
                    props.onChangeShortcutDefaultCategoryId(
                      event.target.value === "" ? null : Number(event.target.value),
                    )
                  }
                  className="min-h-11 w-full min-w-0 rounded-control border border-border-strong bg-surface px-3 py-2 text-base text-text disabled:bg-surface-subtle disabled:opacity-50"
                >
                  <option value="">設定しない</option>
                  {props.activeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <span id={shortcutHintId} className="text-muted text-xs">
                  iPhone
                  ショートカットでカテゴリを省略したときに使われます（アーカイブ済みカテゴリは選択できません）。
                </span>
              </div>
            </Card>

            <Card>
              <h2 className="font-bold text-base text-text">総スイープ額の配分ルール</h2>
              <ChipGroup
                legend="配分方法"
                options={SWEEP_RULE_OPTIONS}
                value={props.sweepRuleKind}
                disabled={props.saving}
                onChange={props.onChangeSweepRuleKind}
              />
              {props.sweepRuleKind === "savings_only" ? (
                <Note>総スイープ額の全額を貯金口座へ振り替えます。</Note>
              ) : null}
              {props.sweepRuleKind === "fixed" ? (
                <>
                  <TextField
                    label="追加返済先の名称"
                    placeholder="例：奨学金"
                    maxLength={50}
                    value={props.sweepLabel}
                    error={props.sweepLabelError}
                    disabled={props.saving}
                    onChange={props.onChangeSweepLabel}
                  />
                  <YenField
                    label="追加返済の固定額"
                    placeholder="例：20,000"
                    hint="1 円以上 1 億円以下の整数で入力してください。残りは貯金口座へ振り替えます。"
                    value={props.sweepFixedAmountText}
                    error={props.sweepFixedAmountError}
                    disabled={props.saving}
                    onChange={props.onChangeSweepFixedAmount}
                  />
                </>
              ) : null}
              {props.sweepRuleKind === "ratio" ? (
                <>
                  <TextField
                    label="追加返済先の名称"
                    placeholder="例：借入返済"
                    maxLength={50}
                    value={props.sweepLabel}
                    error={props.sweepLabelError}
                    disabled={props.saving}
                    onChange={props.onChangeSweepLabel}
                  />
                  <PercentField
                    label="追加返済の比率"
                    placeholder="例：30"
                    hint="0〜100%（小数第 2 位まで）。残りは貯金口座へ振り替えます。"
                    value={props.sweepRatioText}
                    error={props.sweepRatioError}
                    disabled={props.saving}
                    onChange={props.onChangeSweepRatio}
                  />
                </>
              ) : null}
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
