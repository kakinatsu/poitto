import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdateRecurringCostsRequest } from "../../../contract/recurring-cost";
import { useRecurringCosts } from "./use-recurring-costs";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const TODAY = "2026-12-10";

const sampleCosts = [
  {
    id: 1,
    name: "家賃",
    costGroup: "living" as const,
    chargeDay: 25,
    archived: false,
    kind: "fixed" as const,
    amount: 80_000,
  },
  {
    id: 2,
    name: "年払いクラウド",
    costGroup: "subscription" as const,
    chargeDay: 25,
    archived: false,
    kind: "annual_reserve" as const,
    chargeAmount: 5000,
    intervalMonths: 12,
    renewalMonth: 11,
    renewalYear: null,
    installment: 417,
    nextChargeMonth: { year: 2027, month: 11 },
    nextChargeDate: "2027-11-25",
  },
  {
    id: 3,
    name: "電気代",
    costGroup: "living" as const,
    chargeDay: 25,
    archived: false,
    kind: "variable" as const,
    referenceAmount: 6000,
  },
  {
    id: 4,
    name: "旧サブスク",
    costGroup: "subscription" as const,
    chargeDay: 25,
    archived: true,
    kind: "occasional" as const,
    referenceAmount: null,
  },
];

describe("useRecurringCosts（定期支出マスタの状態管理）", () => {
  it("一覧を読み込み、4 種類の追加・検証・間隔/金額/予定変更時のリセット・並び替え・アーカイブ/復元・保存を行う", async () => {
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/recurring-costs") && init?.method === "PUT") {
        return Promise.resolve(
          Response.json({
            today: TODAY,
            recurringCosts: [
              sampleCosts[1],
              {
                id: 5,
                name: "水道代",
                costGroup: "other",
                chargeDay: 25,
                archived: false,
                kind: "occasional",
                referenceAmount: null,
              },
              {
                id: 6,
                name: "あ".repeat(50),
                costGroup: "debt_minimum",
                chargeDay: 25,
                archived: false,
                kind: "annual_reserve",
                chargeAmount: 12_000,
                intervalMonths: 5,
                renewalMonth: 4,
                renewalYear: 2027,
                installment: 2400,
                nextChargeMonth: { year: 2027, month: 4 },
                nextChargeDate: "2027-04-25",
              },
              { ...sampleCosts[0], archived: true },
              sampleCosts[3],
            ],
          }),
        );
      }
      return Promise.resolve(Response.json({ today: TODAY, recurringCosts: sampleCosts }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();

    const { result } = renderHook(() =>
      useRecurringCosts({ onNotSetUp: () => Promise.resolve(), onSaved }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.todayYear).toBe(2026);
    expect(result.current.activeItems).toHaveLength(3);
    expect(result.current.archivedItems).toHaveLength(1);
    expect(result.current.dirty).toBe(false);

    // 初期値はサーバーが返した nextChargeMonth（2027年11月）
    expect(result.current.activeItems[1]?.renewalYear).toBe(2027);
    expect(result.current.activeItems[1]?.renewalMonth).toBe(11);
    expect(result.current.activeItems[1]?.nextChargeDate).toBe("2027-11-25");

    // 項目名と引き落とし日だけ変更しても金額・間隔を変えなければ installment を維持、引き落とし日変更で nextChargeDate はリセット
    act(() => result.current.openEdit("existing-2"));
    act(() => result.current.setEditorName("年払いクラウド改"));
    act(() => result.current.setEditorChargeDayText("27日"));
    act(() => expect(result.current.applyEditor()).toBe(true));
    expect(result.current.activeItems[1]?.installment).toBe(417);
    expect(result.current.activeItems[1]?.nextChargeDate).toBeNull();
    expect(result.current.activeItems[1]?.chargeDay).toBe(27);

    // 間隔を変更すると installment と nextChargeDate をリセット
    act(() => result.current.openEdit("existing-2"));
    act(() => result.current.setEditorIntervalPreset(6));
    act(() => expect(result.current.applyEditor()).toBe(true));
    expect(result.current.activeItems[1]?.intervalMonths).toBe(6);
    expect(result.current.activeItems[1]?.installment).toBeNull();
    expect(result.current.activeItems[1]?.nextChargeDate).toBeNull();

    // 金額を変更しても installment を未計算に戻す
    act(() => result.current.openEdit("existing-2"));
    act(() => result.current.setEditorIntervalPreset(12));
    act(() => result.current.setEditorChargeAmountText("6000"));
    act(() => expect(result.current.applyEditor()).toBe(true));
    expect(result.current.activeItems[1]?.chargeAmount).toBe(6000);
    expect(result.current.activeItems[1]?.installment).toBeNull();

    // 追加検証：51 文字拒否・1 回の額 0 円拒否・任意間隔 1/61 拒否・引き落とし日未入力/範囲外拒否
    act(() => result.current.openAdd());
    expect(result.current.editor?.renewalYear).toBe(2026);
    expect(result.current.editor?.renewalMonth).toBe(12);
    act(() => result.current.setEditorName("あ".repeat(51)));
    act(() => result.current.setEditorKind("annual_reserve"));
    act(() => result.current.setEditorChargeAmountText("0"));
    act(() => result.current.setEditorIntervalPreset("custom"));
    act(() => result.current.setEditorCustomIntervalText("1"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("1〜50 文字");
    expect(result.current.editor?.chargeAmountError).toContain("1 円以上");
    expect(result.current.editor?.intervalMonthsError).toContain("2〜60");
    expect(result.current.editor?.chargeDayError).toContain("1〜31");

    act(() => result.current.setEditorCustomIntervalText("61"));
    act(() => result.current.setEditorChargeDayText("0"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.intervalMonthsError).toContain("2〜60");
    expect(result.current.editor?.chargeDayError).toContain("1〜31");

    act(() => result.current.setEditorChargeDayText("32"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.chargeDayError).toContain("1〜31");

    // 不定期（目安なし）と 50 文字の 5 か月ごとまとめ払い積立を追加
    act(() => result.current.setEditorKind("occasional"));
    act(() => result.current.setEditorName("水道代"));
    act(() => result.current.setEditorCostGroup("other"));
    act(() => result.current.setEditorChargeDayText("２７"));
    act(() => result.current.setEditorReferenceAmountText(""));
    act(() => expect(result.current.applyEditor()).toBe(true));

    act(() => result.current.openAdd());
    act(() => result.current.setEditorName("あ".repeat(50)));
    act(() => result.current.setEditorCostGroup("debt_minimum"));
    act(() => result.current.setEditorChargeDayText("15"));
    act(() => result.current.setEditorKind("annual_reserve"));
    act(() => result.current.setEditorChargeAmountText("12,000"));
    act(() => result.current.setEditorIntervalPreset("custom"));
    act(() => result.current.setEditorCustomIntervalText("5か月ごと"));
    act(() => result.current.setEditorRenewalYear(2027));
    act(() => result.current.setEditorRenewalMonth(4));
    act(() => expect(result.current.applyEditor()).toBe(true));

    // 未保存項目を追加してすぐ削除すると archivedItems には入らない
    act(() => result.current.openAdd());
    act(() => result.current.setEditorName("一時項目"));
    act(() => result.current.setEditorChargeDayText("10"));
    act(() => result.current.setEditorAmountText("1000"));
    act(() => expect(result.current.applyEditor()).toBe(true));
    const tempKey = result.current.activeItems[5]?.key ?? "";
    act(() => result.current.archiveItem(tempKey));
    expect(result.current.activeItems).toHaveLength(5);
    expect(result.current.archivedItems).toHaveLength(1);

    // 並び替えと既存項目のアーカイブ
    act(() => result.current.moveUp("existing-2"));
    expect(result.current.activeItems[0]?.id).toBe(2);
    act(() => result.current.archiveItem("existing-1"));
    act(() => result.current.archiveItem("existing-3"));
    act(() => result.current.restoreItem("existing-3"));

    // 保存時は既存の未変更アーカイブ（id=4）を送らない
    await act(async () => {
      const ok = await result.current.save();
      expect(ok).toBe(true);
    });
    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    const sent = UpdateRecurringCostsRequest.parse(JSON.parse(String(putCall?.[1]?.body)));
    expect(sent.recurringCosts.some((item) => item.id === 4)).toBe(false);
    expect(sent.recurringCosts.find((item) => item.id === 1)?.archived).toBe(true);
    expect(sent.recurringCosts.find((item) => item.id === 2)?.chargeDay).toBe(27);
    expect(sent.recurringCosts.find((item) => item.name === "水道代")?.chargeDay).toBe(27);
    expect(sent.recurringCosts.find((item) => item.name === "あ".repeat(50))).toMatchObject({
      kind: "annual_reserve",
      chargeAmount: 12_000,
      intervalMonths: 5,
      renewalYear: 2027,
      renewalMonth: 4,
      chargeDay: 15,
    });
    expect(result.current.dirty).toBe(false);
    expect(result.current.savedNotice).toBe("定期支出を保存しました");
    expect(onSaved).toHaveBeenCalledTimes(1);

    // 任意間隔（5か月ごと）を編集で開いたときもカスタム入力に 5 が入る
    act(() => result.current.openEdit("existing-6"));
    expect(result.current.editor?.intervalPreset).toBe("custom");
    expect(result.current.editor?.customIntervalText).toBe("5");
    expect(result.current.editor?.originalNextChargeDate).toBe("2027-04-25");
  });

  it("AboveTotalLimit・409 競合・NotSetUp・通信不可・未保存破棄ダイアログを正しく扱う", async () => {
    let putMode: "limit" | "conflict" | "not_set_up" | "offline" = "limit";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          if (putMode === "limit") {
            return Promise.resolve(
              Response.json(
                { error: { type: "AboveTotalLimit", scope: "master" } },
                { status: 422 },
              ),
            );
          }
          if (putMode === "conflict") {
            return Promise.resolve(
              Response.json({ error: { type: "RecurringCostsChanged" } }, { status: 409 }),
            );
          }
          if (putMode === "not_set_up") {
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          }
          return Promise.reject(new Error("offline"));
        }
        return Promise.resolve(Response.json({ today: TODAY, recurringCosts: sampleCosts }));
      }),
    );

    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useRecurringCosts({ onNotSetUp }));
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    act(() => result.current.moveDown("existing-1"));
    expect(result.current.dirty).toBe(true);

    // 未保存破棄ダイアログ
    const onExit = vi.fn();
    act(() => result.current.requestExit(onExit));
    expect(result.current.discardConfirmOpen).toBe(true);
    act(() => result.current.cancelDiscard());
    expect(onExit).not.toHaveBeenCalled();
    act(() => result.current.requestExit(onExit));
    act(() => result.current.confirmDiscard());
    expect(onExit).toHaveBeenCalledTimes(1);

    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("上限（1兆円）");
    expect(result.current.bannerReload).toBe(false);

    putMode = "conflict";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("古くなっています");
    expect(result.current.bannerReload).toBe(true);

    putMode = "offline";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.unavailableOverlay).toContain("サーバーとやりとりできませんでした");
    act(() => result.current.retryFromUnavailable());
    expect(result.current.unavailableOverlay).toBeNull();

    putMode = "not_set_up";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(onNotSetUp).toHaveBeenCalledTimes(1);
  });

  it("初回読込で NotSetUp なら onNotSetUp を呼び、通信失敗なら unavailable になる", async () => {
    let failMode: "not_set_up" | "unauthorized" = "not_set_up";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        failMode === "not_set_up"
          ? Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }))
          : Promise.resolve(Response.json({ error: { type: "Unauthorized" } }, { status: 401 })),
      ),
    );
    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useRecurringCosts({ onNotSetUp }));
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledTimes(1));

    failMode = "unauthorized";
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.phase).toBe("unavailable"));
    expect(result.current.loadError).toContain("ログインの期限");
  });
});
