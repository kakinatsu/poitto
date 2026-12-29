import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatementView } from "./statement-view";

afterEach(() => {
  cleanup();
});

const baseProps = () => ({
  options: [
    { kind: "current" as const, cycleId: 3, startedOn: "2026-11-25" },
    {
      kind: "settled" as const,
      cycleId: 2,
      payMonth: { year: 2026, month: 11 },
      completedAt: "2026-11-27T03:00:00.000Z",
    },
    {
      kind: "settled" as const,
      cycleId: 1,
      payMonth: null,
      completedAt: "1900-01-20T03:00:00.000Z",
    },
  ],
  selectedCycleId: 3,
  markdown: "# 明細\n\n| 日付 | 金額 |\n| 12/1 | 1,200円 |",
  fetching: false,
  bannerError: null,
  copyNotice: null,
  copyError: null,
  onBack: vi.fn(),
  onSelect: vi.fn(),
  onCopy: vi.fn(),
  onRetry: vi.fn(),
  onDismissCopyNotice: vi.fn(),
});

describe("StatementView（明細出力の表示）", () => {
  it("サイクルを選べ、Markdown を等幅で見せ、コピーと戻るを呼ぶ", () => {
    const props = baseProps();
    render(<StatementView {...props} />);
    const select = screen.getByLabelText("出力するサイクル");
    expect(Array.from(select.querySelectorAll("option"), (o) => o.textContent)).toEqual([
      "今のサイクル（11月25日(水)〜）",
      "2026年11月分（11月27日確定）",
      "1900年1月20日確定の精算",
    ]);
    fireEvent.change(select, { target: { value: "2" } });
    expect(props.onSelect).toHaveBeenCalledWith(2);
    expect(screen.getByText("精算したサイクルは、末尾に記録漏れが付きます。")).toBeDefined();
    expect(screen.queryByText(/調整分/)).toBeNull();
    expect(screen.getByText(/\| 12\/1 \| 1,200円 \|/).tagName).toBe("PRE");
    fireEvent.click(screen.getByRole("button", { name: "テキストをコピー" }));
    expect(props.onCopy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "明細" }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it("取得中はコピーと選択を止め、失敗はバナーで再読み込みを促す", () => {
    const props = baseProps();
    render(
      <StatementView {...props} markdown={null} fetching bannerError="対象が見つかりません。" />,
    );
    expect(screen.getByText("明細を作っています…")).toBeDefined();
    expect(screen.getByRole("button", { name: "テキストをコピー" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByLabelText("出力するサイクル").hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it("コピーの完了と失敗を知らせる", () => {
    render(
      <StatementView
        {...baseProps()}
        copyNotice="明細をコピーしました。"
        copyError="コピーできませんでした。"
      />,
    );
    expect(screen.getByText("明細をコピーしました。")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe("コピーできませんでした。");
  });
});
