// check-assertion-exempt-files.mjs の判定を確かめる。
// 使い方：node .github/scripts/check-assertion-exempt-files.test.mjs（終了コード 0 = すべて期待どおり）

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  diffManifest,
  exemptFiles,
  exemptIncludeGroups,
  parseManifest,
  renderManifest,
} from "./check-assertion-exempt-files.mjs";

const config = {
  overrides: [
    { includes: ["src/**"], linter: { rules: { nursery: { noUnsafeTypeAssertion: "error" } } } },
    {
      includes: ["src/domain/money/**", "src/domain/ids.ts", "!**/*.test.ts"],
      linter: { rules: { nursery: { noUnsafeTypeAssertion: "off" } } },
    },
    {
      includes: ["src/extra/**"],
      linter: { rules: { nursery: { noUnsafeTypeAssertion: { level: "off" } } } },
    },
  ],
};

test("noUnsafeTypeAssertion を切った overrides だけを拾う（文字列と level の両方の書き方）", () => {
  assert.deepEqual(exemptIncludeGroups(config), [
    ["src/domain/money/**", "src/domain/ids.ts", "!**/*.test.ts"],
    ["src/extra/**"],
  ]);
});

test("免除の範囲のファイルだけを、テストを除いて選ぶ", () => {
  const paths = [
    "src/domain/money/yen.ts",
    "src/domain/money/yen.test.ts",
    "src/domain/money/calc.ts",
    "src/domain/ids.ts",
    "src/domain/settlement/net.ts",
    "src/extra/a.ts",
  ];
  assert.deepEqual(exemptFiles(paths, exemptIncludeGroups(config)), [
    "src/domain/ids.ts",
    "src/domain/money/calc.ts",
    "src/domain/money/yen.ts",
    "src/extra/a.ts",
  ]);
});

test("書いた一覧を読み戻せる", () => {
  const h = "a".repeat(64);
  const text = renderManifest([{ path: "src/domain/ids.ts", hash: h }]);
  assert.deepEqual([...parseManifest(text)], [["src/domain/ids.ts", h]]);
});

test("形の違う行は読まずに失敗する", () => {
  assert.throws(() => parseManifest("xyz  src/domain/ids.ts\n"));
});

test("増えた・変わった・消えたファイルを報告し、同じものは報告しない", () => {
  const a = "a".repeat(64);
  const b = "b".repeat(64);
  const expected = new Map([
    ["same.ts", a],
    ["changed.ts", a],
    ["removed.ts", a],
  ]);
  const actual = new Map([
    ["same.ts", a],
    ["changed.ts", b],
    ["added.ts", a],
  ]);
  assert.deepEqual(diffManifest(expected, actual), [
    { path: "added.ts", kind: "added" },
    { path: "changed.ts", kind: "changed" },
    { path: "removed.ts", kind: "removed" },
  ]);
});
