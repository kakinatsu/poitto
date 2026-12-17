// Biome の設定が、coding-guide §6.1 の禁止を本当に検出するかを確かめる。
//
// 違反するコードと違反しないコードを一時フォルダの決まったパスに置き、biome lint を当てる。
// 違反するコードで期待した診断が出ない、または違反しないコードで診断が出たら失敗する。
// Biome の nursery ルールは更新で挙動が変わりうるため（coding-guide §6.1）、設定と同じく CI で毎回確かめる。
//
// 使い方：node .github/scripts/check-lint-rules.mjs
// 終了コード：0 = すべて期待どおり、1 = 期待と違うものがある、2 = 検査できなかった

import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

const EXT = "import してよい外部ライブラリ";
const LAYER = "import してよい層";

// expect: 出るべき診断（カテゴリかメッセージの一部）。空の配列なら、診断が 1 つも出ないこと
const cases = [
  // 層ごとの外部ライブラリ（ホワイトリスト）
  {
    path: "src/domain/a/ok.ts",
    code: `import { Result } from "better-result";\nimport { x } from "../b/x";\nexport const y = [Result, x];\n`,
    expect: [],
  },
  {
    path: "src/domain/a/zod.ts",
    code: `import { z } from "zod";\nexport const y = z;\n`,
    expect: [EXT],
  },
  {
    path: "src/domain/a/scoped.ts",
    code: `import { buildPushPayload } from "@block65/webcrypto-web-push";\nexport const y = buildPushPayload;\n`,
    expect: [EXT],
  },
  {
    path: "src/domain/a/node.ts",
    code: `import { randomUUID } from "node:crypto";\nexport const y = randomUUID;\n`,
    expect: [EXT],
  },
  {
    path: "src/domain/a/cf.ts",
    code: `import { env } from "cloudflare:workers";\nexport const y = env;\n`,
    expect: [EXT],
  },
  {
    path: "src/domain/a/vitest.ts",
    code: `import { it } from "vitest";\nexport const y = it;\n`,
    expect: [EXT],
  },
  {
    path: "src/domain/a/ok.test.ts",
    code: `import fc from "fast-check";\nimport { expect, it } from "vitest";\nit("x", () => { expect(fc).toBeDefined(); });\n`,
    expect: [],
  },
  {
    path: "src/contract/ok.ts",
    code: `import { z } from "zod";\nexport const y = z;\n`,
    expect: [],
  },
  {
    path: "src/api/ok.ts",
    code: `import { Hono } from "hono";\nimport { validator } from "hono-openapi";\nimport { x } from "../usecase/x";\nimport { y } from "../contract/y";\nexport const z = [validator, Hono, x, y];\n`,
    expect: [],
  },
  // 層の依存の向き
  {
    path: "src/domain/a/db.ts",
    code: `import { x } from "../../db/client";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/usecase/ok.ts",
    code: `import { x } from "../domain/a/x";\nexport const y = x;\n`,
    expect: [],
  },
  {
    path: "src/usecase/db.ts",
    code: `import { x } from "../db/client";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/db/ok.ts",
    code: `import type { X } from "../usecase/ports";\nexport type Y = X;\n`,
    expect: [],
  },
  {
    path: "src/db/usecase.ts",
    code: `import { x } from "../usecase/settlement/complete";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/runtime/usecase.ts",
    code: `import { x } from "../usecase/settlement/complete";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/contract/domain.ts",
    code: `import { x } from "../domain/a/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/api/db.ts",
    code: `import { x } from "../db/client";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  // web の基本フォールバックとフォルダごとの依存の向き（coding-guide §2.3・§2.5）
  {
    path: "src/web/zod.ts",
    code: `import { z } from "zod";\nexport const y = z;\n`,
    expect: [EXT],
  },
  {
    path: "src/web/api.ts",
    code: `import { app } from "../api/app";\nexport const y = app;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/domain.ts",
    code: `import { x } from "../domain/a/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  // web/state
  {
    path: "src/web/state/ok.ts",
    code: `import { hc } from "hono/client";\nimport { useState } from "react";\nimport useSWR from "swr";\nimport type { AppType } from "../../api/app-type";\nimport { x } from "../../contract/x";\nimport { y } from "../format/y";\nexport type T = AppType;\nexport const z = [hc, useState, useSWR, x, y];\n`,
    expect: [],
  },
  {
    path: "src/web/state/bad-wouter.ts",
    code: `import { useLocation } from "wouter";\nexport const y = useLocation;\n`,
    expect: [EXT],
  },
  {
    path: "src/web/state/bad-ui.ts",
    code: `import { x } from "../ui/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/state/bad-screens.ts",
    code: `import { x } from "../screens/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/state/bad-domain.ts",
    code: `import { x } from "../../domain/a/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/state/bad-db.ts",
    code: `import { x } from "../../db/client";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/state/bad-api.ts",
    code: `import { x } from "../../api/app";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/state/bad-css.ts",
    code: `import "../theme.css";\nexport const y = 1;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/state/ok.test.ts",
    code: `import { renderHook } from "@testing-library/react";\nimport { useState } from "react";\nimport { SWRConfig } from "swr";\nimport { expect, it } from "vitest";\nit("x", () => {\n  expect([renderHook, useState, SWRConfig]).toBeDefined();\n});\n`,
    expect: [],
  },
  // web/format
  {
    path: "src/web/format/ok.ts",
    code: `import { x } from "./other";\nexport const y = x;\n`,
    expect: [],
  },
  {
    path: "src/web/format/bad-react.ts",
    code: `import { useState } from "react";\nexport const y = useState;\n`,
    expect: [EXT],
  },
  {
    path: "src/web/format/bad-state.ts",
    code: `import { x } from "../state/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/format/ok.test.ts",
    code: `import fc from "fast-check";\nimport { expect, it } from "vitest";\nit("x", () => {\n  expect(fc).toBeDefined();\n});\n`,
    expect: [],
  },
  // web/ui
  {
    path: "src/web/ui/ok.tsx",
    code: `import { useState } from "react";\nimport { x } from "../format/x";\nexport const Ok = () => {\n  const [v] = useState(0);\n  return (\n    <div className="bg-primary whitespace-nowrap data-open:bg-primary">\n      <a href="#top">{String([v, x])}テスト</a>\n    </div>\n  );\n};\n`,
    expect: [],
  },
  {
    path: "src/web/ui/bad-hono.ts",
    code: `import { hc } from "hono/client";\nexport const y = hc;\n`,
    expect: [EXT],
  },
  {
    path: "src/web/ui/bad-swr.ts",
    code: `import useSWR from "swr";\nexport const y = useSWR;\n`,
    expect: [EXT],
  },
  {
    path: "src/web/ui/bad-state.ts",
    code: `import { x } from "../state/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/ui/bad-screens.ts",
    code: `import { x } from "../screens/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/ui/bad-contract.ts",
    code: `import { x } from "../../contract/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/ui/bad-app-type.ts",
    code: `import type { AppType } from "../../api/app-type";\nexport type Y = AppType;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/ui/bad-domain.ts",
    code: `import { x } from "../../domain/a/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/ui/ok.test.tsx",
    code: `import { render } from "@testing-library/react";\nimport { useState } from "react";\nimport { expect, it } from "vitest";\nit("x", () => {\n  expect([render, useState]).toBeDefined();\n});\n`,
    expect: [],
  },
  // web/screens
  {
    path: "src/web/screens/ok.tsx",
    code: `import { useState } from "react";\nimport { a } from "../state/a";\nimport { Card } from "../ui/card";\nexport const Ok = () => {\n  const [v] = useState(a);\n  return (\n    <Card>\n      <Card.Body value={v} />\n    </Card>\n  );\n};\n`,
    expect: [],
  },
  {
    path: "src/web/screens/bad-wouter.tsx",
    code: `import { useLocation } from "wouter";\nexport const y = useLocation;\n`,
    expect: [EXT],
  },
  {
    path: "src/web/screens/bad-swr.tsx",
    code: `import useSWR from "swr";\nexport const y = useSWR;\n`,
    expect: [EXT],
  },
  {
    path: "src/web/screens/bad-format.tsx",
    code: `import { x } from "../format/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/screens/bad-contract.tsx",
    code: `import { x } from "../../contract/x";\nexport const y = x;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/screens/bad-app-type.tsx",
    code: `import type { AppType } from "../../api/app-type";\nexport type Y = AppType;\n`,
    expect: [LAYER],
  },
  {
    path: "src/web/screens/ok.test.tsx",
    code: `import { render } from "@testing-library/react";\nimport { SWRConfig } from "swr";\nimport { expect, it } from "vitest";\nit("x", () => {\n  expect([render, SWRConfig]).toBeDefined();\n});\n`,
    expect: [],
  },
  // app.tsx・main.tsx
  {
    path: "src/web/app.tsx",
    code: `import useSWR from "swr";\nimport { x } from "./ui/parts";\nexport const App = () => (\n  <div className="p-2">\n    {String(useSWR)}\n    {String(x)}\n  </div>\n);\n`,
    expect: [EXT, LAYER, "screens に HTML の要素", "screens に見た目を書かない"],
  },
  {
    path: "src/web/app.test.tsx",
    code: `import { render } from "@testing-library/react";\nimport { SWRConfig } from "swr";\nimport { expect, it } from "vitest";\nimport { Router } from "wouter";\nimport { App } from "./app";\nit("x", () => {\n  expect([render, SWRConfig, Router, App]).toBeDefined();\n});\n`,
    expect: [],
  },
  {
    path: "src/web/main.tsx",
    code: `import { useLocation } from "wouter";\nimport { x } from "./screens/root-screen";\nexport const m = () => (\n  <span className="p-2">\n    {String(useLocation)}\n    {String(x)}\n  </span>\n);\n`,
    expect: [EXT, LAYER, "screens に HTML の要素", "screens に見た目を書かない"],
  },
  // web の GritQL（JSX 禁止・HTML/className 禁止・生の値/style 禁止）
  {
    path: "src/web/state/jsx.tsx",
    code: `export const a = () => <div>a</div>;\nexport const b = () => <br />;\nexport const c = () => <>a</>;\n`,
    expect: ["state に JSX を書かない", "state に JSX を書かない", "state に JSX を書かない"],
  },
  {
    path: "src/web/screens/bad-html.tsx",
    code: `import { Card } from "../ui/card";\nexport const X = () => (\n  <>\n    <div className="p-2">a</div>\n    <br />\n    <Card style={{}} />\n  </>\n);\n`,
    expect: [
      "screens に HTML の要素",
      "screens に見た目を書かない",
      "screens に HTML の要素",
      "screens に見た目を書かない",
      "style を書かず",
    ],
  },
  {
    path: "src/web/ui/bad-design.tsx",
    code: `export const X = ({ x }: { readonly x: string }) => (\n  <div style={{}} className="bg-[#ff0000]">\n    <span className={\`text-[13px] \${x}\`}>\n      {["#fff", "bg-red-500", "text-white", "fill-black/50", "[mask-type:luminance]", "rgba(0,0,0,0.5)", "hsla(0,0%,0%,0.5)", "oklch(0.5 0.1 250)"].join(" ")}\n    </span>\n  </div>\n);\n`,
    expect: [
      "style を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
      "生の値を書かず",
    ],
  },
  // web の制限グローバル
  {
    path: "src/web/format/date.ts",
    code: `export const a = new Date(Date.UTC(2026, 0, 1)).getUTCDay();\n`,
    expect: [],
  },
  {
    path: "src/web/format/bad-date.ts",
    code: `export const a = Date.UTC(2026, 0, 1);\n`,
    expect: ["noRestrictedGlobals"],
  },
  {
    path: "src/web/state/bad-date.ts",
    code: `export const a = Date.UTC(2026, 0, 1);\n`,
    expect: ["noRestrictedGlobals"],
  },
  {
    path: "src/web/screens/bad-date.tsx",
    code: `export const a = Date.UTC(2026, 0, 1);\n`,
    expect: ["noRestrictedGlobals"],
  },
  {
    path: "src/web/ui/bad-globals.tsx",
    code: `export const a = Date.UTC(2026, 0, 1);\nexport const b = () => fetch("/");\nexport const c = () => window.location;\nexport const d = () => localStorage.getItem("k");\n`,
    expect: [
      "noRestrictedGlobals",
      "noRestrictedGlobals",
      "noRestrictedGlobals",
      "noRestrictedGlobals",
    ],
  },
  {
    path: "src/api/worker.ts",
    code: `import w from "../worker";\nexport const y = w;\n`,
    expect: [LAYER],
  },
  {
    path: "src/worker.ts",
    code: `import { x } from "./contract/x";\nexport default { x };\n`,
    expect: ["worker.ts は contract と web を import しない"],
  },
  // domain・usecase の禁止（GritQL）
  {
    path: "src/domain/a/throw.ts",
    code: `export const f = (): never => {\n  throw new Error("x");\n};\n`,
    expect: ["throw せず"],
  },
  {
    path: "src/api/throw.ts",
    code: `export const f = (): never => {\n  throw new Error("x");\n};\n`,
    expect: [],
  },
  {
    path: "src/usecase/unwrap.ts",
    code: `import { Result } from "better-result";\nconst r = Result.ok(1);\nexport const a = r.unwrap();\nexport const b = r.unwrap("m");\nexport const c = Result.unwrap(r, "m");\n`,
    expect: ["unwrap せず", "unwrap せず", "unwrap せず"],
  },
  {
    path: "src/domain/a/let.ts",
    code: `export const f = (xs: readonly number[]): number => {\n  let s = 0;\n  for (let i = 0; i < xs.length; i += 1) {\n    s += i;\n  }\n  return s;\n};\n`,
    expect: ["let を使わない", "let を使わない"],
  },
  { path: "src/domain/a/letter.ts", code: `export const letter = "a";\n`, expect: [] },
  {
    path: "src/domain/a/mutate.ts",
    code: `export const f = (xs: number[], o: { a?: number }): void => {\n  xs.push(1, 2);\n  xs.sort();\n  xs.reverse();\n  xs.splice(0, 1);\n  delete o.a;\n};\n`,
    expect: [
      "配列を書き換えない",
      "配列を書き換えない",
      "配列を書き換えない",
      "配列を書き換えない",
      "delete しない",
    ],
  },
  {
    path: "src/domain/a/mutate.test.ts",
    code: `import { expect, it } from "vitest";\nit("x", () => {\n  let xs = [2, 1];\n  xs.sort((a, b) => a - b);\n  xs = [];\n  expect(xs).toEqual([]);\n});\n`,
    expect: [],
  },
  // switch
  {
    path: "src/api/default.ts",
    code: `type K = "a" | "b";\nexport const f = (k: K): number => {\n  switch (k) {\n    case "a":\n      return 1;\n    default:\n      return 2;\n  }\n};\n`,
    expect: ["default を書かず", "useExhaustiveSwitchCases"],
  },
  {
    path: "src/api/exhaustive.ts",
    code: `type K = "a" | "b";\nexport const f = (k: K): number => {\n  switch (k) {\n    case "a":\n      return 1;\n    case "b":\n      return 2;\n  }\n};\n`,
    expect: [],
  },
  {
    path: "src/api/missing.ts",
    code: `type K = "a" | "b";\nexport const f = (k: K): number => {\n  switch (k) {\n    case "a":\n      return 1;\n  }\n  return 0;\n};\n`,
    expect: ["useExhaustiveSwitchCases"],
  },
  // Promise の放置
  {
    path: "src/api/floating.ts",
    code: `const g = async (): Promise<number> => 1;\nexport const f = (): void => {\n  g();\n};\n`,
    expect: ["noFloatingPromises"],
  },
  // 継承
  {
    path: "src/api/extends.ts",
    code: `class A {}\nexport class B extends A {}\n`,
    expect: ["class を継承しない"],
  },
  {
    path: "test/extends.ts",
    code: `export const B = class extends Object {};\n`,
    expect: ["class を継承しない"],
  },
  {
    path: "src/api/interface.ts",
    code: `interface A {\n  readonly a: number;\n}\nexport interface B extends A {\n  readonly b: number;\n}\n`,
    expect: [],
  },
  // 現在時刻・乱数
  {
    path: "src/api/now.ts",
    code: `export const a = Date.now();\nexport const b = new Date();\nexport const c = Math.random();\nexport const d = new Date(0);\n`,
    expect: ["現在時刻は", "現在時刻は", "乱数は"],
  },
  { path: "test/now.ts", code: `export const a = Date.now();\n`, expect: ["現在時刻は"] },
  {
    path: "src/runtime/clock.ts",
    code: `export const now = (): number => Date.now();\n`,
    expect: [],
  },
  // グローバル
  {
    path: "src/domain/a/globals.ts",
    code: `export const a = Date.UTC(2026, 0, 1);\nexport const b = crypto.randomUUID();\nexport const c = globalThis;\nexport const d = Date.now;\n`,
    expect: [
      "noRestrictedGlobals",
      "noRestrictedGlobals",
      "noRestrictedGlobals",
      "noRestrictedGlobals",
    ],
  },
  {
    path: "src/domain/calendar/plain-date.ts",
    code: `export const a = Date.UTC(2026, 0, 1);\nexport const b = crypto.randomUUID();\n`,
    expect: ["noRestrictedGlobals"],
  },
  // 型アサーション
  {
    path: "src/domain/a/as.ts",
    code: `export const f = (x: unknown): number => x as number;\nexport const k = ["a"] as const;\n`,
    expect: ["noUnsafeTypeAssertion"],
  },
  {
    path: "src/domain/money/yen.ts",
    code: `export const f = (x: unknown): number => x as number;\n`,
    expect: [],
  },
  {
    path: "src/api/as.ts",
    code: `export const f = (x: unknown): number => x as number;\n`,
    expect: ["noUnsafeTypeAssertion"],
  },
  // any・非 null アサーション
  {
    path: "src/api/any.ts",
    code: `export const f = (x: any): number => x;\nexport const g = (x: number | null): number => x!;\n`,
    expect: ["noExplicitAny", "noNonNullAssertion"],
  },
  // class のフィールドの readonly
  {
    path: "src/domain/a/fields.ts",
    code: `export class A {\n  a = 1;\n  readonly b = 2;\n}\n`,
    expect: ["useReadonlyClassProperties"],
  },
  // default export・バレルファイル・ファイル名・enum
  { path: "src/api/default-export.ts", code: `export default 1;\n`, expect: ["noDefaultExport"] },
  { path: "src/api/index.ts", code: `export * from "./ok";\n`, expect: ["noReExportAll"] },
  {
    path: "src/api/barrel/index.ts",
    code: `export { x } from "../ok";\n`,
    expect: ["noBarrelFile"],
  },
  {
    path: "src/api/camelCase.ts",
    code: `export const x = 1;\n`,
    expect: ["useFilenamingConvention"],
  },
  { path: "src/api/enum.ts", code: `export enum E {\n  A = 0,\n}\n`, expect: ["noEnum"] },
];

const work = mkdtempSync(join(tmpdir(), "poitto-lint-rules-"));
let failed = false;
try {
  const cssFiles = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "--", "src/web"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter((path) => path.endsWith(".css"));
  if (
    cssFiles.length === 1 &&
    cssFiles[0] === "src/web/theme.css" &&
    existsSync(join(root, "src/web/theme.css"))
  ) {
    console.log("OK src/web の CSS は src/web/theme.css のみ");
  } else {
    failed = true;
    console.log(
      `NG src/web の CSS は src/web/theme.css だけにしてください（実際：${cssFiles.join(", ") || "なし"}）`,
    );
  }
  for (const f of ["biome.json", "tsconfig.json", "package.json"])
    cpSync(join(root, f), join(work, f));
  cpSync(join(root, "biome-plugins"), join(work, "biome-plugins"), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(work, "node_modules"), "dir");
  for (const c of cases) {
    mkdirSync(dirname(join(work, c.path)), { recursive: true });
    writeFileSync(join(work, c.path), c.code);
  }

  let out;
  try {
    out = execFileSync(
      join(root, "node_modules/.bin/biome"),
      [
        "lint",
        "--vcs-enabled=false",
        "--reporter=json",
        "--max-diagnostics=none",
        "--colors=off",
        ...cases.map((c) => c.path),
      ],
      {
        cwd: work,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        maxBuffer: 64 * 1024 * 1024,
      },
    );
  } catch (e) {
    // 診断があると終了コードは 1 になる。出力が JSON なら検査を続ける
    out = e.stdout;
  }
  const report = JSON.parse(out);

  for (const c of cases) {
    const labels = report.diagnostics
      .filter((d) => d.location?.path === c.path)
      .map(
        (d) =>
          `${d.category} ${typeof d.message === "string" ? d.message : JSON.stringify(d.message)} ${d.description ?? ""}`,
      );
    const missing = [];
    const remaining = [...labels];
    for (const want of c.expect) {
      const i = remaining.findIndex((l) => l.includes(want));
      if (i === -1) missing.push(want);
      else remaining.splice(i, 1);
    }
    const unexpected = c.expect.length === 0 ? labels : [];
    if (missing.length > 0 || unexpected.length > 0) {
      failed = true;
      console.log(`NG ${c.path}`);
      for (const m of missing) console.log(`   期待した診断が出ない：${m}`);
      for (const u of unexpected) console.log(`   出てはいけない診断：${u}`);
      if (missing.length > 0) for (const l of labels) console.log(`   実際の診断：${l}`);
    } else {
      console.log(`OK ${c.path}`);
    }
  }
} catch (e) {
  console.error(`検査できませんでした：${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 2;
} finally {
  rmSync(work, { recursive: true, force: true });
}
if (process.exitCode !== 2 && failed) process.exitCode = 1;
