import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordsScreen } from "./records-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const dashboard = {
  cycleId: 1,
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  boxes: [
    {
      kind: "period" as const,
      budgetBoxId: 2,
      name: "それ以外",
      cycleAmount: 50_000,
      weekAllowance: 12_000,
      weekRemaining: 12_000,
      cycleRemaining: 10_000,
    },
  ],
  settlementDue: false,
};
const categories = [
  { id: 1, name: "旧カテゴリ", archived: true, budgetBoxId: 2 },
  { id: 2, name: "食費", archived: false, budgetBoxId: 2 },
];
const expense = {
  id: 30,
  amount: 890,
  pointsUsed: 0,
  memo: "保存済み",
  categoryId: 1,
  createdAt: "2026-12-10T09:00:00.000Z",
  source: "shortcut" as const,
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
    if (url.endsWith("/expenses")) return Response.json({ expenses: removed ? [] : [expense] });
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
  it("同日の登録時刻降順、保存済みのアーカイブ名・SC、カテゴリだけの変更を確認する", async () => {
    const mutation = vi.fn(() => Response.json({ ...expense, categoryId: 2 }));
    const { refresh } = setup(mutation);
    await screen.findByText("支出 1 件");
    const rows = within(screen.getByRole("main")).getAllByRole("button");
    expect(rows[0]?.textContent).toContain("旧カテゴリSC");
    click(/旧カテゴリ/);
    expect(screen.getByRole("button", { name: "保存" }).hasAttribute("disabled")).toBe(true);
    click("食費");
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
                { ...expense, id: 1, createdAt: "2026-12-10T21:00:00.000Z" },
              ],
            });
      return Response.json({ categories });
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
    await screen.findByText("支出 2 件");
    const rows = within(screen.getByRole("main")).getAllByRole("button");
    expect(rows[0]?.textContent).toContain("旧カテゴリ");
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
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    change("金額", "1201");
    click("保存");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/setup"));
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("削除をやめれば通信せず、確定した支出だけを削除して一覧を更新する", async () => {
    const mutation = vi.fn(() => new Response(null, { status: 204 }));
    const { refresh } = setup(mutation);
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    click("削除");
    click("やめる");
    expect(mutation).not.toHaveBeenCalled();
    click("削除");
    click("削除する");
    expect(await screen.findByText("支出 0 件")).toBeDefined();
    expect(refresh).toHaveBeenCalledOnce();
    expect(mutation).toHaveBeenCalledWith(
      expect.stringMatching(/expenses\/30$/),
      expect.objectContaining({ method: "DELETE" }),
    );
  });
  it("編集で日付の許容範囲を表示し、通信不能時は再読込後に入力へ戻れる", async () => {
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
      .mockImplementation(() => Response.json({ ...expense, memo: "再入力" }));
    setup(mutation);
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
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
      expect.stringMatching(/expenses\/30$/),
      expect.objectContaining({ body: '{"memo":"再入力"}' }),
    );
  });
});
