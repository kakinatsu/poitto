import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PushDevice } from "../state/notifications/push-device";
import { NotificationSettingsScreen } from "./notification-settings-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

// ダミーの値。実在する購読・鍵ではない
const subscription = {
  endpoint: "https://push.example.com/send/abc",
  keys: { p256dh: "BNcR-_dummyKey0123456789", auth: "dummyAuth_0123456789-_" },
};

const device: PushDevice = {
  support: () => "supported",
  permission: () => "default",
  currentSubscription: () => Promise.resolve(null),
  subscribe: () => Promise.resolve({ kind: "ok", subscription }),
  unsubscribe: () => Promise.resolve(),
};

describe("NotificationSettingsScreen（通知・PWA 設定の結合確認）", () => {
  it("読み込みに失敗したら再読み込みでき、オンにすると完了を知らせ、戻るで設定へ移る", async () => {
    let offline = true;
    let pushEnabled = false;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        if (offline) {
          offline = false;
          return Promise.reject(new Error("offline"));
        }
        const url = requestUrl(input);
        if (url.endsWith("/public-key")) {
          return Promise.resolve(Response.json({ publicKey: `B${"A".repeat(86)}` }));
        }
        if (url.endsWith("/api/push-subscriptions")) {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (init?.method === "PUT") {
          pushEnabled = JSON.parse(String(init.body)).pushEnabled;
        }
        return Promise.resolve(
          Response.json({
            payday: 25,
            reminderOffsetDays: 5,
            defaultSalary: 250_000,
            pushEnabled,
            shortcutDefaultCategoryId: null,
            sweepRule: { kind: "savings_only" },
          }),
        );
      }),
    );
    const onNavigate = vi.fn();
    render(
      <NotificationSettingsScreen
        onNavigate={onNavigate}
        onNotSetUp={() => Promise.resolve()}
        device={device}
      />,
    );
    expect(await screen.findByText(/サーバーとやりとりできませんでした/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    const toggle = await screen.findByRole("switch", { name: "精算のリマインダー通知" });
    expect(screen.getByText(/給料日の 5 日後/)).toBeDefined();
    fireEvent.click(toggle);
    expect(
      await screen.findByText("通知をオンにしました。精算の目安日の朝に届きます。"),
    ).toBeDefined();
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(pushEnabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(onNavigate).toHaveBeenCalledWith("/settings");
  });

  it("ログインが切れていたら回復画面を出す", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(Response.json({ error: { type: "Unauthorized" } }, { status: 401 })),
      ),
    );
    render(
      <NotificationSettingsScreen
        onNavigate={() => {}}
        onNotSetUp={() => Promise.resolve()}
        device={device}
      />,
    );
    expect(await screen.findByText(/ログインの期限が切れました/)).toBeDefined();
  });
});
