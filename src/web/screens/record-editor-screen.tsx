import { useEffect, useRef, useState } from "react";
import type { UiErrorAction } from "../state/error-message";
import { type RecordRow, useRecordEditor } from "../state/records";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
import { ChipGroup, SwitchRow } from "../ui/controls";
import { ConfirmDialog } from "../ui/dialog";
import { Banner } from "../ui/feedback";
import { DateField, YenField } from "../ui/fields";
import { Button, ErrorText, TextField } from "../ui/parts";
import { PointsField } from "../ui/points-field";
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
  row: RecordRow;
  dashboard: DashboardData;
  categories: readonly ActiveCategory[];
  settlementStep3Done: boolean;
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
  settlementStep3Done,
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
      {settlementStep3Done ? (
        <Banner tone="warning" message="精算中です。変更すると、残高を写し直す必要があります" />
      ) : null}
      {form.failure?.pattern === "banner" ? failure : null}
      <YenField label="金額" value={form.amount} onChange={form.setAmount} disabled={form.busy} />
      <PointsField
        value={form.points}
        paidAmount={form.paidAmount}
        disabled={form.busy}
        onChange={form.setPoints}
      />
      <ChipGroup
        legend="カテゴリ"
        options={categories
          .filter((c) => !c.archived || c.id === row.categoryId)
          .map((c) => ({ value: c.id, label: c.name }))}
        value={form.category}
        onChange={form.setCategory}
        disabled={form.busy}
      />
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
      <SwitchRow
        label="貯金から出す"
        {...(form.fromSavings ? { description: "精算で貯金口座から戻します" } : {})}
        checked={form.fromSavings}
        disabled={form.busy}
        onChange={form.setFromSavings}
      />
      {form.failure?.pattern === "inline" ? failure : null}
      <Button
        disabled={form.busy || !form.changed}
        onClick={() =>
          void form.save().then((ok) => {
            if (ok) onDone();
          })
        }
      >
        {form.busy ? "保存しています…" : "保存"}
      </Button>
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
  );
};
