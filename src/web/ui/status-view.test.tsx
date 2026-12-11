import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoadingView, UnavailableView } from "./status-view";

afterEach(cleanup);

describe("status-view（LoadingView / UnavailableView）", () => {
  it("LoadingView は role=status で読み込み表示を出す", () => {
    render(<LoadingView />);
    expect(screen.getByRole("status").textContent).toBe("読み込んでいます…");
  });

  it("UnavailableView は role=alert と再試行ボタンを表示する", () => {
    const onRetry = vi.fn();
    render(
      <UnavailableView
        title="接続できません"
        message="ログインの期限が切れました。"
        actionLabel="再読み込み"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("heading", { name: "接続できません" })).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe("ログインの期限が切れました。");
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
