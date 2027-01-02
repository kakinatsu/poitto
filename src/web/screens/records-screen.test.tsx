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
      weekAllowanceChange: 0,
      weekRemaining: 12_000,
      cycleRemaining: 10_000,
      overflowReceived: 0,
      dailyGuide: 1_000,
    },
  ],
  fromSavingsTotal: 0,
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
  fromSavings: false,
  categoryId: 1,
  createdAt: "2026-12-10T09:00:00.000Z",
  source: "shortcut" as const,
  occurredOn: dashboard.today,
};

const makeDraft = (balances: unknown) => ({
  cycleId: 1,
  currentStep: 3,
  isFirstSettlement: false,
  samePayPeriod: false,
  step1: {
    salary: 250_000,
    defaultSalary: 250_000,
    extraIncome: 0,
    extraIncomeMemo: null,
  },
  step2: {
    lines: [],
    previousActuals: [],
    occasionalHints: [],
    renewalReminders: [],
  },
  step3: {
    balances,
    stale: false,
    cardsChanged: false,
    activeCards: [],
    recentCharges: [],
  },
  nextVariableBudget: 50_000,
  sweepRule: { kind: "savings_only" },
  preview: { kind: "not_ready", errors: [{ type: "BalancesMissing" }] },
});

const setup = ({
  mutation = () => Response.error(),
  draftResponse = () =>
    Response.json({ error: { type: "NotFound", resource: "settlement_draft" } }, { status: 404 }),
  initialExpenses = [expense],
}: {
  mutation?: (url: string, init: RequestInit) => Response;
  draftResponse?: () => Response;
  initialExpenses?: readonly (typeof expense)[];
} = {}) => {
  let removed = false;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (init?.method && init.method !== "GET") {
      const response = mutation(url, init);
      if (response.status === 204) removed = true;
      return response;
    }
    if (url.endsWith("/expenses"))
      return Response.json({ expenses: removed ? [] : initialExpenses });
    if (url.endsWith("/settlement/draft")) return draftResponse();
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
  it("同日の登録時刻・ID 降順、ポイント表示、値段を保ったポイントの変更と全額ポイント払いを確認する", async () => {
    const mutation = vi.fn(() =>
      Response.json({ ...expense, id: 31, categoryId: 2, pointsUsed: 300 }),
    );
    const { refresh } = setup({
      mutation,
      initialExpenses: [
        { ...expense, id: 30, pointsUsed: 0 },
        { ...expense, id: 31, pointsUsed: 200, memo: "ポイント併用" },
      ],
    });
    await screen.findByText("支出 2 件");
    const rows = within(screen.getByRole("main")).getAllByRole("button");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("ポイント 200");
    expect(rows[1]?.textContent).not.toContain("ポイント");

    if (rows[0] !== undefined) {
      fireEvent.click(rows[0]);
    }
    expect(screen.queryByText(/精算中です。変更すると/)).toBeNull();
    expect(screen.getByRole("button", { name: "保存" }).hasAttribute("disabled")).toBe(true);

    // 金額の欄は値段（支出額 890 円＋200 ポイント）。ポイントを変えると、支払額はアプリが引き直す
    expect(screen.getByLabelText("金額").getAttribute("value")).toBe("1090");
    expect(screen.getByText("支払額 890円")).toBeDefined();
    change("使ったポイント（任意）", "300");
    expect(screen.getByText("支払額 790円")).toBeDefined();
    click("保存");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(mutation).toHaveBeenCalledWith(
      expect.stringMatching(/expenses\/31$/),
      expect.objectContaining({ method: "PATCH", body: '{"amount":790,"pointsUsed":300}' }),
    );

    // 値段 890 円に 890 ポイントの全額ポイント払いを許し、値段を超えるポイントは拒む
    const rowsAfter = within(screen.getByRole("main")).getAllByRole("button");
    if (rowsAfter[1] !== undefined) {
      fireEvent.click(rowsAfter[1]);
    }
    change("使ったポイント（任意）", "891");
    click("保存");
    expect(await screen.findByText("ポイントは金額以下にしてください。")).toBeDefined();

    change("使ったポイント（任意）", "890");
    click("保存");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(mutation).toHaveBeenLastCalledWith(
      expect.stringMatching(/expenses\/30$/),
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ amount: 0, pointsUsed: 890 }),
      }),
    );
  });

  it.each([
    {
      label: "メモ（任意）",
      value: "書き換えたメモ",
      saved: { memo: "書き換えたメモ" },
      shown: "書き換えたメモ",
    },
    { label: "金額", value: "1234", saved: { amount: 1_234 }, shown: "1,234円" },
    {
      label: "発生日",
      value: "2026-12-09",
      saved: { occurredOn: "2026-12-09" },
      shown: "12月9日(水)",
    },
  ])(
    "$label だけの修正を、保存した直後の一覧に表示する",
    async ({ label, value, saved, shown }) => {
      const stored = { ...expense };
      setup({
        initialExpenses: [stored],
        mutation: () => Response.json(Object.assign(stored, saved)),
      });
      fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
      change(label, value);
      click("保存");
      expect(await within(screen.getByRole("main")).findByText(shown)).toBeDefined();
    },
  );

  it("貯金から出すスイッチを切り替えて保存すると PATCH に fromSavings を送り、一覧にバッジを出す", async () => {
    const stored = { ...expense };
    const mutation = vi.fn(() => Response.json(Object.assign(stored, { fromSavings: true })));
    setup({ initialExpenses: [stored], mutation });
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    expect(screen.queryByText("精算で貯金口座から戻します")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "貯金から出す" }));
    expect(screen.getByText("精算で貯金口座から戻します")).toBeDefined();
    click("保存");
    expect(await within(screen.getByRole("main")).findByText("貯金から")).toBeDefined();
    expect(mutation).toHaveBeenCalledWith(
      expect.stringMatching(/expenses\/30$/),
      expect.objectContaining({ method: "PATCH", body: '{"fromSavings":true}' }),
    );
  });

  it("精算の Step 3 済み下書きがあるときだけ編集シートに注意を表示する", async () => {
    setup({
      draftResponse: () =>
        Response.json(
          makeDraft({
            main: 100_000,
            debit: 20_000,
            suica: 0,
            paypay: 0,
            cash: 0,
            cards: [],
          }),
        ),
    });
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    expect(screen.getByText("精算中です。変更すると、残高を写し直す必要があります")).toBeDefined();

    cleanup();
    setup({
      draftResponse: () => Response.json(makeDraft(null)),
    });
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    expect(screen.queryByText("精算中です。変更すると、残高を写し直す必要があります")).toBeNull();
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
      if (url.endsWith("/settlement/draft")) {
        return Response.json(
          { error: { type: "NotFound", resource: "settlement_draft" } },
          { status: 404 },
        );
      }
      return Response.json({ categories });
    });
    const toStatement = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <RecordsScreen
          dashboard={dashboard}
          refreshApp={async () => {}}
          onNavigate={toStatement}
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
    fireEvent.click(screen.getByRole("button", { name: "Markdown 出力" }));
    expect(toStatement).toHaveBeenCalledWith("/statement");
  });

  it("保存時の未セットアップ応答では最新状態を取得してセットアップへ遷移する", async () => {
    const { refresh, navigate } = setup({
      mutation: () => Response.json({ error: { type: "NotSetUp" } }, { status: 409 }),
    });
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    change("金額", "1201");
    click("保存");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/setup"));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("ポイントを使った記録のメモだけを直すと、金額とポイントは送らない", async () => {
    const mutation = vi.fn(() => Response.json({ ...expense, pointsUsed: 200, memo: "直した" }));
    setup({ mutation, initialExpenses: [{ ...expense, pointsUsed: 200 }] });
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    change("メモ（任意）", "直した");
    click("保存");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mutation).toHaveBeenCalledWith(
      expect.stringMatching(/expenses\/30$/),
      expect.objectContaining({ method: "PATCH", body: '{"memo":"直した"}' }),
    );
  });

  it("削除をやめれば通信せず、確定した支出だけを削除して一覧を更新する", async () => {
    const mutation = vi.fn(() => new Response(null, { status: 204 }));
    const { refresh } = setup({ mutation });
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

  it("編集で NothingSpent・日付範囲・合計上限を表示し、通信不能時は再読込後に入力へ戻れる", async () => {
    const mutation = vi
      .fn()
      .mockImplementationOnce(() =>
        Response.json({ error: { type: "NothingSpent" } }, { status: 422 }),
      )
      .mockImplementationOnce(() =>
        Response.json(
          { error: { type: "AboveTotalLimit", scope: "cycle_expenses" } },
          { status: 422 },
        ),
      )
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
    setup({ mutation });
    fireEvent.click(await screen.findByRole("button", { name: /旧カテゴリ/ }));
    change("メモ（任意）", "再入力");
    click("保存");
    expect(
      await screen.findByText("支出額とポイントの合計は 1 円以上にしてください。"),
    ).toBeDefined();

    click("保存");
    expect(await screen.findByText(/上限（1兆円）/)).toBeDefined();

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
