// この端末（ブラウザ）の Web Push の購読を扱う（要件 §5.8、ui-design §6.8 の 6）。
// ブラウザの API（Service Worker・Push API・Notification）に触るのはこのファイルだけにし、
// フックのテストでは同じ形の偽物に差し替える

/** この端末で通知を購読できるか */
export type DeviceSupport =
  /** 購読できる */
  | "supported"
  /** iPhone・iPad の Safari で、ホーム画面に追加していない。追加した後なら購読できる */
  | "needs_install"
  /** このブラウザは Web Push に対応していない */
  | "unsupported";

/** 通知の許可の状態（Notification.permission と同じ値） */
export type DevicePermission = "default" | "granted" | "denied";

/** 購読の中身。PushSubscription.toJSON() のうち、API に送る部分 */
export type DeviceSubscription = {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
};

export type SubscribeResult =
  | { readonly kind: "ok"; readonly subscription: DeviceSubscription }
  /** 通知の許可を求めたが、許可されなかった */
  | { readonly kind: "denied" }
  /** Service Worker の登録か、プッシュサービスへの購読に失敗した */
  | { readonly kind: "failed" };

export type PushDevice = {
  readonly support: () => DeviceSupport;
  readonly permission: () => DevicePermission;
  /** この端末の今の購読。購読していなければ null */
  readonly currentSubscription: () => Promise<DeviceSubscription | null>;
  /** 通知の許可を求め、Service Worker を登録し、公開鍵で購読する */
  readonly subscribe: (publicKey: string) => Promise<SubscribeResult>;
  /** この端末の購読をやめる。購読していなければ何もしない */
  readonly unsubscribe: () => Promise<void>;
};

/** Service Worker のファイル。public/sw.js をビルドで dist の直下に置く。scope は / になる */
const SERVICE_WORKER_URL = "/sw.js";

/** base64url の文字列をバイト列にする（applicationServerKey に渡す形） */
export const decodeBase64url = (text: string): Uint8Array<ArrayBuffer> => {
  const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

const sameBytes = (a: ArrayBuffer | null, b: Uint8Array): boolean => {
  if (a === null || a.byteLength !== b.byteLength) {
    return false;
  }
  const view = new Uint8Array(a);
  return view.every((byte, i) => byte === b[i]);
};

const toDeviceSubscription = (subscription: PushSubscription): DeviceSubscription | null => {
  const json = subscription.toJSON();
  const { p256dh, auth } = json.keys ?? {};
  return json.endpoint === undefined || p256dh === undefined || auth === undefined
    ? null
    : { endpoint: json.endpoint, keys: { p256dh, auth } };
};

/** iPhone・iPad か。iPadOS の Safari は Mac と同じ UA を名乗るので、タッチ点の数でも見分ける */
const isAppleMobile = (): boolean =>
  /iPhone|iPad|iPod/u.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** ホーム画面に追加したアプリとして開いているか */
const isStandalone = (): boolean =>
  window.matchMedia("(display-mode: standalone)").matches ||
  ("standalone" in navigator && navigator.standalone === true);

const hasPushApi = (): boolean =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const existingRegistration = async (): Promise<ServiceWorkerRegistration | undefined> =>
  "serviceWorker" in navigator ? navigator.serviceWorker.getRegistration("/") : undefined;

/** 本物のブラウザの API を使う実装 */
export const browserPushDevice: PushDevice = {
  support: () => {
    if (isAppleMobile() && !isStandalone()) {
      return "needs_install";
    }
    return hasPushApi() ? "supported" : "unsupported";
  },
  permission: () => ("Notification" in window ? Notification.permission : "default"),
  currentSubscription: async () => {
    const registration = await existingRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    return subscription === undefined || subscription === null
      ? null
      : toDeviceSubscription(subscription);
  },
  subscribe: async (publicKey) => {
    // iPhone では、許可を求める呼び出しをタップの直後に行う必要がある。ほかの await より先に呼ぶ
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return { kind: "denied" };
    }
    try {
      await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/" });
      const registration = await navigator.serviceWorker.ready;
      const key = decodeBase64url(publicKey);
      const existing = await registration.pushManager.getSubscription();
      // 鍵が作り直されていたら、古い鍵の購読には届かないので、購読し直す
      if (existing !== null && !sameBytes(existing.options.applicationServerKey, key)) {
        await existing.unsubscribe();
      }
      const subscription =
        existing !== null && sameBytes(existing.options.applicationServerKey, key)
          ? existing
          : await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: key,
            });
      const device = toDeviceSubscription(subscription);
      return device === null ? { kind: "failed" } : { kind: "ok", subscription: device };
    } catch {
      return { kind: "failed" };
    }
  },
  unsubscribe: async () => {
    const registration = await existingRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  },
};
