// 予算の枠画面（/settings/budget-boxes）の表示部品（要件 §5.4、ui-design §5.2・§6.8）
import { ConfirmDialog } from "./dialog";
import { Badge, Banner, EmptyState, Toast } from "./feedback";
import { YenField } from "./fields";
import { Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type BudgetBoxKindView = "weekday" | "period";

export type BudgetBoxFormItemView = {
  readonly id: number;
  readonly kind: BudgetBoxKindView;
  readonly originalName: string;
  readonly name: string;
  readonly amountText: string;
  readonly nameError: string | null;
  readonly amountError: string | null;
};

type Props = {
  readonly items: readonly BudgetBoxFormItemView[];
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly savedNotice: string | null;
  readonly discardConfirmOpen: boolean;
  readonly onRequestBack: () => void;
  readonly onReload: () => void;
  readonly onDismissSavedNotice: () => void;
  readonly onChangeName: (id: number, name: string) => void;
  readonly onChangeAmountText: (id: number, amountText: string) => void;
  readonly onSave: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onCancelDiscard: () => void;
};

const kindLabel = (kind: BudgetBoxKindView): string => {
  switch (kind) {
    case "weekday":
      return "平日型";
    case "period":
      return "期間型";
  }
};

const kindDescription = (kind: BudgetBoxKindView): string => {
  switch (kind) {
    case "weekday":
      return "平日（土日祝を除く）ごとの目安を管理する枠です（種類は変更できません）。";
    case "period":
      return "サイクル全体の予算を週ごとに分けて管理する枠です（種類は変更できません）。";
  }
};

const amountLabel = (kind: BudgetBoxKindView): string => {
  switch (kind) {
    case "weekday":
      return "1 日の目安額";
    case "period":
      return "1 サイクルあたりの額";
  }
};

export const BudgetBoxesView = (props: Props) => (
  <>
    <FocusShell
      title="予算の枠"
      backLabel="設定"
      onBack={props.onRequestBack}
      topTrailing={props.dirty ? <Badge tone="warning">未保存</Badge> : undefined}
      footer={
        <StickyActionBar
          primaryLabel={props.saving ? "保存しています…" : "保存する"}
          onPrimary={props.onSave}
          primaryDisabled={props.saving || !props.dirty || props.items.length === 0}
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

      <Card variant="subtle">
        <Note>
          額の変更は、次回の精算から適用されます（進行中サイクルの枠は変わりません）。名前の変更はホームに即時反映されます。枠の追加・削除や種類の変更はできません。
        </Note>
      </Card>

      {props.items.length === 0 ? (
        <EmptyState title="予算の枠がありません" />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            props.onSave();
          }}
        >
          <fieldset disabled={props.saving} className="flex min-w-0 flex-col gap-4">
            {props.items.map((item) => (
              <Card key={item.id}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2 className="min-w-0 break-words font-bold text-base text-text">
                    {item.originalName}
                  </h2>
                  <Badge tone="neutral">{kindLabel(item.kind)}</Badge>
                </div>
                <Note>{kindDescription(item.kind)}</Note>
                <TextField
                  label="枠の名前"
                  placeholder={item.kind === "weekday" ? "例：昼ごはん" : "例：それ以外"}
                  maxLength={50}
                  value={item.name}
                  error={item.nameError}
                  disabled={props.saving}
                  onChange={(value) => props.onChangeName(item.id, value)}
                />
                <YenField
                  label={amountLabel(item.kind)}
                  placeholder={item.kind === "weekday" ? "例：600" : "例：38,000"}
                  hint="0 円以上 1 億円以下の整数。額の変更は次回の精算から適用されます。"
                  value={item.amountText}
                  error={item.amountError}
                  disabled={props.saving}
                  onChange={(value) => props.onChangeAmountText(item.id, value)}
                />
              </Card>
            ))}
          </fieldset>
        </form>
      )}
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
