import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomSheet, ConfirmDialog } from "./dialog";

afterEach(cleanup);

describe("dialog（BottomSheet / ConfirmDialog）", () => {
  it("BottomSheet は開閉・aria 属性・背景と Escape 閉じを扱う", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <BottomSheet open={false} title="クイック記録" onClose={onClose}>
        <p>フォーム</p>
      </BottomSheet>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(
      <BottomSheet open={true} title="クイック記録" onClose={onClose}>
        <p>フォーム</p>
      </BottomSheet>,
    );

    const dialog = screen.getByRole("dialog", { name: "クイック記録" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("フォーム")).toBeDefined();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    const closeButtons = screen.getAllByRole("button", { name: "閉じる" });
    expect(closeButtons).toHaveLength(2);
    const backdrop = closeButtons[0];
    const headerClose = closeButtons[1];
    expect(backdrop).toBeDefined();
    expect(headerClose).toBeDefined();
    if (backdrop !== undefined) fireEvent.click(backdrop);
    if (headerClose !== undefined) fireEvent.click(headerClose);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("BottomSheet は dismissible=false のとき Escape で閉じない", () => {
    const onClose = vi.fn();
    render(
      <BottomSheet open={true} title="必須入力" dismissible={false} onClose={onClose}>
        <p>本文</p>
      </BottomSheet>,
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "閉じる" })).toBeNull();
  });

  it("ConfirmDialog は既定で Escape を無視し、details とボタン押下を扱う", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        open={true}
        title="精算を取り消しますか？"
        description="直近の精算を下書きに戻します。"
        details={["ガス代：100円（前月 4,000円）"]}
        confirmLabel="取り消す"
        tone="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "精算を取り消しますか？" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("ガス代：100円（前月 4,000円）")).toBeDefined();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(onCancel).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("ConfirmDialog は dismissible=true なら Escape で閉じ、busy=true なら操作を無効化する", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        open={true}
        title="削除しますか？"
        description="この記録を削除します。"
        confirmLabel="削除する"
        dismissible={true}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();

    rerender(
      <ConfirmDialog
        open={true}
        title="削除しますか？"
        description="この記録を削除します。"
        confirmLabel="削除中…"
        dismissible={true}
        busy={true}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "やめる" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "削除中…" }).hasAttribute("disabled")).toBe(true);
  });

  it("BottomSheet は開いたときだけ自分にフォーカスし、onClose が変わる再描画では入力欄から奪わない", () => {
    const firstClose = vi.fn();
    const latestClose = vi.fn();
    const sheet = (onClose: () => void, dismissible = true) => (
      <BottomSheet open={true} title="編集" dismissible={dismissible} onClose={onClose}>
        <input aria-label="項目名" />
      </BottomSheet>
    );
    const { rerender } = render(sheet(firstClose));
    expect(document.activeElement).toBe(screen.getByRole("dialog"));

    const input = screen.getByRole("textbox", { name: "項目名" });
    input.focus();
    rerender(sheet(latestClose));
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(firstClose).not.toHaveBeenCalled();
    expect(latestClose).toHaveBeenCalledOnce();

    rerender(sheet(latestClose, false));
    expect(document.activeElement).toBe(input);
  });

  it("ConfirmDialog は開いたときだけ自分にフォーカスし、onCancel が変わる再描画ではボタンから奪わない", () => {
    const firstCancel = vi.fn();
    const latestCancel = vi.fn();
    const confirm = (onCancel: () => void) => (
      <ConfirmDialog
        open={true}
        title="削除しますか？"
        description="この記録を削除します。"
        confirmLabel="削除する"
        dismissible={true}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    const { rerender } = render(confirm(firstCancel));
    expect(document.activeElement).toBe(screen.getByRole("dialog"));

    const button = screen.getByRole("button", { name: "削除する" });
    button.focus();
    rerender(confirm(latestCancel));
    expect(document.activeElement).toBe(button);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(firstCancel).not.toHaveBeenCalled();
    expect(latestCancel).toHaveBeenCalledOnce();
  });
});
