import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGeneralSettings } from "./use-general-settings";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const sampleSettings = {
  payday: 25,
  reminderOffsetDays: 3,
  defaultSalary: 250_000,
  variableBudget: 50_000,
  dailyCapAmount: 1000,
  pushEnabled: true,
  externalPaymentLabel: "Suica",
  shortcutDefaultCategoryId: 1,
  sweepRule: { kind: "ratio" as const, label: "返済先", ratioBp: 1250 },
};

const sampleCategories = [
  {
    id: 1,
    name: "食費",
    defaultPaymentKind: "debit" as const,
    cycleLimit: null,
    countsTowardDailyCap: true,
    archived: false,
  },
  {
    id: 2,
    name: "旧カテゴリ",
    defaultPaymentKind: "debit" as const,
    cycleLimit: null,
    countsTowardDailyCap: false,
    archived: true,
  },
];

describe("useGeneralSettings（基本設定・配分ルールの状態管理）", () => {
  it("設定と非アーカイブカテゴリを読み込み、pushEnabled を保持して比率・固定額の変換と保存を行う", async () => {
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settings") && init?.method === "PUT") {
        return Promise.resolve(Response.json(JSON.parse(String(init.body))));
      }
      if (url.endsWith("/api/settings")) {
        return Promise.resolve(Response.json(sampleSettings));
      }
      return Promise.resolve(Response.json({ categories: sampleCategories }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() =>
      useGeneralSettings({ onAppStateChanged, onNotSetUp: () => Promise.resolve() }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.activeCategories).toEqual([{ id: 1, name: "食費" }]);
    expect(result.current.sweepRatioText).toBe("12.5");
    expect(result.current.pushEnabled).toBe(true);

    // 各種入力検証エラー（オフセット 28・固定額 0・比率 100.01）
    act(() => result.current.setReminderOffsetDaysText("28"));
    act(() => result.current.setSweepRuleKind("fixed"));
    act(() => result.current.setSweepLabel("奨学金"));
    act(() => result.current.setSweepFixedAmountText("0"));
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.reminderOffsetDaysError).toContain("0〜27");
    expect(result.current.sweepFixedAmountError).toContain("1 円以上");

    act(() => result.current.setSweepRuleKind("ratio"));
    act(() => result.current.setSweepRatioText("100.01"));
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.sweepRatioError).toContain("0〜100");

    // 正常値に直して保存（1 日キャップ空欄 = null、比率 33.33% = 3333bp）
    act(() => result.current.setReminderOffsetDaysText("5日後"));
    act(() => result.current.setDailyCapAmountText(""));
    act(() => result.current.setSweepRatioText("33.33%"));
    act(() => result.current.setShortcutDefaultCategoryId(null));
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });

    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(putCall?.[1]?.body))).toEqual({
      payday: 25,
      reminderOffsetDays: 5,
      defaultSalary: 250_000,
      variableBudget: 50_000,
      dailyCapAmount: null,
      pushEnabled: true,
      externalPaymentLabel: "Suica",
      shortcutDefaultCategoryId: null,
      sweepRule: { kind: "ratio", label: "奨学金", ratioBp: 3333 },
    });
    expect(onAppStateChanged).toHaveBeenCalledTimes(1);
    expect(result.current.savedNotice).toBe("基本設定を保存しました");
  });

  it("CategoryArchived・InvalidRequest・NotSetUp・通信不可を正しく分類する", async () => {
    let putMode: "archived" | "invalid" | "not_set_up" | "offline" = "archived";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settings") && init?.method === "PUT") {
          if (putMode === "archived") {
            return Promise.resolve(
              Response.json({ error: { type: "CategoryArchived" } }, { status: 422 }),
            );
          }
          if (putMode === "invalid") {
            return Promise.resolve(
              Response.json({ error: { type: "InvalidRequest", issues: [] } }, { status: 400 }),
            );
          }
          if (putMode === "not_set_up") {
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          }
          return Promise.reject(new Error("offline"));
        }
        if (url.endsWith("/api/settings")) {
          return Promise.resolve(Response.json(sampleSettings));
        }
        return Promise.resolve(Response.json({ categories: sampleCategories }));
      }),
    );

    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() =>
      useGeneralSettings({
        onAppStateChanged: () => Promise.resolve(),
        onNotSetUp,
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerReload).toBe(true);

    putMode = "invalid";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("入力の形が正しくありません");

    putMode = "offline";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.unavailableOverlay).toContain("サーバーとやりとりできませんでした");

    putMode = "not_set_up";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(onNotSetUp).toHaveBeenCalledTimes(1);
  });
});
