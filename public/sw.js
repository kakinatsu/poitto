// Service Worker（要件 §5.8、ui-design §6.8 の 6）。精算のリマインダー通知を表示するためだけに使う。
// 画面やデータのキャッシュはしない（オフラインでは使えないままにする）。
// サーバーが送る本文は JSON の { title, body }（src/runtime/push-sender.ts）

const DEFAULT_TITLE = "ぽいっとすいーぷ";

/** プッシュの本文を読む。JSON として読めなければ、既定の題だけで知らせる */
const readPayload = (data) => {
  if (data === null) {
    return { title: DEFAULT_TITLE, body: "" };
  }
  try {
    const parsed = data.json();
    return {
      title: typeof parsed.title === "string" ? parsed.title : DEFAULT_TITLE,
      body: typeof parsed.body === "string" ? parsed.body : "",
    };
  } catch {
    return { title: DEFAULT_TITLE, body: data.text() };
  }
};

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  const { title, body } = readPayload(event.data);
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "poitto-reminder",
    }),
  );
});

// 通知を押したら、開いている画面があれば前に出し、なければ精算の画面を開く
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const opened = windows.find((client) => new URL(client.url).origin === self.location.origin);
      return opened === undefined ? self.clients.openWindow("/settlements") : opened.focus();
    }),
  );
});
