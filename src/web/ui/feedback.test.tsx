import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Badge, Banner, EmptyState, ProgressBar, Toast } from "./feedback";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("feedback（Badge / Banner / ProgressBar / Toast / EmptyState）", () => {
  it("Badge は各トーンのクラスを描画する", () => {
    render(
      <>
        <Badge tone="danger">枠超過</Badge>
        <Badge tone="warning">要入力</Badge>
        <Badge tone="success">確定済み</Badge>
      </>,
    );
    expect(screen.getByText("枠超過").className).toContain("bg-danger-soft");
    expect(screen.getByText("要入力").className).toContain("bg-warning-soft");
    expect(screen.getByText("確定済み").className).toContain("bg-success-soft");
  });

  it("Banner は tone に応じた role と一括エラーリストのジャンプ操作を描画する", () => {
    const jumpStep1 = vi.fn();
    const onBannerAction = vi.fn();
    render(
      <>
        <Banner
          tone="danger"
          title="確定できません"
          items={[{ message: "給料が未入力です", actionLabel: "Step 1 へ", onAction: jumpStep1 }]}
        />
        <Banner
          tone="info"
          message="更新しました"
          action={{ label: "戻る", onClick: onBannerAction }}
        />
      </>,
    );

    const alertBanner = screen.getByRole("alert");
    expect(alertBanner.textContent).toContain("確定できません");
    fireEvent.click(screen.getByRole("button", { name: "Step 1 へ" }));
    expect(jumpStep1).toHaveBeenCalledOnce();

    const statusBanner = screen.getByRole("status");
    expect(statusBanner.textContent).toContain("更新しました");
    fireEvent.click(screen.getByRole("button", { name: "戻る" }));
    expect(onBannerAction).toHaveBeenCalledOnce();
  });

  it("ProgressBar は値を 0〜100 にクランプし、over 時に危険色を使う", () => {
    render(
      <>
        <ProgressBar value={-10} label="負の値" />
        <ProgressBar value={45} label="通常" />
        <ProgressBar value={150} label="超過" over={true} />
        <ProgressBar value={Number.NaN} label="非数値" />
      </>,
    );

    expect(screen.getByRole("progressbar", { name: "負の値" }).getAttribute("value")).toBe("0");
    expect(screen.getByRole("progressbar", { name: "通常" }).getAttribute("value")).toBe("45");
    const overBar = screen.getByRole("progressbar", { name: "超過" });
    expect(overBar.getAttribute("value")).toBe("100");
    expect(overBar.className).toContain("text-danger");
    expect(screen.getByRole("progressbar", { name: "非数値" }).getAttribute("value")).toBe("0");
  });

  it("Toast はメッセージ表示・閉じる操作・自動消滅タイマーを扱う", () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();

    render(
      <Toast message="1,200円（食費）を記録しました" onDismiss={onDismiss} durationMs={3000} />,
    );

    expect(screen.getByRole("status").textContent).toContain("1,200円（食費）を記録しました");
    vi.advanceTimersByTime(3000);
    expect(onDismiss).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("EmptyState は案内文とアクションを表示する", () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        title="このサイクルの記録はまだありません"
        description="＋ 記録から追加できます"
        action={{ label: "カテゴリを登録する", onClick: onAction }}
      />,
    );

    expect(screen.getByText("このサイクルの記録はまだありません")).toBeDefined();
    expect(screen.getByText("＋ 記録から追加できます")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "カテゴリを登録する" }));
    expect(onAction).toHaveBeenCalledOnce();
  });
});
