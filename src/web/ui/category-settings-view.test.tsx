import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategorySettingsView } from "./category-settings-view";

afterEach(cleanup);

const baseProps = () => ({
  externalLabel: "とても長い外部払い表示名".padEnd(50, "あ"),
  activeItems: [
    {
      key: "existing-1",
      id: 1,
      name: "あ".repeat(50),
      defaultPaymentKind: "debit" as const,
      cycleLimit: 100_000_000,
      countsTowardDailyCap: true,
    },
    {
      key: "new-1",
      id: null,
      name: "昼ごはん",
      defaultPaymentKind: "external" as const,
      cycleLimit: null,
      countsTowardDailyCap: false,
    },
  ],
  archivedItems: [
    {
      key: "existing-9",
      id: 9,
      name: "旧カテゴリ",
      defaultPaymentKind: "debit" as const,
      cycleLimit: null,
      countsTowardDailyCap: false,
    },
  ],
  dirty: true,
  saving: false,
  bannerError: null,
  bannerReload: false,
  savedNotice: null,
  editor: null,
  discardConfirmOpen: false,
  onRequestBack: vi.fn(),
  onReload: vi.fn(),
  onDismissSavedNotice: vi.fn(),
  onOpenAdd: vi.fn(),
  onOpenEdit: vi.fn(),
  onCloseEditor: vi.fn(),
  onChangeName: vi.fn(),
  onChangePaymentKind: vi.fn(),
  onChangeCycleLimitText: vi.fn(),
  onChangeCountsTowardDailyCap: vi.fn(),
  onApplyEditor: vi.fn(),
  onMoveUp: vi.fn(),
  onMoveDown: vi.fn(),
  onArchive: vi.fn(),
  onRestore: vi.fn(),
  onSave: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("CategorySettingsView（カテゴリ管理の表示部品）", () => {
  it("50 文字名・外部払い名・1 億円個別枠・1日キャップバッジ・操作ボタンを描画する", () => {
    const props = baseProps();
    render(<CategorySettingsView {...props} />);

    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    expect(screen.getByText("個別枠 100,000,000円")).toBeDefined();
    expect(screen.getByText("1日キャップ対象")).toBeDefined();
    expect(screen.getByText(props.externalLabel)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "昼ごはんを編集" }));
    expect(props.onOpenEdit).toHaveBeenCalledWith("new-1");
    fireEvent.click(screen.getByRole("button", { name: "昼ごはんを削除" }));
    expect(props.onArchive).toHaveBeenCalledWith("new-1");

    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    fireEvent.click(screen.getByRole("button", { name: "旧カテゴリを復元" }));
    expect(props.onRestore).toHaveBeenCalledWith("existing-9");
  });

  it("追加・編集シートと未保存確認ダイアログを表示し、空状態の案内も出せる", () => {
    const props = baseProps();
    render(
      <CategorySettingsView
        {...props}
        activeItems={[]}
        archivedItems={[]}
        discardConfirmOpen={true}
        editor={{
          mode: "edit",
          name: "食費",
          defaultPaymentKind: "external",
          cycleLimitText: "10000",
          countsTowardDailyCap: true,
          nameError: null,
          cycleLimitError: null,
        }}
      />,
    );

    expect(screen.getByText("使用中のカテゴリはありません")).toBeDefined();
    expect(screen.getByRole("dialog", { name: "カテゴリを編集" })).toBeDefined();
    expect(screen.getByRole("dialog", { name: "未保存の変更があります" })).toBeDefined();
  });
});
