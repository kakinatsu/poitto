import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsHubView } from "./settings-hub-view";

afterEach(cleanup);

const baseProps = () => ({
  payday: 25,
  variableBudget: 50_000,
  pushEnabled: false,
  sweepRule: { kind: "savings_only" as const },
  activeCategoryCount: 7,
  archivedCategoryCount: 2,
  activeRecurringCostCount: 4,
  archivedRecurringCostCount: 0,
  settlementNotice: false,
  onNavigateTab: vi.fn(),
  onQuickRecord: vi.fn(),
  onOpenRecurringCosts: vi.fn(),
  onOpenCategories: vi.fn(),
  onOpenGeneral: vi.fn(),
  onOpenNotifications: vi.fn(),
});

describe("SettingsHubView（設定ハブの表示部品）", () => {
  it("4 画面の入口と 1 行要約を描画し、各押下で遷移コールバックを呼ぶ", () => {
    const props = baseProps();
    const { rerender } = render(<SettingsHubView {...props} />);

    expect(screen.getByText("使用中 4 件")).toBeDefined();
    expect(screen.getByText("使用中 7 件・アーカイブ 2 件")).toBeDefined();
    expect(screen.getByText("給料日 25日 ・ 月枠 50,000円 ・ 全額貯金")).toBeDefined();
    expect(screen.getByText("準備中")).toBeDefined();
    expect(screen.getByText("通知 オフ")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /定期支出マスタ/ }));
    expect(props.onOpenRecurringCosts).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /カテゴリ管理/ }));
    expect(props.onOpenCategories).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /基本設定・配分ルール/ }));
    expect(props.onOpenGeneral).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /通知・PWA 設定/ }));
    expect(props.onOpenNotifications).toHaveBeenCalledTimes(1);

    rerender(
      <SettingsHubView
        {...props}
        pushEnabled={true}
        sweepRule={{ kind: "ratio", label: "返済", ratioBp: 1250 }}
      />,
    );
    expect(screen.getByText("給料日 25日 ・ 月枠 50,000円 ・ 返済 12.5%＋貯金")).toBeDefined();
    expect(screen.getByText("通知 オン")).toBeDefined();

    rerender(
      <SettingsHubView {...props} sweepRule={{ kind: "fixed", label: "奨学金", amount: 20_000 }} />,
    );
    expect(screen.getByText("給料日 25日 ・ 月枠 50,000円 ・ 奨学金 20,000円＋貯金")).toBeDefined();
  });
});
