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

  it("FocusShell の pinnedHeader は main の外に描画される", () => {
    render(
      <FocusShell title="1か月の計画" pinnedHeader={<div data-testid="pinned">余る額</div>}>
        <p>本文</p>
      </FocusShell>,
    );

    const main = screen.getByRole("main");
    const pinned = screen.getByTestId("pinned");
    expect(main.contains(pinned)).toBe(false);
    expect(screen.getByText("余る額")).toBeDefined();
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

  it("StickyActionBar の追加ボタンは、主ボタンの左に並ぶ", () => {
    const onAdd = vi.fn();
    render(
      <StickyActionBar
        addAction={{ label: "カードを追加", onClick: onAdd, disabled: false }}
        primaryLabel="保存する"
        onPrimary={() => {}}
        primaryDisabled={true}
      />,
    );

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "カードを追加",
      "保存する",
    ]);
    // 保存するものがなくても、追加は押せる
    fireEvent.click(screen.getByRole("button", { name: "カードを追加" }));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it("StickyActionBar は、副ボタンもあるとき追加ボタンを別の段に置き、追加できない理由を出す", () => {
    render(
      <StickyActionBar
        addAction={{
          label: "定期支出を追加",
          onClick: () => {},
          disabled: true,
          note: "上限に達しています",
        }}
        secondaryLabel="あとで登録する"
        onSecondary={() => {}}
        primaryLabel="登録して完了"
        onPrimary={() => {}}
      />,
    );

    const add = screen.getByRole("button", { name: "定期支出を追加" });
    const secondary = screen.getByRole("button", { name: "あとで登録する" });
    const primary = screen.getByRole("button", { name: "登録して完了" });
    expect(add.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("上限に達しています")).toBeDefined();
    expect(secondary.parentElement).toBe(primary.parentElement);
    expect(add.parentElement).not.toBe(primary.parentElement);
  });
});
