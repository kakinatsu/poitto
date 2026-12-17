import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsHubView } from "./settings-hub-view";

afterEach(cleanup);

const baseProps = () => ({
  payday: 25,
  pushEnabled: false,
  sweepRule: { kind: "savings_only" as const },
  budgetBoxes: [
    { id: 1, kind: "weekday" as const, name: "昼ごはん", dailyAmount: 600 },
    { id: 2, kind: "period" as const, name: "それ以外", cycleAmount: 38_000 },
  ],
  activeCategoryCount: 7,
  archivedCategoryCount: 2,
  activeRecurringCostCount: 4,
  archivedRecurringCostCount: 0,
  activeCardCount: 2,
  archivedCardCount: 1,
  settlementNotice: false,
  onNavigateTab: vi.fn(),
  onQuickRecord: vi.fn(),
  onOpenBudgetBoxes: vi.fn(),
  onOpenRecurringCosts: vi.fn(),
  onOpenCategories: vi.fn(),
  onOpenCards: vi.fn(),
  onOpenGeneral: vi.fn(),
  onOpenNotifications: vi.fn(),
});

describe("SettingsHubView（設定ハブの表示部品）", () => {
  it("6 画面の入口と 1 行要約を描画し、各押下で遷移コールバックを呼ぶ", () => {
    const props = baseProps();
    const { rerender } = render(<SettingsHubView {...props} />);

    expect(screen.getByText("昼ごはん 600円/日 ・ それ以外 38,000円/サイクル")).toBeDefined();
    expect(screen.getByText("使用中 4 件")).toBeDefined();
    expect(screen.getByText("使用中 7 件・アーカイブ 2 件")).toBeDefined();
    expect(screen.getByText("使用中 2 枚・アーカイブ 1 枚")).toBeDefined();
    expect(screen.getByText("給料日 25日 ・ 全額貯金")).toBeDefined();
    expect(screen.queryByText(/月枠/)).toBeNull();
    expect(screen.getByText("準備中")).toBeDefined();
    expect(screen.getByText("通知 オフ")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /予算の枠/ }));
    expect(props.onOpenBudgetBoxes).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /定期支出マスタ/ }));
    expect(props.onOpenRecurringCosts).toHaveBeenCalledTimes(1);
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
        budgetBoxes={[]}
        archivedCardCount={0}
        pushEnabled={true}
        sweepRule={{ kind: "ratio", label: "返済", ratioBp: 1250 }}
      />,
    );
    expect(screen.getByText("未設定")).toBeDefined();
    expect(screen.getByText("使用中 2 枚")).toBeDefined();
    expect(screen.getByText("給料日 25日 ・ 返済 12.5%＋貯金")).toBeDefined();
    expect(screen.getByText("通知 オン")).toBeDefined();

    rerender(
      <SettingsHubView {...props} sweepRule={{ kind: "fixed", label: "奨学金", amount: 20_000 }} />,
    );
    expect(screen.getByText("給料日 25日 ・ 奨学金 20,000円＋貯金")).toBeDefined();
  });
});
