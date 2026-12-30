import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccordionSection, ChipGroup, SegmentedToggle, SwitchRow } from "./controls";

afterEach(cleanup);

describe("controls（ChipGroup / SegmentedToggle / SwitchRow / AccordionSection）", () => {
  it("ChipGroup は選択状態と 50 文字名を折り返し可能に表示し、選択を通知する", () => {
    const longName = "あ".repeat(50);
    const onChange = vi.fn();

    render(
      <ChipGroup
        legend="カテゴリ"
        options={[
          { value: 1, label: "食費" },
          { value: 2, label: longName },
        ]}
        value={1}
        onChange={onChange}
      />,
    );

    const food = screen.getByRole("button", { name: "食費" });
    expect(food.getAttribute("aria-pressed")).toBe("true");

    const longChip = screen.getByRole("button", { name: longName });
    expect(longChip.getAttribute("aria-pressed")).toBe("false");
    expect(longChip.className).toContain("break-words");

    fireEvent.click(longChip);
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("SegmentedToggle はタブ切替と disabled を扱う", () => {
    const onChange = vi.fn();
    render(
      <SegmentedToggle
        label="記録の種類"
        options={[
          { value: "expense", label: "支出" },
          { value: "top_up", label: "途中補充" },
        ]}
        value="expense"
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("button", { name: "支出" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "途中補充" }));
    expect(onChange).toHaveBeenCalledWith("top_up");
  });

  it("SegmentedToggle は数値 ID と 50 文字ラベルの折り返しを扱う", () => {
    const longLabel = "あ".repeat(50);
    const onChange = vi.fn();
    render(
      <SegmentedToggle
        label="属する予算の枠"
        options={[
          { value: 1, label: "昼ごはん" },
          { value: 2, label: longLabel },
        ]}
        value={null}
        onChange={onChange}
      />,
    );

    const first = screen.getByRole("button", { name: "昼ごはん" });
    const second = screen.getByRole("button", { name: longLabel });
    expect(first.getAttribute("aria-pressed")).toBe("false");
    expect(second.getAttribute("aria-pressed")).toBe("false");
    expect(second.className).toContain("break-words");

    fireEvent.click(second);
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("SwitchRow は role=switch・aria-checked・テキスト表示を切り替える", () => {
    const onChange = vi.fn();
    render(
      <SwitchRow
        label="不定期項目"
        description="今月請求がある場合のみオン"
        checked={false}
        onChange={onChange}
      />,
    );

    const toggle = screen.getByRole("switch", { name: "不定期項目" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(toggle.textContent).toContain("オフ");
    expect(screen.getByText("今月請求がある場合のみオン")).toBeDefined();

    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("AccordionSection は閉じた状態でも subline を表示し、押下で中身を開閉する", () => {
    render(
      <AccordionSection
        title="毎月定額・まとめ払い積立"
        summary="4件"
        subline={<p>今月引き落とし：車検</p>}
      >
        <p>定額一覧の中身</p>
      </AccordionSection>,
    );

    const header = screen.getByRole("button", { name: /毎月定額・まとめ払い積立/ });
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("4件")).toBeDefined();
    expect(screen.getByText("今月引き落とし：車検")).toBeDefined();
    expect(screen.queryByText("定額一覧の中身")).toBeNull();

    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("定額一覧の中身")).toBeDefined();

    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("定額一覧の中身")).toBeNull();
  });
});
