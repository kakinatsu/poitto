import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupQuestion } from "./setup-question";

afterEach(cleanup);

const baseProps = () => ({
  kind: "payday" as const,
  number: 1,
  total: 6,
  value: "25",
  proration: null,
  declaration: null,
  places: { main: "0", debit: "0", suica: "0", paypay: "0", cash: "0" },
  placeErrors: { main: null, debit: null, suica: null, paypay: null, cash: null },
  cards: [],
  canAddCard: true,
  maxCards: 10,
  fieldError: null,
  bannerError: null,
  submitting: false,
  onChange: vi.fn(),
  onChangePlace: vi.fn(),
  onAddCard: vi.fn(),
  onRemoveCard: vi.fn(),
  onChangeCardName: vi.fn(),
  onChangeCardAmount: vi.fn(),
  onBack: vi.fn(),
  onNext: vi.fn(),
});

describe("SetupQuestion（初回セットアップ 6 問の表示部品）", () => {
  it("1 問目では戻るボタンを出さず、次へで onNext を呼ぶ", () => {
    const props = baseProps();
    render(<SetupQuestion {...props} />);

    expect(screen.getByRole("heading", { name: "給料日は毎月何日ですか？" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "戻る" })).toBeNull();
    expect(screen.getByText("Step 1 / 6")).toBeDefined();
    expect(screen.getByText("はじめに 6 つだけ質問します（1 / 6）")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("最後の問いでは、参考の額の根拠・昼ごはんの 1 日の額・合計の目安・使えるお金の内訳を並べ、超えたら知らせる", () => {
    const props = baseProps();
    render(
      <SetupQuestion
        {...props}
        kind="firstCycleOther"
        number={6}
        value="22800"
        proration={{ days: 18, targetDate: "2026-12-28", cycleAmount: 38_000, amount: 22_800 }}
        declaration={{
          lunchDailyAmount: 600,
          lunchEstimate: 7_200,
          total: 30_000,
          assetsTotal: 65_000,
          cardsUnpaid: 40_000,
          netBalance: 25_000,
          exceedsNetBalance: true,
        }}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "次の精算目安日までに、いくら使うつもりですか？" }),
    ).toBeDefined();
    expect(
      screen.getByText(/参考：日数で割った額.*12\/28.*18 日分.*38,000円.*22,800円/),
    ).toBeDefined();
    expect(screen.getByText("平日 1 日 600円")).toBeDefined();
    expect(screen.getByText("合計")).toBeDefined();
    expect(screen.getByText("約 30,000円")).toBeDefined();
    expect(screen.getByText("65,000円")).toBeDefined();
    expect(screen.getByText("− 40,000円")).toBeDefined();
    expect(screen.getByText("使えるお金")).toBeDefined();
    expect(screen.getByText("25,000円")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("使えるお金を超えています");
    expect(screen.getByRole("button", { name: "登録して次へ" })).toBeDefined();
  });

  it("参考の額を受け取れなかったときは、根拠の代わりに案内を出し、合計は昼ごはんを除くと示す", () => {
    const props = baseProps();
    render(
      <SetupQuestion
        {...props}
        kind="firstCycleOther"
        number={6}
        value=""
        declaration={{
          lunchDailyAmount: 600,
          lunchEstimate: null,
          total: null,
          assetsTotal: 25_000,
          cardsUnpaid: 0,
          netBalance: 25_000,
          exceedsNetBalance: false,
        }}
      />,
    );
    expect(screen.getByText(/参考の額を出せませんでした/)).toBeDefined();
    expect(screen.getByText("平日 1 日 600円")).toBeDefined();
    expect(screen.getByText("合計（昼ごはんを除く）")).toBeDefined();
    expect(screen.getByText("―")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("5 問目（残高）では 5 つの場所・カードの追加削除・上限・エラー・送信中表示を扱う", () => {
    const props = baseProps();
    const longCardName = "あ".repeat(50);
    render(
      <SetupQuestion
        {...props}
        kind="balances"
        number={5}
        places={{
          main: "100000000",
          debit: "20000",
          suica: "0",
          paypay: "0",
          cash: "3000",
        }}
        placeErrors={{
          main: "メイン口座エラー",
          debit: null,
          suica: null,
          paypay: null,
          cash: null,
        }}
        cards={[
          {
            key: "card-1",
            name: longCardName,
            billedText: "30000",
            pendingText: "10000",
            nameError: null,
            billedError: "請求額エラー",
            pendingError: "利用額エラー",
          },
        ]}
        canAddCard={false}
        bannerError="保存に失敗しました"
        submitting={false}
      />,
    );

    expect(screen.getByRole("textbox", { name: "メイン口座" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "デビット口座" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Suica" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "PayPay" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "現金" })).toBeDefined();
    expect(screen.getByText(/次回請求額.*未確定の利用額/)).toBeDefined();
    expect(screen.getByDisplayValue(longCardName)).toBeDefined();
    expect(screen.getByText("カードは最大 10 枚まで登録できます。")).toBeDefined();
    expect(screen.getByRole("button", { name: "カードを追加" }).hasAttribute("disabled")).toBe(
      true,
    );

    fireEvent.click(screen.getByRole("button", { name: "カード 1 を削除" }));
    expect(props.onRemoveCard).toHaveBeenCalledWith("card-1");

    fireEvent.change(screen.getByRole("textbox", { name: "メイン口座" }), {
      target: { value: "50000" },
    });
    expect(props.onChangePlace).toHaveBeenCalledWith("main", "50000");

    fireEvent.change(screen.getByRole("textbox", { name: "カード名" }), {
      target: { value: "別カード" },
    });
    expect(props.onChangeCardName).toHaveBeenCalledWith("card-1", "別カード");

    fireEvent.change(screen.getByRole("textbox", { name: "次回請求額" }), {
      target: { value: "31000" },
    });
    expect(props.onChangeCardAmount).toHaveBeenCalledWith("card-1", "billed", "31000");
    fireEvent.change(screen.getByRole("textbox", { name: "未確定の利用額" }), {
      target: { value: "12000" },
    });
    expect(props.onChangeCardAmount).toHaveBeenCalledWith("card-1", "pending", "12000");

    const alerts = screen
      .getAllByRole("alert")
      .map((el) => el.textContent)
      .join(" ");
    expect(alerts).toContain("保存に失敗しました");
    expect(alerts).toContain("メイン口座エラー");
    expect(alerts).toContain("請求額エラー");
    expect(alerts).toContain("利用額エラー");

    cleanup();
    render(<SetupQuestion {...props} kind="balances" number={5} submitting={true} />);
    expect(screen.getByRole("button", { name: "戻る" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "読み込んでいます…" }).hasAttribute("disabled")).toBe(
      true,
    );
  });
});
