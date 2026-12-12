import { useEffect, useRef, useState } from "react";
import type { UiErrorAction } from "../state/error-message";
import { type RecordRow, useRecordEditor } from "../state/records";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
import { ChipGroup, SegmentedToggle } from "../ui/controls";
import { ConfirmDialog } from "../ui/dialog";
import { Banner } from "../ui/feedback";
import { DateField, YenField } from "../ui/fields";
import { Button, ErrorText, Note, TextField } from "../ui/parts";
import { UnavailableView } from "../ui/status-view";

export const RecordFailure = ({
  action,
  onRetry,
  onTransition,
}: {
  action: UiErrorAction | null;
  onRetry: () => void;
  onTransition: (to: string) => void;
}) => {
  const to = action?.pattern === "transition" ? action.to : null;
  const transition = useRef(onTransition);
  transition.current = onTransition;
  useEffect(() => {
    if (to !== null) transition.current(to);
  }, [to]);
  if (!action) return null;
  switch (action.pattern) {
    case "inline":
      return <ErrorText message={action.message} />;
    case "banner":
      return (
        <Banner
          tone="danger"
          message={action.message}
          {...(action.reloadRecommended
            ? { action: { label: "再読み込み", onClick: onRetry } }
            : {})}
        />
      );
    case "unavailable":
      return <UnavailableView message={action.message} onRetry={onRetry} />;
    case "transition":
    case "confirm":
    case "blocking_list":
      return null;
  }
};
type Props = {
  visible?: boolean;
  row: RecordRow | null;
  dashboard: DashboardData;
  categories: readonly ActiveCategory[];
  onDone: () => void;
  onTransition: (to: string) => void;
  onReload: () => void;
  onBusy: (busy: boolean) => void;
};
export const RecordEditorScreen = ({
  row,
  visible = true,
  dashboard,
  categories,
  onDone,
  onTransition,
  onReload,
  onBusy,
}: Props) => {
  const form = useRecordEditor(row, dashboard.today, dashboard.cycleStartedOn);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    onBusy(form.busy || confirm);
  }, [form.busy, confirm, onBusy]);
  if (!visible) return null;
  const failure = (
    <RecordFailure
      action={form.failure}
      onRetry={() => {
        form.clearFailure();
        onReload();
      }}
      onTransition={onTransition}
    />
  );
  if (form.failure?.pattern === "unavailable" || form.failure?.pattern === "transition")
    return failure;
  return (
    <>
      {form.failure?.pattern === "banner" ? failure : null}
      {row === null ? <Note>メイン口座 → デビット口座への途中補充</Note> : null}
      <YenField label="金額" value={form.amount} onChange={form.setAmount} disabled={form.busy} />
      {row?.kind === "expense" ? (
        <>
          <ChipGroup
            legend="カテゴリ"
            options={categories
              .filter((c) => !c.archived || c.id === row.categoryId)
              .map((c) => ({ value: c.id, label: c.name }))}
            value={form.category}
            onChange={form.setCategory}
            disabled={form.busy}
          />
          <SegmentedToggle
            label="支払方法"
            options={[
              { value: "debit", label: "デビット" },
              { value: "external", label: dashboard.external.label },
            ]}
            value={form.payment}
            onChange={form.setPayment}
            disabled={form.busy}
          />
        </>
      ) : null}
      <DateField
        label="発生日"
        value={form.date}
        onChange={form.setDate}
        min={dashboard.cycleStartedOn}
        max={dashboard.today}
        disabled={form.busy}
      />
      <TextField
        label="メモ（任意）"
        value={form.memo}
        onChange={form.setMemo}
        maxLength={200}
        disabled={form.busy}
      />
      {form.failure?.pattern === "inline" ? failure : null}
      <Button
        disabled={form.busy || (row !== null && !form.changed)}
        onClick={() =>
          void form.save().then((ok) => {
            if (ok) onDone();
          })
        }
      >
        {form.busy ? "保存しています…" : row === null ? "補充を記録する" : "保存"}
      </Button>
      {row === null ? null : (
        <>
          <Button variant="danger" disabled={form.busy} onClick={() => setConfirm(true)}>
            削除
          </Button>
          <ConfirmDialog
            open={confirm}
            title="この記録を削除しますか？"
            description="削除すると元に戻せません。"
            confirmLabel="削除する"
            cancelLabel="やめる"
            tone="danger"
            busy={form.busy}
            onCancel={() => setConfirm(false)}
            onConfirm={() =>
              void form.remove().then((ok) => {
                setConfirm(false);
                if (ok) onDone();
              })
            }
          />
        </>
      )}
    </>
  );
};
