import { expect, it, vi } from "vitest";
import { pushSender } from "../../../src/runtime/push-sender";

it("RFC 8291 Appendix A の公開テスト値で暗号化し、ローカルで要求を捕捉する", async () => {
  const sender = pushSender({
    VAPID_SUBJECT: "mailto:test@example.invalid",
    VAPID_PUBLIC_KEY:
      "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  });
  const capture = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", capture);
  try {
    expect(
      await sender(
        {
          endpoint: "https://push.example.invalid/sub",
          keys: {
            p256dh:
              "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
            auth: "BTBZMqHH6r4Tts7J_aSIgg",
          },
        },
        "テスト",
      ),
    ).toBe("sent");
    const request = capture.mock.calls.at(0)?.[1];
    expect(new Headers(request?.headers).get("content-encoding")).toBe("aes128gcm");
    expect(new Headers(request?.headers).get("authorization")).toMatch(/^vapid /i);
    expect(await new Response(request?.body).arrayBuffer()).toHaveProperty("byteLength", 4096);
  } finally {
    vi.unstubAllGlobals();
  }
});
