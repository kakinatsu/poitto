import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsHubView } from "./settings-hub-view";

afterEach(cleanup);

const baseProps = () => ({
  payday: 25,
  pushEnabled: false,
  sweepRule: { kind: "savings_only" as const },
  planSurplus: 50_000,
  activeCategoryCount: 7,
  archivedCategoryCount: 2,
  activeCardCount: 2,
  archivedCardCount: 1,
  settlementNotice: false,
  onNavigateTab: vi.fn(),
  onQuickRecord: vi.fn(),
  onOpenPlan: vi.fn(),
  onOpenCategories: vi.fn(),
  onOpenCards: vi.fn(),
  onOpenGeneral: vi.fn(),
  onOpenNotifications: vi.fn(),
});

describe("SettingsHubView（設定ハブの表示部品）", () => {
  it("「お金の計画」と「アプリの設定」の 2 まとまりを描画し、各押下で遷移コールバックを呼ぶ", () => {
    const props = baseProps();
    const { rerender } = render(<SettingsHubView {...props} />);

    expect(screen.getByRole("heading", { name: "お金の計画" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "アプリの設定" })).toBeDefined();
    expect(screen.getByText("予算どおりなら余る額")).toBeDefined();
    expect(screen.getByText("50,000円")).toBeDefined();
    expect(screen.queryByRole("button", { name: /予算の枠/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /定期支出マスタ/ })).toBeNull();

    expect(screen.getByText("使用中 7 件・アーカイブ 2 件")).toBeDefined();
    expect(screen.getByText("使用中 2 枚・アーカイブ 1 枚")).toBeDefined();
    expect(screen.getByText("給料日 25日 ・ 全額貯金")).toBeDefined();
    expect(screen.getByText("通知 オフ")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /1か月の計画/ }));
    expect(props.onOpenPlan).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /カテゴリ管理/ }));
    expect(props.onOpenCategories).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /カード/ }));
    expect(props.onOpenCards).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /基本設定・配分ルール/ }));
    expect(props.onOpenGeneral).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /通知・PWA 設定/ }));
    expect(props.onOpenNotifications).toHaveBeenCalledTimes(1);

    rerender(
      <SettingsHubView
        {...props}
        planSurplus={-2_000}
        archivedCardCount={0}
        pushEnabled={true}
        sweepRule={{ kind: "ratio", label: "返済", ratioBp: 1250 }}
      />,
    );
    expect(screen.getByText("予算どおりだと足りない額")).toBeDefined();
    const deficit = screen.getByText("2,000円");
    expect(deficit.className).toContain("text-danger");
    expect(screen.getByText("使用中 2 枚")).toBeDefined();
    expect(screen.getByText("給料日 25日 ・ 返済 12.5%＋貯金")).toBeDefined();
    expect(screen.getByText("通知 オン")).toBeDefined();

    rerender(
      <SettingsHubView {...props} sweepRule={{ kind: "fixed", label: "奨学金", amount: 20_000 }} />,
    );
    expect(screen.getByText("給料日 25日 ・ 奨学金 20,000円＋貯金")).toBeDefined();
  });
});
