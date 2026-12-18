import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardSettingsView } from "./card-settings-view";

afterEach(cleanup);

const baseProps = () => ({
  activeItems: [
    { key: "existing-1", id: 1, name: "あ".repeat(50) },
    { key: "new-1", id: null, name: "楽天カード" },
  ],
  archivedItems: [{ key: "existing-9", id: 9, name: "旧カード" }],
  activeLimit: 10,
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
  onApplyEditor: vi.fn(),
  onMoveUp: vi.fn(),
  onMoveDown: vi.fn(),
  onArchive: vi.fn(),
  onRestore: vi.fn(),
  onSave: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("CardSettingsView（カード管理の表示部品）", () => {
  it("50 文字カード名・並び替え・編集・アーカイブ/削除・復元ボタンを描画する", () => {
    const props = baseProps();
    render(<CardSettingsView {...props} />);

    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    expect(screen.getByText(/最大 10 枚まで登録できます/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "楽天カードを上に移動" }));
    expect(props.onMoveUp).toHaveBeenCalledWith("new-1");
    fireEvent.click(screen.getByRole("button", { name: "楽天カードを編集" }));
    expect(props.onOpenEdit).toHaveBeenCalledWith("new-1");
    fireEvent.click(screen.getByRole("button", { name: "楽天カードを削除" }));
    expect(props.onArchive).toHaveBeenCalledWith("new-1");

    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    fireEvent.click(screen.getByRole("button", { name: "旧カードを復元" }));
    expect(props.onRestore).toHaveBeenCalledWith("existing-9");
  });

  it("10 枚上限時は追加と復元を無効化し理由を表示する", () => {
    const props = baseProps();
    const tenCards = Array.from({ length: 10 }, (_, index) => ({
      key: `existing-${index + 1}`,
      id: index + 1,
      name: `カード${index + 1}`,
    }));
    render(<CardSettingsView {...props} activeItems={tenCards} />);

    const addButton = screen.getByRole("button", { name: "カードを追加" });
    expect(addButton.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/上限（10 枚）に達しているため追加できません/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    expect(screen.getByText(/上限（10 枚）に達しているため復元できません/)).toBeDefined();
    expect(screen.getByRole("button", { name: "旧カードを復元" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("空状態・追加/編集シート・未保存確認ダイアログを表示できる", () => {
    const props = baseProps();
    render(
      <CardSettingsView
        {...props}
        activeItems={[]}
        archivedItems={[]}
        discardConfirmOpen={true}
        editor={{ mode: "add", name: "JCB", nameError: null }}
      />,
    );

    expect(screen.getByText("使用中のカードはありません")).toBeDefined();
    expect(screen.getByRole("dialog", { name: "カードを追加" })).toBeDefined();
    expect(screen.getByRole("dialog", { name: "未保存の変更があります" })).toBeDefined();
  });
});
