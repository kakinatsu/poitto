import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeviceSubscription, PushDevice, SubscribeResult } from "./push-device";
import { useNotificationSettings } from "./use-notification-settings";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

// ダミーの値。実在する購読・鍵ではない
const PUBLIC_KEY = `B${"A".repeat(86)}`;
const subscription: DeviceSubscription = {
  endpoint: "https://push.example.com/send/abc",
  keys: { p256dh: "BNcR-_dummyKey0123456789", auth: "dummyAuth_0123456789-_" },
};

const baseSettings = {
  payday: 25,
  reminderOffsetDays: 3,
  defaultSalary: 250_000,
  pushEnabled: false,
  shortcutDefaultCategoryId: 1,
  sweepRule: { kind: "fixed" as const, label: "返済先", amount: 10_000 },
};

type Call = { readonly method: string; readonly url: string; readonly body: unknown };

/** API の偽物。呼ばれた順に calls へ記録する */
const stubApi = ({
  settings = baseSettings,
  publicKey = PUBLIC_KEY,
  postResponse = () => new Response(null, { status: 204 }),
  putResponse = (body: unknown) => Response.json(body),
  settingsResponse = () => Response.json(settings),
}: {
  readonly settings?: typeof baseSettings;
  readonly publicKey?: string | null;
  readonly postResponse?: () => Response;
  readonly putResponse?: (body: unknown) => Response;
  readonly settingsResponse?: () => Response;
} = {}) => {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      const method = init?.method ?? "GET";
      const body = init?.body === undefined ? undefined : JSON.parse(String(init.body));
      calls.push({ method, url, body });
      if (url.endsWith("/api/push-subscriptions/public-key")) {
        return Promise.resolve(Response.json({ publicKey }));
      }
      if (url.endsWith("/api/push-subscriptions") && method === "POST") {
        return Promise.resolve(postResponse());
      }
      if (url.endsWith("/api/push-subscriptions") && method === "DELETE") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.endsWith("/api/settings") && method === "PUT") {
        return Promise.resolve(putResponse(body));
      }
      return Promise.resolve(settingsResponse());
    }),
  );
  return calls;
};

/** 端末の偽物。購読の有無と、subscribe の結果を決められる */
const fakeDevice = ({
  support = "supported",
  permission = "default",
  current = null,
  subscribeResult = { kind: "ok", subscription },
}: {
  readonly support?: ReturnType<PushDevice["support"]>;
  readonly permission?: ReturnType<PushDevice["permission"]>;
  readonly current?: DeviceSubscription | null;
  readonly subscribeResult?: SubscribeResult;
} = {}) => {
  let granted = permission;
  return {
    support: vi.fn(() => support),
    permission: vi.fn(() => granted),
    currentSubscription: vi.fn(() => Promise.resolve(current)),
    subscribe: vi.fn((_key: string) => {
      granted = subscribeResult.kind === "denied" ? "denied" : "granted";
      return Promise.resolve(subscribeResult);
    }),
    unsubscribe: vi.fn(() => Promise.resolve()),
  } satisfies PushDevice;
};

const mutations = (calls: readonly Call[]) =>
  calls
    .filter((c) => c.method !== "GET")
    .map((c) => `${c.method} ${new URL(c.url, "http://localhost").pathname}`);

