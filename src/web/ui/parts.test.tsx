import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, Card, ErrorText, SuccessText, TextField, Toggle } from "./parts";

afterEach(cleanup);

describe("parts（共通基本部品）", () => {
  it("Card は既定と subtle バリアントを描画する", () => {
    const { container } = render(
      <>
        <Card>標準</Card>
        <Card variant="subtle">補助</Card>
      </>,
    );
    const sections = container.querySelectorAll("section");
    expect(sections[0]?.className).toContain("bg-surface");
    expect(sections[1]?.className).toContain("bg-surface-subtle");
  });

  it("Button は primary / secondary / danger と disabled を切り替える", () => {
    const onClick = vi.fn();
    render(
      <>
        <Button onClick={onClick}>保存</Button>
        <Button variant="secondary">戻る</Button>
        <Button variant="danger" disabled={true}>
          削除
        </Button>
      </>,
    );

    const primary = screen.getByRole("button", { name: "保存" });
    fireEvent.click(primary);
    expect(onClick).toHaveBeenCalledOnce();
    expect(primary.className).toContain("bg-primary");
    expect(primary.className).toContain("min-h-11");

    const secondary = screen.getByRole("button", { name: "戻る" });
    expect(secondary.className).toContain("border-border-strong");

    const danger = screen.getByRole("button", { name: "削除" });
    expect(danger.className).toContain("bg-danger");
    expect(danger.hasAttribute("disabled")).toBe(true);
  });

  it("TextField は hint・maxLength・error（role=alert / aria-invalid）と入力変更を扱う", () => {
    const onChange = vi.fn();
    render(
      <TextField
        label="メモ"
        value="初期値"
        maxLength={200}
        hint="200 文字以内"
        error="長すぎます"
        suffix="文字"
        onChange={onChange}
      />,
    );

    const input = screen.getByRole("textbox", { name: "メモ" });
    expect(input.getAttribute("maxlength")).toBe("200");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("200 文字以内")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe("長すぎます");
    expect(screen.getByText("文字")).toBeDefined();

    fireEvent.change(input, { target: { value: "更新" } });
    expect(onChange).toHaveBeenCalledWith("更新");
  });

  it("ErrorText・SuccessText・Toggle が期待どおり動く", () => {
    const onToggle = vi.fn();
    render(
      <>
        <ErrorText message={null} />
        <SuccessText message="保存しました" />
        <Toggle
          options={[
            { value: "debit", label: "デビット" },
            { value: "external", label: "Suica" },
          ]}
          value="debit"
          onChange={onToggle}
        />
      </>,
    );

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("保存しました");
    fireEvent.click(screen.getByRole("button", { name: "Suica" }));
    expect(onToggle).toHaveBeenCalledWith("external");
  });
});
