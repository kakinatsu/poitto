import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupQuestion } from "./setup-question";

afterEach(cleanup);

describe("SetupQuestion（初回セットアップ 4 問の表示部品）", () => {
  it("1 問目では戻るボタンを出さず、次へで onNext を呼ぶ", () => {
    const onNext = vi.fn();
    render(
      <SetupQuestion
        kind="payday"
        number={1}
        total={4}
        value="25"
        budgetText=""
        fieldError={null}
        bannerError={null}
        submitting={false}
        onChange={vi.fn()}
        onBack={vi.fn()}
        onNext={onNext}
      />,
    );

    expect(screen.getByRole("heading", { name: "給料日は毎月何日ですか？" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "戻る" })).toBeNull();
    expect(screen.getByText("Step 1 / 4")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("4 問目では 3 問目の金額注記・戻るボタン・エラー・送信中表示を出す", () => {
    const onBack = vi.fn();
    render(
      <SetupQuestion
        kind="balance"
        number={4}
        total={4}
        value="50000"
        budgetText="50000"
        fieldError="0 円以上 1 億円以下の整数で入れてください"
        bannerError="保存に失敗しました"
        submitting={true}
        onChange={vi.fn()}
        onBack={onBack}
        onNext={vi.fn()}
      />,
    );

    expect(screen.getByText(/前の質問の 50,000円 で始めます/)).toBeDefined();
    expect(
      screen
        .getAllByRole("alert")
        .map((el) => el.textContent)
        .join(" "),
    ).toContain("保存に失敗しました");
    expect(screen.getByRole("button", { name: "戻る" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "登録しています…" }).hasAttribute("disabled")).toBe(
      true,
    );
  });
});
