// カテゴリ管理画面（/settings/categories）の表示部品（要件 §5.4、ui-design §5.2・§6.8）
import { formatYen } from "../format/yen";
import type { PaymentKindOption } from "./category-setup-view";
import { AccordionSection, ChipGroup, SwitchRow } from "./controls";
import { BottomSheet, ConfirmDialog } from "./dialog";
import { Badge, Banner, EmptyState, Toast } from "./feedback";
import { YenField } from "./fields";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "./icons";
import { Button, Card, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type CategoryRowView = {
  readonly key: string;
  readonly id: number | null;
  readonly name: string;
  readonly defaultPaymentKind: PaymentKindOption;
  readonly cycleLimit: number | null;
  readonly countsTowardDailyCap: boolean;
};

export type CategoryEditorView = {
  readonly mode: "add" | "edit";
  readonly name: string;
  readonly defaultPaymentKind: PaymentKindOption;
  readonly cycleLimitText: string;
  readonly countsTowardDailyCap: boolean;
  readonly nameError: string | null;
  readonly cycleLimitError: string | null;
};

type Props = {
  readonly externalLabel: string;
  readonly activeItems: readonly CategoryRowView[];
  readonly archivedItems: readonly CategoryRowView[];
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly savedNotice: string | null;
  readonly editor: CategoryEditorView | null;
  readonly discardConfirmOpen: boolean;
  readonly onRequestBack: () => void;
  readonly onReload: () => void;
  readonly onDismissSavedNotice: () => void;
  readonly onOpenAdd: () => void;
  readonly onOpenEdit: (key: string) => void;
  readonly onCloseEditor: () => void;
  readonly onChangeName: (name: string) => void;
  readonly onChangePaymentKind: (kind: PaymentKindOption) => void;
  readonly onChangeCycleLimitText: (text: string) => void;
  readonly onChangeCountsTowardDailyCap: (checked: boolean) => void;
  readonly onApplyEditor: () => void;
  readonly onMoveUp: (key: string) => void;
  readonly onMoveDown: (key: string) => void;
  readonly onArchive: (key: string) => void;
  readonly onRestore: (key: string) => void;
  readonly onSave: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onCancelDiscard: () => void;
};

export const CategorySettingsView = (props: Props) => {
  const paymentOptions: readonly { readonly value: PaymentKindOption; readonly label: string }[] = [
    { value: "debit", label: "デビット" },
    { value: "external", label: props.externalLabel },
  ];

  return (
    <>
      <FocusShell
        title="カテゴリ管理"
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

        {props.activeItems.length === 0 ? (
          <EmptyState
            title="使用中のカテゴリはありません"
            description="支出を記録するにはカテゴリが 1 つ以上必要です。下のボタンから追加してください。"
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
                      <Badge tone="neutral">
                        {item.defaultPaymentKind === "debit" ? "デビット" : props.externalLabel}
                      </Badge>
                      {item.countsTowardDailyCap ? (
                        <Badge tone="primary">1日キャップ対象</Badge>
                      ) : null}
                    </div>
                    <p className="break-words text-muted text-xs tabular-nums">
                      {item.cycleLimit !== null
                        ? `個別枠 ${formatYen(item.cycleLimit)}`
                        : "個別枠なし"}
                    </p>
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
              <span>カテゴリを追加</span>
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
                    <Badge tone="neutral">
                      {item.defaultPaymentKind === "debit" ? "デビット" : props.externalLabel}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted text-xs tabular-nums">
                      {item.cycleLimit !== null
                        ? `個別枠 ${formatYen(item.cycleLimit)}`
                        : "個別枠なし"}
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
        title={props.editor?.mode === "edit" ? "カテゴリを編集" : "カテゴリを追加"}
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
                placeholder="例：食費"
                maxLength={50}
                value={props.editor.name}
                error={props.editor.nameError}
                disabled={props.saving}
                onChange={props.onChangeName}
              />
              <ChipGroup
                legend="デフォルト支払方法"
                options={paymentOptions}
                value={props.editor.defaultPaymentKind}
                disabled={props.saving}
                onChange={props.onChangePaymentKind}
              />
              <YenField
                label="個別枠（任意）"
                placeholder="例：10,000"
                hint="空欄にすると「枠なし」になります。変更はホームに即時反映されます。"
                value={props.editor.cycleLimitText}
                error={props.editor.cycleLimitError}
                disabled={props.saving}
                onChange={props.onChangeCycleLimitText}
              />
              <SwitchRow
                label="1 日キャップの対象に含める"
                description="基本設定で 1 日上限を設定している場合、集計対象になります（即時反映）"
                checked={props.editor.countsTowardDailyCap}
                disabled={props.saving}
                onChange={props.onChangeCountsTowardDailyCap}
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
