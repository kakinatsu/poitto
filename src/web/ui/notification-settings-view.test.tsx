import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotificationSettingsView } from "./notification-settings-view";

afterEach(() => {
  cleanup();
});

const baseProps = () => ({
  availability: "available" as const,
  enabled: false,
  enabledElsewhere: false,
  reminderOffsetDays: 3,
  saving: false,
  bannerError: null,
  savedNotice: null,
  onBack: vi.fn(),
  onToggle: vi.fn(),
  onTurnOffEverywhere: vi.fn(),
  onDismissSavedNotice: vi.fn(),
});

const toggle = () => screen.getByRole("switch", { name: "精算のリマインダー通知" });

describe("NotificationSettingsView（通知・PWA 設定の表示）", () => {
  it("オンにできるときは、スイッチを押すと次の値でコールバックし、目安日の説明を添える", () => {
    const props = baseProps();
    render(<NotificationSettingsView {...props} />);
    expect(screen.getByText(/給料日の 3 日後/)).toBeDefined();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle());
    expect(props.onToggle).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    // iPhone でホーム画面に追加する手順は、いつでも見られる
    expect(screen.getByText(/「ホーム画面に追加」を選び/)).toBeDefined();
  });

  it.each([
    ["needs_install", "iPhone では、ホーム画面に追加すると通知を受け取れます"],
    ["unsupported", "このブラウザは通知に対応していません"],
    ["denied", "通知が拒否されています"],
    ["no_server_key", "サーバーの通知の準備がまだです"],
  ] as const)("%s のときは理由を出し、オフのスイッチを押せない", (availability, title) => {
    render(<NotificationSettingsView {...baseProps()} availability={availability} />);
    expect(screen.getByText(title)).toBeDefined();
    expect(toggle().hasAttribute("disabled")).toBe(true);
  });

  it("オンのときは、押せない理由があってもオフにできる", () => {
    const props = baseProps();
    render(<NotificationSettingsView {...props} availability="denied" enabled />);
    expect(toggle().hasAttribute("disabled")).toBe(false);
    fireEvent.click(toggle());
    expect(props.onToggle).toHaveBeenCalledWith(false);
  });

  it("保存中はスイッチを止めて進行中と示し、失敗と完了を知らせる", () => {
    const props = baseProps();
    render(
      <NotificationSettingsView
        {...props}
        saving
        bannerError="通知が許可されませんでした。"
        savedNotice="通知をオンにしました。"
        reminderOffsetDays={null}
      />,
    );
    expect(toggle().hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("通知の設定を変えています…")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("通知が許可されませんでした。");
    expect(screen.getByText("通知をオンにしました。")).toBeDefined();
    expect(screen.getByText(/精算の目安日と、精算した翌日の振り返り/)).toBeDefined();
  });

  it("ほかの端末で受け取っているときは、すべての端末で止めるボタンを出す", () => {
    const props = baseProps();
    const { rerender } = render(<NotificationSettingsView {...props} />);
    expect(screen.queryByRole("button", { name: "すべての端末で通知を止める" })).toBeNull();
    rerender(<NotificationSettingsView {...props} enabledElsewhere />);
    fireEvent.click(screen.getByRole("button", { name: "すべての端末で通知を止める" }));
    expect(props.onTurnOffEverywhere).toHaveBeenCalledTimes(1);
  });
});
