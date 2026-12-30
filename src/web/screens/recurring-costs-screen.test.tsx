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
        return Promise.resolve(Response.json({ recurringCosts: items }));
      }
      return Promise.resolve(Response.json({ recurringCosts: items }));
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

  it("初回導入モードでスキップ・保存後に / へ遷移する", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          return Promise.resolve(
            Response.json({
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
        return Promise.resolve(Response.json({ recurringCosts: [] }));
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
