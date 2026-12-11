import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell, FocusShell, StickyActionBar } from "./shell";

afterEach(cleanup);

describe("shell（AppShell / FocusShell / BottomNav / StickyActionBar）", () => {
  it("AppShell はヘッダー・本体・5 スロットボトムバーを描画し、遷移とクイック記録を通知する", () => {
    const onNavigate = vi.fn();
    const onQuickRecord = vi.fn();

    render(
      <AppShell
        title="ホーム"
        topTrailing={<span>11/25〜</span>}
        activeTab="home"
        onNavigate={onNavigate}
        onQuickRecord={onQuickRecord}
        settlementNotice={true}
      >
        <p>本文</p>
      </AppShell>,
    );

    expect(screen.getByRole("heading", { name: "ホーム" })).toBeDefined();
    expect(screen.getByText("11/25〜")).toBeDefined();
    expect(screen.getByText("本文")).toBeDefined();

    const homeButton = screen.getByRole("button", { name: "ホーム" });
    expect(homeButton.getAttribute("aria-current")).toBe("page");

    const settlementButton = screen.getByRole("button", { name: /精算/ });
    expect(settlementButton.textContent).toContain("確認が必要");

    fireEvent.click(screen.getByRole("button", { name: "明細" }));
    expect(onNavigate).toHaveBeenCalledWith("records");

    fireEvent.click(screen.getByRole("button", { name: "記録" }));
    expect(onQuickRecord).toHaveBeenCalledOnce();
  });

  it("FocusShell はボトムナビを描画せず、戻る・ステップバー・StickyActionBar を扱う", () => {
    const onBack = vi.fn();
    const onSelectStep = vi.fn();
    const onPrimary = vi.fn();
    const onSecondary = vi.fn();

    render(
      <FocusShell
        title="定期支出の確認"
        onBack={onBack}
        backLabel="中断"
        step={{ current: 2, total: 6, onSelectStep }}
        footer={
          <StickyActionBar
            secondaryLabel="前へ"
            onSecondary={onSecondary}
            primaryLabel="次へ"
            onPrimary={onPrimary}
          />
        }
      >
        <p>Step 2 内容</p>
      </FocusShell>,
    );

    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByText("Step 2 / 6")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "中断" }));
    expect(onBack).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Step 1" }));
    expect(onSelectStep).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "前へ" }));
    expect(onSecondary).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(onPrimary).toHaveBeenCalledOnce();
  });

  it("StickyActionBar の無効化状態がボタンに反映される", () => {
    render(
      <StickyActionBar
        primaryLabel="確定する"
        onPrimary={() => {}}
        primaryDisabled={true}
        primaryVariant="danger"
      />,
    );
    const button = screen.getByRole("button", { name: "確定する" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.className).toContain("bg-danger");
  });
});
