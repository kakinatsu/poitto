import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MonthlyPlanScreen } from "./monthly-plan-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const samplePlan = (overrides: Record<string, unknown> = {}) => ({
  salary: 250_000,
  recurringCosts: {
    total: 150_000,
    includedCount: 3,
    unestimatedVariables: [],
    occasional: [],
  },
  budgetBoxes: [
    { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
    { kind: "period", id: 2, name: "それ以外", cycleAmount: 38_000 },
  ],
  budgetBoxTotal: 50_000,
  surplus: 50_000,
  period: { start: "2027-01-28", end: "2027-02-27", weekdays: 20 },
  previousActual: null,
  ...overrides,
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

describe("MonthlyPlanScreen（1か月の計画画面の結合確認）", () => {
  it("額を打ち替えると保存前に余る額が変わり、応答が前後しても最後の入力の結果が出て、範囲外で「—」になる", async () => {
    const first = deferred<Response>();
    const second = deferred<Response>();
    let previewIndex = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/plan/preview") && init?.method === "POST") {
          previewIndex += 1;
          return previewIndex === 1 ? first.promise : second.promise;
        }
        if (url.endsWith("/api/plan") && init?.method === "PUT") {
          return Promise.resolve(
            Response.json(
              samplePlan({
                budgetBoxes: [
                  {
                    kind: "weekday",
                    id: 1,
                    name: "昼ごはん",
                    dailyAmount: 600,
                    cycleAmount: 12_000,
                  },
                  { kind: "period", id: 2, name: "それ以外", cycleAmount: 90_000 },
                ],
                budgetBoxTotal: 102_000,
                surplus: -2_000,
              }),
            ),
          );
        }
        return Promise.resolve(Response.json(samplePlan()));
      }),
    );

    const onNavigate = vi.fn();
    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());
    render(
      <MonthlyPlanScreen
        onAppStateChanged={onAppStateChanged}
        onNavigate={onNavigate}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByText("50,000円")).toBeDefined();

    const otherField = screen.getByRole("textbox", { name: "− それ以外" });
    // 1 回目の打ち替え（30,000）の応答前に 2 回目（90,000）を打つ
    fireEvent.change(otherField, { target: { value: "30000" } });
    fireEvent.change(otherField, { target: { value: "90000" } });

    // 2 回目が先に返る → 足りない額 2,000円
    second.resolve(
      Response.json(
        samplePlan({
          budgetBoxes: [
            { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
            { kind: "period", id: 2, name: "それ以外", cycleAmount: 90_000 },
          ],
          budgetBoxTotal: 102_000,
          surplus: -2_000,
        }),
      ),
    );
    expect(await screen.findByText("予算どおりだと足りない額")).toBeDefined();
    expect(screen.getByText("2,000円")).toBeDefined();

    // 1 回目が遅れて返っても最後の入力の結果（2,000円）が保たれる
    first.resolve(
      Response.json(
        samplePlan({
          budgetBoxes: [
            { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
            { kind: "period", id: 2, name: "それ以外", cycleAmount: 30_000 },
          ],
          budgetBoxTotal: 42_000,
          surplus: 58_000,
        }),
      ),
    );
    await waitFor(() => expect(screen.getByText("2,000円")).toBeDefined());
    expect(screen.queryByText("58,000円")).toBeNull();

    // 範囲外の入力で「—」になり、保存ボタンも無効になる
    fireEvent.change(otherField, { target: { value: "-100" } });
    expect(screen.getByText("—")).toBeDefined();
    expect(screen.getByRole("button", { name: "保存する" }).hasAttribute("disabled")).toBe(true);

    // 正常値へ戻して保存できる（未保存のまま他画面へ移ろうとすると確認が出る）
    fireEvent.change(otherField, { target: { value: "90000" } });
    fireEvent.click(screen.getByRole("button", { name: /定期支出/ }));
    expect(screen.getByRole("dialog", { name: "未保存の変更があります" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "編集を続ける" }));

    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    await waitFor(() => expect(onAppStateChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toContain("1か月の計画を保存しました");

    // 保存後は確認なしで定期支出・枠の名前・設定へ移動できる
    fireEvent.click(screen.getByRole("button", { name: /定期支出/ }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/recurring-costs");
    fireEvent.click(screen.getByRole("button", { name: /枠の名前を変える/ }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/budget-boxes");
    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(onNavigate).toHaveBeenCalledWith("/settings");
  });
});
