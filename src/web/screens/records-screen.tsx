import { useState } from "react";
import { type RecordRow, useRecords } from "../state/records";
import type { DashboardData } from "../state/session/use-app-state";
import { BottomSheet } from "../ui/dialog";
import { EmptyState } from "../ui/feedback";
import { Button, Note } from "../ui/parts";
import { RecordDay } from "../ui/records-view";
import { AppShell, type NavTab } from "../ui/shell";
import { LoadingView } from "../ui/status-view";
import { QuickRecordScreen } from "./quick-record-screen";
import { RecordEditorScreen, RecordFailure } from "./record-editor-screen";

type Props = {
  dashboard: DashboardData;
  onNavigate: (to: string) => void;
  onTab: (tab: NavTab) => void;
  refreshApp: () => Promise<void>;
};
export const RecordsScreen = ({ dashboard, onNavigate, onTab, refreshApp }: Props) => {
  const { data, mutate } = useRecords();
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [quick, setQuick] = useState(false);
  const refresh = async () => {
    await Promise.all([mutate(), refreshApp()]);
  };
  if (!data) return <LoadingView />;
  const transition = (to: string) => {
    void refreshApp().then(() => onNavigate(to));
  };
  if (data.kind === "failed")
    return (
      <RecordFailure
        action={data.action}
        onTransition={transition}
        onRetry={() => void refresh()}
      />
    );
  return (
    <AppShell
      title="明細"
      activeTab="records"
      onNavigate={onTab}
      settlementNotice={dashboard.pace.kind === "settlement_due"}
      onQuickRecord={() => setQuick(true)}
      topTrailing={
        <Button variant="secondary" disabled>
          Markdown 出力
        </Button>
      }
    >
      <Note>
        支出 {data.expenses} 件・途中補充 {data.topUps} 件
      </Note>
      {data.groups.size === 0 ? (
        <EmptyState
          title="このサイクルの記録はまだありません"
          description="＋ 記録から追加できます"
        />
      ) : null}
      {Array.from(data.groups, ([date, rows]) => (
        <RecordDay
          key={date}
          date={date}
          rows={rows.map((row) => ({
            ...row,
            label:
              row.kind === "expense"
                ? (data.categories.find((c) => c.id === row.categoryId)?.name ?? "不明なカテゴリ")
                : "メイン → デビット",
            payment:
              row.kind === "expense"
                ? row.paymentKind === "debit"
                  ? "デビット"
                  : dashboard.external.label
                : null,
            shortcut: row.kind === "expense" && row.source === "shortcut",
            onClick: () => setEditing(row),
          }))}
        />
      ))}
      {editing === null ? null : (
        <BottomSheet open title="記録の編集" dismissible={!busy} onClose={() => setEditing(null)}>
          <RecordEditorScreen
            row={editing}
            dashboard={dashboard}
            categories={data.categories}
            onBusy={setBusy}
            onReload={() => void refresh()}
            onTransition={transition}
            onDone={() => {
              setEditing(null);
              void refresh();
            }}
          />
        </BottomSheet>
      )}
      <QuickRecordScreen
        open={quick}
        onClose={() => setQuick(false)}
        dashboard={dashboard}
        categories={data.categories.filter((c) => !c.archived)}
        onNavigate={onNavigate}
        onRecorded={refresh}
      />
    </AppShell>
  );
};
