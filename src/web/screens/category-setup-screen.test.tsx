import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategorySetupScreen } from "./category-setup-screen";

afterEach(cleanup);
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CategorySetupScreen（初期カテゴリ登録画面の結合確認）", () => {
  it("初期カテゴリを登録でき、通信不可のときは UnavailableView から再試行できる", async () => {
    let failOnce = true;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => {
        if (failOnce) {
          failOnce = false;
          return Promise.reject(new Error("offline"));
        }
        return Promise.resolve(Response.json({ categories: [] }));
      }),
    );
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());

    render(
      <CategorySetupScreen
        budgetBoxes={[
          { id: 1, kind: "weekday", name: "昼ごはん" },
          { id: 2, kind: "period", name: "それ以外" },
        ]}
        existingCategoryCount={0}
        onDone={onDone}
        onSkip={vi.fn()}
        onOpenCategorySettings={vi.fn()}
        onNotSetUp={() => Promise.resolve()}
        onReload={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));
    expect(await screen.findByText(/サーバーとやりとりできませんでした/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});
