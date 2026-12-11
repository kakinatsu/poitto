import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateField, PercentField, YenField } from "./fields";

afterEach(cleanup);

describe("fields（YenField / DateField / PercentField）", () => {
  it("YenField は numeric・円単位・クイック入力・エラー表示を提供する", () => {
    const onChange = vi.fn();
    const onZero = vi.fn();

    render(
      <YenField
        label="金額"
        value="1,200"
        placeholder="例：1,200"
        hint="1 円〜1 億円"
        error="不正な金額"
        quickActions={[{ label: "なし（0円）", onClick: onZero }]}
        onChange={onChange}
      />,
    );

    const input = screen.getByRole("textbox", { name: "金額" });
    expect(input.getAttribute("inputmode")).toBe("numeric");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.className).toContain("tabular-nums");
    expect(screen.getByText("円")).toBeDefined();
    expect(screen.getByText("1 円〜1 億円")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe("不正な金額");

    fireEvent.change(input, { target: { value: "2500" } });
    expect(onChange).toHaveBeenCalledWith("2500");

    fireEvent.click(screen.getByRole("button", { name: "なし（0円）" }));
    expect(onZero).toHaveBeenCalledOnce();
  });

  it("YenField が disabled のとき入力欄とクイック入力を無効化する", () => {
    render(
      <YenField
        label="実残高"
        value=""
        disabled={true}
        quickActions={[{ label: "前月実績を入力", onClick: () => {} }]}
        onChange={() => {}}
      />,
    );

    expect(screen.getByRole("textbox", { name: "実残高" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "前月実績を入力" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("DateField は type=date・min/max・変更・エラーを扱う", () => {
    const onChange = vi.fn();
    render(
      <DateField
        label="発生日"
        value="2026-12-10"
        min="2026-11-25"
        max="2026-12-10"
        error="範囲外です"
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText("発生日");
    expect(input.getAttribute("type")).toBe("date");
    expect(input.getAttribute("min")).toBe("2026-11-25");
    expect(input.getAttribute("max")).toBe("2026-12-10");
    expect(screen.getByRole("alert").textContent).toBe("範囲外です");

    fireEvent.change(input, { target: { value: "2026-12-09" } });
    expect(onChange).toHaveBeenCalledWith("2026-12-09");
  });

  it("PercentField は decimal・% 単位・入力変更・エラーを扱う", () => {
    const onChange = vi.fn();
    render(
      <PercentField
        label="追加返済の割合"
        value="30"
        hint="0〜100%"
        error="100% 以下で入力"
        onChange={onChange}
      />,
    );

    const input = screen.getByRole("textbox", { name: "追加返済の割合" });
    expect(input.getAttribute("inputmode")).toBe("decimal");
    expect(screen.getByText("%")).toBeDefined();
    expect(screen.getByText("0〜100%")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe("100% 以下で入力");

    fireEvent.change(input, { target: { value: "12.5" } });
    expect(onChange).toHaveBeenCalledWith("12.5");
  });
});
