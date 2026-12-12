import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordsScreen } from "./records-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const dashboard = {
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  spendableRemaining: 10000,
  debitTheoreticalBalance: 12000,
  external: { label: "Suica", total: 1000 },
  categoryRemaining: [],
  dailyCap: null,
  pace: { kind: "on_track" as const, daysLeft: 15, perDay: 666 },
};
const categories = [
  { id: 1, name: "旧カテゴリ", archived: true },
  { id: 2, name: "食費", archived: false },
].map((c) => ({ ...c, defaultPaymentKind: "debit", countsTowardDailyCap: true, cycleLimit: null }));
const expense = {
  id: 30,
  amount: 890,
  memo: "保存済み",
  categoryId: 1,
  paymentKind: "external",
  createdAt: "2026-12-10T09:00:00.000Z",
  source: "shortcut",
  occurredOn: dashboard.today,
};
const topUp = {
  createdAt: "2026-12-10T21:00:00.000Z",
  id: 3,
  amount: 1200,
  memo: null,
  occurredOn: dashboard.today,
};
const setup = (mutation: (url: string, init: RequestInit) => Response = () => Response.error()) => {
  let removed = false;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (init?.method && init.method !== "GET") {
      const response = mutation(url, init);
      if (response.status === 204) removed = true;
      return response;
    }
    if (url.endsWith("/expenses")) return Response.json({ expenses: [expense] });
    if (url.endsWith("/top-ups")) return Response.json({ topUps: removed ? [] : [topUp] });
    return Response.json({ categories });
  });
  vi.stubGlobal("fetch", fetcher);
  const refresh = vi.fn(async () => {}),
    navigate = vi.fn();
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <RecordsScreen
        dashboard={dashboard}
        onNavigate={navigate}
        onTab={() => {}}
        refreshApp={refresh}
      />
    </SWRConfig>,
  );
  return { refresh, navigate, fetcher };
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
describe("明細と記録の入口", () => {
  it("同日の登録時刻降順、保存済みのアーカイブ名・SC・支払方法、カテゴリだけの変更を確認する", async () => {
    const mutation = vi.fn(() => Response.json({ ...expense, categoryId: 2 }));
    const { refresh } = setup(mutation);
    await screen.findByText("支出 1 件・途中補充 1 件");
    const rows = within(screen.getByRole("main")).getAllByRole("button");
    expect(rows[0]?.textContent).toContain("+1,200円");
    expect(rows[1]?.textContent).toContain("旧カテゴリSuicaSC");
    click(/旧カテゴリ/);
    expect(screen.getByRole("button", { name: "保存" }).hasAttribute("disabled")).toBe(true);
    click("食費");
    expect(screen.getByRole("button", { name: "Suica" }).getAttribute("aria-pressed")).toBe("true");
    click("保存");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(mutation).toHaveBeenCalledWith(
      expect.stringMatching(/expenses\/30$/),
      expect.objectContaining({ method: "PATCH", body: '{"categoryId":2}' }),
    );
  });
  it("一覧取得に失敗したときは空表示にせず、再読み込みで日別の降順に戻る", async () => {
    const failed = vi.fn<() => boolean>().mockReturnValue(true);
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/expenses"))
        return failed()
          ? Response.json({ error: { type: "InternalError" } }, { status: 500 })
          : Response.json({
              expenses: [
                { ...expense, createdAt: "2026-12-11T00:00:00.000Z", occurredOn: "2026-12-01" },
                { ...expense, id: 1, createdAt: topUp.createdAt },
              ],
            });
      return url.endsWith("/categories")
        ? Response.json({ categories })
        : Response.json({ topUps: [topUp] });
    });
    vi.stubGlobal("fetch", fetcher);
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <RecordsScreen
          dashboard={dashboard}
          refreshApp={async () => {}}
          onNavigate={() => {}}
          onTab={() => {}}
        />
      </SWRConfig>,
    );
    expect(await screen.findByText(/サーバーで問題/)).toBeDefined();
    expect(screen.queryByText("このサイクルの記録はまだありません")).toBeNull();
    failed.mockReturnValue(false);
    click("もう一度読み込む");
    await screen.findByText("支出 2 件・途中補充 1 件");
    const rows = within(screen.getByRole("main")).getAllByRole("button");
    expect(rows[0]?.textContent).toContain("旧カテゴリ");
    expect(rows[1]?.textContent).toContain("+1,200円");
    expect(screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent)).toEqual([
      "12月10日(木)",
      "12月1日(火)",
    ]);
    expect(screen.getByRole("button", { name: "Markdown 出力" }).hasAttribute("disabled")).toBe(
      true,
    );
  });
  it("保存時の未セットアップ応答では最新状態を取得してセットアップへ遷移する", async () => {
    const { refresh, navigate } = setup(() =>
      Response.json({ error: { type: "NotSetUp" } }, { status: 409 }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /メイン → デビット/ }));
    change("金額", "1201");
    click("保存");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/setup"));
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("削除をやめれば通信せず、確定した補充だけを削除して一覧を更新する", async () => {
    const mutation = vi.fn(() => new Response(null, { status: 204 }));
    const { refresh } = setup(mutation);
    fireEvent.click(await screen.findByRole("button", { name: /メイン → デビット/ }));
    click("削除");
    click("やめる");
    expect(mutation).not.toHaveBeenCalled();
    click("削除");
    click("削除する");
    expect(await screen.findByText("支出 1 件・途中補充 0 件")).toBeDefined();
    expect(refresh).toHaveBeenCalledOnce();
    expect(mutation).toHaveBeenCalledWith(
      expect.stringMatching(/top-ups\/3$/),
      expect.objectContaining({ method: "DELETE" }),
    );
  });
  it("途中補充の入力を切替・失敗後にも保持し、再送成功で閉じる", async () => {
    const mutation = vi
      .fn()
      .mockImplementationOnce(() =>
        Response.json(
          { error: { type: "AboveTotalLimit", scope: "cycle_top_ups" } },
          { status: 422 },
        ),
      )
      .mockImplementation(() => Response.json(topUp, { status: 201 }));
    const { refresh } = setup(mutation);
    await screen.findByText("支出 1 件・途中補充 1 件");
    click("記録");
    click("途中補充");
    expect(screen.getByLabelText("発生日").getAttribute("value")).toBe(dashboard.today);
    change("金額", "0");
    click("補充を記録する");
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(mutation).not.toHaveBeenCalled();
    change("金額", "１，２００円");
    change("メモ（任意）", "補充メモ");
    click("支出");
    click("途中補充");
    click("補充を記録する");
    expect(await screen.findByText(/途中補充の合計が上限/)).toBeDefined();
    expect(screen.getByLabelText("メモ（任意）").getAttribute("value")).toBe("補充メモ");
    click("補充を記録する");
    expect(await screen.findByText("途中補充を記録しました")).toBeDefined();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(refresh).toHaveBeenCalledOnce();
    expect(mutation).toHaveBeenLastCalledWith(
      expect.stringMatching(/top-ups$/),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ amount: 1200, occurredOn: dashboard.today, memo: "補充メモ" }),
      }),
    );
  });
  it("補充の編集で日付の許容範囲を表示し、通信不能時は再読込後に入力へ戻れる", async () => {
    const mutation = vi
      .fn()
      .mockImplementationOnce(() =>
        Response.json(
          {
            error: {
              type: "OccurredOnOutOfRange",
              earliest: "2026-12-01",
              latest: dashboard.today,
            },
          },
          { status: 422 },
        ),
      )
      .mockImplementationOnce(() => Response.error())
      .mockImplementation(() => Response.json({ ...topUp, memo: "再入力" }));
    setup(mutation);
    fireEvent.click(await screen.findByRole("button", { name: /メイン → デビット/ }));
    change("メモ（任意）", "再入力");
    click("保存");
    expect(await screen.findByText(/12月1日.*12月10日/)).toBeDefined();
    click("保存");
    expect(await screen.findByText(/サーバーとやりとりできません/)).toBeDefined();
    click("もう一度読み込む");
    expect(screen.getByLabelText("メモ（任意）").getAttribute("value")).toBe("再入力");
    click("保存");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mutation).toHaveBeenLastCalledWith(
      expect.stringMatching(/top-ups\/3$/),
      expect.objectContaining({ body: '{"memo":"再入力"}' }),
    );
  });
});
