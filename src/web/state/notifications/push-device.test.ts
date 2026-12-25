import { describe, expect, it } from "vitest";
import { decodeBase64url } from "./push-device";

describe("decodeBase64url（applicationServerKey に渡すバイト列）", () => {
  it("base64url の - と _ を読み、= の埋め草がなくても読む", () => {
    // 0xfb 0xff 0xbf は base64 で "+/+/"、base64url で "-_-_" になる
    expect(Array.from(decodeBase64url("-_-_"))).toEqual([0xfb, 0xff, 0xbf]);
    expect(Array.from(decodeBase64url("AQ"))).toEqual([1]);
    expect(Array.from(decodeBase64url("AQI"))).toEqual([1, 2]);
  });
  it("VAPID の公開鍵の長さ（87 文字）は 65 バイトになる", () => {
    expect(decodeBase64url(`B${"A".repeat(86)}`).length).toBe(65);
  });
});