describe("useNotificationSettings（通知・PWA 設定の状態管理）", () => {
  it("オンにすると、端末で購読し、購読を登録してから、ほかの設定を保ったまま pushEnabled を true で保存する", async () => {
    const calls = stubApi();
    const device = fakeDevice();
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.availability).toBe("available");
    expect(result.current.enabled).toBe(false);
    expect(result.current.enabledElsewhere).toBe(false);
    expect(result.current.reminderOffsetDays).toBe(3);

    act(() => result.current.toggle(true));
    expect(result.current.saving).toBe(true);
    await waitFor(() => expect(result.current.saving).toBe(false));

    expect(device.subscribe).toHaveBeenCalledWith(PUBLIC_KEY);
    expect(mutations(calls)).toEqual(["POST /api/push-subscriptions", "PUT /api/settings"]);
    expect(calls.find((c) => c.method === "POST")?.body).toEqual(subscription);
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({
      ...baseSettings,
      pushEnabled: true,
    });
    expect(result.current.enabled).toBe(true);
    expect(result.current.savedNotice).toBe("通知をオンにしました。精算の目安日の朝に届きます。");
    act(() => result.current.dismissSavedNotice());
    expect(result.current.savedNotice).toBeNull();
  });

  it("オフにすると、先に pushEnabled を false で保存して配信を止め、購読を削除してから端末の購読をやめる", async () => {
    const calls = stubApi({ settings: { ...baseSettings, pushEnabled: true } });
    const device = fakeDevice({ permission: "granted", current: subscription });
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.enabled).toBe(true);

    act(() => result.current.toggle(false));
    await waitFor(() => expect(result.current.savedNotice).toBe("通知をオフにしました。"));
    expect(mutations(calls)).toEqual(["PUT /api/settings", "DELETE /api/push-subscriptions"]);
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({
      ...baseSettings,
      pushEnabled: false,
    });
    expect(calls.find((c) => c.method === "DELETE")?.body).toEqual({
      endpoint: subscription.endpoint,
    });
    expect(device.unsubscribe).toHaveBeenCalledTimes(1);
    expect(result.current.enabled).toBe(false);
  });

  it("設定がオンでも、この端末が購読していなければスイッチはオフで、すべての端末で止められる", async () => {
    const calls = stubApi({ settings: { ...baseSettings, pushEnabled: true } });
    const device = fakeDevice();
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.enabled).toBe(false);
    expect(result.current.enabledElsewhere).toBe(true);

    act(() => result.current.turnOffEverywhere());
    await waitFor(() => expect(result.current.enabledElsewhere).toBe(false));
    expect(mutations(calls)).toEqual(["PUT /api/settings"]);
    expect(device.unsubscribe).not.toHaveBeenCalled();
  });

  it("設定がオンで、この端末が購読していないときにオンにすると、購読だけを登録する", async () => {
    const calls = stubApi({ settings: { ...baseSettings, pushEnabled: true } });
    const device = fakeDevice({ permission: "granted" });
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    act(() => result.current.toggle(true));
    await waitFor(() => expect(result.current.enabled).toBe(true));
    expect(mutations(calls)).toEqual(["POST /api/push-subscriptions"]);
  });

  it.each([
    ["needs_install", { support: "needs_install" as const }, PUBLIC_KEY],
    ["unsupported", { support: "unsupported" as const }, PUBLIC_KEY],
    ["denied", { permission: "denied" as const }, PUBLIC_KEY],
    ["no_server_key", {}, null],
  ])("押せない理由 %s を返す", async (expected, deviceOptions, publicKey) => {
    stubApi({ publicKey });
    const device = fakeDevice(deviceOptions);
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.availability).toBe(expected);
  });

  it("通知が許可されなければ、購読を登録せずに理由を出し、拒否された状態にする", async () => {
    const calls = stubApi();
    const device = fakeDevice({ subscribeResult: { kind: "denied" } });
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    act(() => result.current.toggle(true));
    await waitFor(() => expect(result.current.bannerError).toMatch(/許可されませんでした/));
    expect(mutations(calls)).toEqual([]);
    expect(result.current.availability).toBe("denied");
    expect(result.current.enabled).toBe(false);
  });

  it("端末での購読に失敗したら、再読み込みを促す", async () => {
    const calls = stubApi();
    const device = fakeDevice({ subscribeResult: { kind: "failed" } });
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    act(() => result.current.toggle(true));
    await waitFor(() => expect(result.current.bannerError).toMatch(/始められませんでした/));
    expect(mutations(calls)).toEqual([]);
  });

  it("http の宛先のように API が受け付けない購読は、送らずに端末の購読をやめる", async () => {
    const calls = stubApi();
    const device = fakeDevice({
      subscribeResult: {
        kind: "ok",
        subscription: { ...subscription, endpoint: "http://push.example.com/a" },
      },
    });
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    act(() => result.current.toggle(true));
    await waitFor(() => expect(result.current.bannerError).toMatch(/宛先は使えません/));
    expect(mutations(calls)).toEqual([]);
    expect(device.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("購読の登録が 400 なら端末の購読をやめてバナーを出し、500 なら回復画面にする", async () => {
    let status = 400;
    stubApi({
      postResponse: () =>
        Response.json(
          {
            error:
              status === 400 ? { type: "InvalidRequest", issues: [] } : { type: "InternalError" },
          },
          { status },
        ),
    });
    const device = fakeDevice();
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp: () => Promise.resolve(), device }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    act(() => result.current.toggle(true));
    await waitFor(() => expect(result.current.bannerError).not.toBeNull());
    expect(device.unsubscribe).toHaveBeenCalledTimes(1);
    expect(result.current.enabled).toBe(false);

    status = 500;
    act(() => result.current.toggle(true));
    await waitFor(() => expect(result.current.unavailableOverlay).toMatch(/サーバーで問題/));
    act(() => result.current.retryFromUnavailable());
    await waitFor(() => expect(result.current.unavailableOverlay).toBeNull());
  });

  it("設定の保存で NotSetUp が返ったら、セットアップへ移る", async () => {
    stubApi({
      putResponse: () => Response.json({ error: { type: "NotSetUp" } }, { status: 409 }),
    });
    const onNotSetUp = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp, device: fakeDevice() }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    act(() => result.current.toggle(true));
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledTimes(1));
    expect(result.current.enabled).toBe(false);
  });

  it("読み込みで NotSetUp ならセットアップへ移り、通信できなければ読み込み失敗にする", async () => {
    stubApi({
      settingsResponse: () => Response.json({ error: { type: "NotSetUp" } }, { status: 409 }),
    });
    const onNotSetUp = vi.fn(() => Promise.resolve());
    const first = renderHook(() => useNotificationSettings({ onNotSetUp, device: fakeDevice() }));
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledTimes(1));
    first.unmount();

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => Promise.reject(new Error("offline"))),
    );
    const { result } = renderHook(() =>
      useNotificationSettings({ onNotSetUp, device: fakeDevice() }),
    );
    await waitFor(() => expect(result.current.phase).toBe("unavailable"));
    expect(result.current.loadError).toMatch(/サーバーとやりとりできませんでした/);
  });
});
