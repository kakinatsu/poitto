// API の定義（docs/generated/api/）を、ルートの宣言から生成して照合する（docs/generated/README.md）。
// 生成物とコードが食い違うと落ちる。CI（CI=true）では、ファイルがないときも落ちる。
// 手元で作り直すとき：npx vitest run --project integration test/scenarios/api-docs.test.ts -u
import { createMarkdownFromOpenApi } from "@scalar/openapi-to-markdown";
import { generateSpecs } from "hono-openapi";
import { describe, expect, it } from "vitest";
import { specOptions } from "../../src/api/openapi";
import { createKey } from "./access-token";
import { buildApp } from "./app";

const outputDir = "../../docs/generated/api";

const buildSpec = async () => {
  const { app } = buildApp(await createKey("api-docs"), null);
  const spec = await generateSpecs(app, specOptions);
  return { app, spec };
};

describe("API の定義の生成物", () => {
  it("OpenAPI が docs/generated/api/openapi.json と一致する", async () => {
    const { spec } = await buildSpec();
    await expect(`${JSON.stringify(spec, null, 2)}\n`).toMatchFileSnapshot(
      `${outputDir}/openapi.json`,
    );
  });

  it("Markdown が docs/generated/api/README.md と一致する", async () => {
    const { spec } = await buildSpec();
    // linked にすると、日付などを含む例を生成しない。例が入ると、日が変わるたびに生成物が変わる
    const markdown = await createMarkdownFromOpenApi(JSON.stringify(spec), {
      schemaReferences: { mode: "linked" },
    });
    await expect(markdown).toMatchFileSnapshot(`${outputDir}/README.md`);
  });

  it("すべてのルートが生成物に出る（documented の付け忘れを落とす）", async () => {
    const { app, spec } = await buildSpec();
    const toOpenApiPath = (path: string) => path.replace(/:(\w+)/g, "{$1}");
    const routes = app.routes
      .filter((route) => route.method !== "ALL")
      .map((route) => `${route.method} ${toOpenApiPath(route.path)}`);
    const documentedRoutes = Object.entries(spec.paths).flatMap(([path, item]) =>
      Object.keys(item ?? {}).map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect(routes.length).toBeGreaterThan(0);
    expect(new Set(documentedRoutes)).toEqual(new Set(routes));
  });
});
