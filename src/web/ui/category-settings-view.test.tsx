import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategorySettingsView } from "./category-settings-view";

afterEach(cleanup);

const longBoxName = "とても長い予算の枠の名前".padEnd(50, "あ");

const baseProps = () => ({
  budgetBoxes: [
    { id: 1, name: "昼ごはん" },
    { id: 2, name: longBoxName },
  ],
  activeItems: [
    { key: "existing-1", id: 1, name: "あ".repeat(50), budgetBoxId: 2 },
    { key: "new-1", id: null, name: "昼ごはんセット", budgetBoxId: 1 },
  ],
  archivedItems: [{ key: "existing-9", id: 9, name: "旧カテゴリ", budgetBoxId: 2 }],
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
  onChangeBudgetBoxId: vi.fn(),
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
  it("50 文字名・属する予算の枠バッジ・操作ボタンを描画し、旧項目を出さない", () => {
    const props = baseProps();
    render(<CategorySettingsView {...props} />);

    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    expect(screen.getByText("昼ごはん")).toBeDefined();
    expect(screen.getByText(longBoxName)).toBeDefined();
    expect(screen.queryByText(/個別枠/)).toBeNull();
    expect(screen.queryByText("1日キャップ対象")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "昼ごはんセットを編集" }));
    expect(props.onOpenEdit).toHaveBeenCalledWith("new-1");
    fireEvent.click(screen.getByRole("button", { name: "昼ごはんセットを削除" }));
    expect(props.onArchive).toHaveBeenCalledWith("new-1");

    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    fireEvent.click(screen.getByRole("button", { name: "旧カテゴリを復元" }));
    expect(props.onRestore).toHaveBeenCalledWith("existing-9");
  });

  it("追加・編集シートで属する予算の枠を切り替えられ、旧入力欄を出さない", () => {
    const props = baseProps();
    const { rerender } = render(
      <CategorySettingsView
        {...props}
        editor={{
          mode: "edit",
          name: "食費",
          budgetBoxId: 1,
          nameError: null,
          budgetBoxError: null,
        }}
      />,
    );

    expect(screen.getByRole("dialog", { name: "カテゴリを編集" })).toBeDefined();
    expect(screen.queryByText("デフォルト支払方法")).toBeNull();
    expect(screen.queryByLabelText("個別枠（任意）")).toBeNull();
    expect(screen.queryByRole("switch", { name: /1 日キャップ/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: longBoxName }));
    expect(props.onChangeBudgetBoxId).toHaveBeenCalledWith(2);

    rerender(
      <CategorySettingsView
        {...props}
        activeItems={[]}
        archivedItems={[]}
        editor={null}
        discardConfirmOpen={true}
      />,
    );

    expect(screen.getByText("使用中のカテゴリはありません")).toBeDefined();
    expect(screen.getByRole("dialog", { name: "未保存の変更があります" })).toBeDefined();
  });
});
