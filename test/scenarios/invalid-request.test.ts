// 検証の失敗の 400 の本文（domain-design §8 の InvalidRequest）。
// 本文・パス・クエリのどれで失敗しても、issues の path はキーと配列の位置を並べた配列になる。
// 検証のしくみを差し替えても、この形が変わらないことを確かめる
import { describe, expect, it } from "vitest";
import { useFreshDatabase } from "../integration/deps";
import { accessToken, createKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

const invalid = (...paths: readonly (readonly (string | number)[])[]) => ({
  status: 400,
  body: {
    error: {
      type: "InvalidRequest",
      issues: paths.map((path) => ({ path, message: expect.any(String) })),
    },
  },
});

describe("検証の失敗の 400", () => {
  it("本文の入れ子の項目は、キーと配列の位置を並べた path になる", async () => {
    const key = await createKey("k1");
    const call = caller(buildApp(key).app, await accessToken(key));
    const response = await call("PUT", "/api/categories", {
      categories: [{ id: null, name: "", budgetBoxId: 1, archived: false }],
    });
    expect(response).toEqual(invalid(["categories", 0, "name"]));
  });

  it("知らないキーは、そのキーを含む位置の path になる", async () => {
    const key = await createKey("k1");
    const call = caller(buildApp(key).app, await accessToken(key));
    const response = await call("POST", "/api/expenses", {
      amount: 100,
      categoryId: 1,
      paymentKind: "cash",
    });
    expect(response).toEqual(invalid([]));
  });

  it("パスとクエリの値も、キーの path になる", async () => {
    const key = await createKey("k1");
    const call = caller(buildApp(key).app, await accessToken(key));
    expect(await call("DELETE", "/api/expenses/abc")).toEqual(invalid(["id"]));
    expect(await call("GET", "/api/statement?cycleId=0")).toEqual(invalid(["cycleId"]));
  });
});
