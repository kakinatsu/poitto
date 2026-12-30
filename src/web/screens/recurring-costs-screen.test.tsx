import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecurringCostsScreen } from "./recurring-costs-screen";

const scrollIntoView = vi.fn();

beforeEach(() => {
  // jsdom には scrollIntoView がない
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  scrollIntoView.mockClear();
  cleanup();
  vi.unstubAllGlobals();
});

const TODAY = "2026-12-10";

describe("RecurringCostsScreen（定期支出マスタ画面の結合確認）", () => {
  it("設定モードで追加・保存でき、409 競合時は再読み込みバナーから回復できる", async () => {
    let putConflict = true;
    let items: readonly unknown[] = [];
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      if (init?.method === "PUT") {
        if (putConflict) {
          putConflict = false;
          return Promise.resolve(
            Response.json({ error: { type: "RecurringCostsChanged" } }, { status: 409 }),
          );
        }
        items = [
          {
            id: 1,
            name: "家賃",
            costGroup: "living",
            chargeDay: 27,
            archived: false,
            kind: "fixed",
            amount: 80_000,
          },
        ];
        return Promise.resolve(Response.json({ today: TODAY, recurringCosts: items }));
      }
      return Promise.resolve(Response.json({ today: TODAY, recurringCosts: items }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const onNavigate = vi.fn();
    render(
      <RecurringCostsScreen
        mode="settings"
        onNavigate={onNavigate}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByText("使用中の定期支出はありません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "定期支出を追加" }));
    const nameInput = screen.getByRole("textbox", { name: "項目名" });
    nameInput.focus();
    fireEvent.change(nameInput, { target: { value: "家賃" } });
    expect(document.activeElement).toBe(nameInput);
    fireEvent.change(screen.getByRole("textbox", { name: "毎月の金額" }), {
      target: { value: "80000" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "引き落とし日" }), {
      target: { value: "27" },
    });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(scrollIntoView).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByText(/定期支出の一覧が古くなっています/)).toBeDefined();
    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(putCall?.[1]?.body))).toEqual({
      recurringCosts: [
        {
          id: null,
          name: "家賃",
          costGroup: "living",
          chargeDay: 27,
          archived: false,
          kind: "fixed",
          amount: 80_000,
        },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    await waitFor(() => expect(screen.getByText("使用中の定期支出はありません")).toBeDefined());

    fireEvent.click(screen.getByRole("button", { name: "計画" }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/plan");
  });

  it("まとめ払い積立の間隔変更で月割り積立の目安が更新され、任意間隔で保存できる", async () => {
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      if (init?.method === "PUT") {
        return Promise.resolve(
          Response.json({
            today: TODAY,
            recurringCosts: [
              {
                id: 1,
                name: "任意積立",
                costGroup: "other",
                chargeDay: 20,
                archived: false,
                kind: "annual_reserve",
                chargeAmount: 10_000,
                intervalMonths: 5,
                renewalMonth: 4,
                renewalYear: 2027,
                installment: 2_000,
                nextChargeMonth: { year: 2027, month: 4 },
                nextChargeDate: "2027-04-20",
              },
            ],
          }),
        );
      }
      return Promise.resolve(Response.json({ today: TODAY, recurringCosts: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RecurringCostsScreen
        mode="settings"
        onNavigate={vi.fn()}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByText("使用中の定期支出はありません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "定期支出を追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "項目名" }), {
      target: { value: "任意積立" },
    });
    fireEvent.click(screen.getByRole("button", { name: "その他" }));
    fireEvent.click(screen.getByRole("button", { name: "まとめ払い積立" }));
    fireEvent.change(screen.getByLabelText("1回の額"), { target: { value: "10000" } });
    expect(screen.getByText("月割り積立の目安：834円（保存時に確定）")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "2か月ごと" }));
    expect(screen.getByText("月割り積立の目安：5,000円（保存時に確定）")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "そのほか" }));
    fireEvent.change(screen.getByRole("textbox", { name: "間隔（か月）" }), {
      target: { value: "5" },
    });
    expect(screen.getByText("月割り積立の目安：2,000円（保存時に確定）")).toBeDefined();

    fireEvent.change(screen.getByLabelText("次の引き落とし年"), { target: { value: "2027" } });
    fireEvent.change(screen.getByLabelText("次の引き落とし月"), { target: { value: "4" } });
    fireEvent.change(screen.getByRole("textbox", { name: "引き落とし日" }), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    expect(await screen.findByText("次の引き落とし日：2027年4月20日")).toBeDefined();
    expect(screen.getByText("月割り積立 2,000円")).toBeDefined();

    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(putCall?.[1]?.body))).toEqual({
      recurringCosts: [
        {
          id: null,
          name: "任意積立",
          costGroup: "other",
          chargeDay: 20,
          archived: false,
          kind: "annual_reserve",
          chargeAmount: 10_000,
          intervalMonths: 5,
          renewalMonth: 4,
          renewalYear: 2027,
        },
      ],
    });
  });

  it("初回導入モードでスキップ・保存後に / へ遷移する", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          return Promise.resolve(
            Response.json({
              today: TODAY,
              recurringCosts: [
                {
                  id: 1,
                  name: "家賃",
                  costGroup: "living",
                  chargeDay: 25,
                  archived: false,
                  kind: "fixed",
                  amount: 70_000,
                },
              ],
            }),
          );
        }
        return Promise.resolve(Response.json({ today: TODAY, recurringCosts: [] }));
      }),
    );

    const onNavigate = vi.fn();
    render(
      <RecurringCostsScreen
        mode="onboarding"
        onNavigate={onNavigate}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByText("導入 3 / 3")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "あとで登録する" }));
    expect(onNavigate).toHaveBeenCalledWith("/", true);
    onNavigate.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "定期支出を追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "項目名" }), {
      target: { value: "家賃" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "毎月の金額" }), {
      target: { value: "70000" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "引き落とし日" }), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    fireEvent.click(screen.getByRole("button", { name: "登録して完了" }));

    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith("/", true));
  });
});
