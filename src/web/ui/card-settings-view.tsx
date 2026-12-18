// カード管理画面（/settings/cards）の表示部品（要件 §5.4、ui-design §5.2・§6.8）
import { AccordionSection } from "./controls";
import { BottomSheet, ConfirmDialog } from "./dialog";
import { Badge, Banner, EmptyState, Toast } from "./feedback";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "./icons";
import { Button, Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type CardRowView = {
  readonly key: string;
  readonly id: number | null;
  readonly name: string;
};

export type CardEditorView = {
  readonly mode: "add" | "edit";
  readonly name: string;
  readonly nameError: string | null;
};

type Props = {
  readonly activeItems: readonly CardRowView[];
  readonly archivedItems: readonly CardRowView[];
  readonly activeLimit: number;
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly savedNotice: string | null;
  readonly editor: CardEditorView | null;
  readonly discardConfirmOpen: boolean;
  readonly onRequestBack: () => void;
  readonly onReload: () => void;
  readonly onDismissSavedNotice: () => void;
  readonly onOpenAdd: () => void;
  readonly onOpenEdit: (key: string) => void;
  readonly onCloseEditor: () => void;
  readonly onChangeName: (name: string) => void;
  readonly onApplyEditor: () => void;
  readonly onMoveUp: (key: string) => void;
  readonly onMoveDown: (key: string) => void;
  readonly onArchive: (key: string) => void;
  readonly onRestore: (key: string) => void;
  readonly onSave: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onCancelDiscard: () => void;
};

export const CardSettingsView = (props: Props) => {
  const limitReached = props.activeItems.length >= props.activeLimit;

  return (
    <>
      <FocusShell
        title="カード"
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

        <Card variant="subtle">
          <Note>
            {`並び順は精算の Step 3 で未払い合計を入力する欄の順になります。使用中のカードは最大 ${props.activeLimit} 枚まで登録できます。`}
          </Note>
        </Card>

        {props.activeItems.length === 0 ? (
          <EmptyState
            title="使用中のカードはありません"
            description="クレジットカードを使っている場合は、下のボタンから追加できます。"
          />
        ) : (
          <ul className="flex min-w-0 flex-col gap-3">
            {props.activeItems.map((item, index) => (
              <li key={item.key}>
                <Card>
                  <span className="min-w-0 break-words font-bold text-base text-text">
                    {item.name}
                  </span>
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

        <div className="flex flex-col gap-2">
          <Button
            variant="secondary"
            disabled={props.saving || limitReached}
            onClick={props.onOpenAdd}
          >
            <span className="inline-flex items-center justify-center gap-1.5">
              <PlusIcon size="sm" />
              <span>カードを追加</span>
            </span>
          </Button>
          {limitReached ? (
            <Note>
              {`使用中のカードが上限（${props.activeLimit} 枚）に達しているため追加できません。新しく追加するには、使わなくなったカードをアーカイブしてください。`}
            </Note>
          ) : null}
        </div>

        {props.archivedItems.length > 0 ? (
          <AccordionSection
            title="アーカイブ済み"
            summary={`${props.archivedItems.length} 枚`}
            defaultOpen={false}
          >
            {limitReached ? (
              <Note>
                {`使用中のカードが上限（${props.activeLimit} 枚）に達しているため復元できません。`}
              </Note>
            ) : null}
            <ul className="flex min-w-0 flex-col gap-2">
              {props.archivedItems.map((item) => (
                <li
                  key={item.key}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-control border border-border bg-surface p-3"
                >
                  <span className="min-w-0 flex-1 break-words font-medium text-sm text-text">
                    {item.name}
                  </span>
                  <button
                    type="button"
                    aria-label={`${item.name}を復元`}
                    disabled={props.saving || limitReached}
                    onClick={() => props.onRestore(item.key)}
                    className="min-h-11 shrink-0 rounded-control border border-border-strong bg-surface px-3 py-2 font-medium text-primary text-xs disabled:opacity-50"
                  >
                    復元
                  </button>
                </li>
              ))}
            </ul>
          </AccordionSection>
        ) : null}
      </FocusShell>

      <Toast message={props.savedNotice} onDismiss={props.onDismissSavedNotice} />

      <BottomSheet
        open={props.editor !== null}
        title={props.editor?.mode === "edit" ? "カードを編集" : "カードを追加"}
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
                label="カード名"
                placeholder="例：楽天カード"
                maxLength={50}
                value={props.editor.name}
                error={props.editor.nameError}
                disabled={props.saving}
                onChange={props.onChangeName}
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
