// 型アサーション（`as`）を許すファイルの中身を、フィンガープリント（SHA-256）で固定する（coding-guide §4.1・§6.1）。
//
// biome.json は、Branded Type を作るファイルに限って noUnsafeTypeAssertion を切っている。
// このファイルの中では、検査をせずに `as` するだけの関数を足しても lint は通る。
// たとえば「安全な整数に収まる」ことを型で保証していた関数の入力を広げ、保証をコメント頼みにできる。
// そこで、対象のファイルの追加・変更・削除をすべて、フィンガープリントの一覧（assertion-exempt-files.sha256）の更新として表に出す。
// 一覧は .github/scripts/ にあるので、更新した PR は AGENTS.md §5.2 により、別のセッションのレビューを受ける。
//
// 対象のファイルは、biome.json の overrides のうち noUnsafeTypeAssertion を "off" にしたものの includes で決める。
// 免除の範囲を広げると、広げた先のファイルも自動で対象になる。
//
// 使い方：
//   node .github/scripts/check-assertion-exempt-files.mjs           # 一覧と照合する
//   node .github/scripts/check-assertion-exempt-files.mjs --update  # 一覧を書き直す
// 終了コード：0 = 一致、1 = 食い違いあり、2 = 検査できなかった

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, matchesGlob, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RULE = "noUnsafeTypeAssertion";
const MANIFEST_NAME = "assertion-exempt-files.sha256";

const HEADER = `# 型アサーション（as）を許すファイルのフィンガープリント（check-assertion-exempt-files.mjs が作る）
#
# この一覧を変えた PR は、AGENTS.md §5.2 により別のセッションのレビューを受ける。
# レビューでは、対象のファイルの差分を見て、次を確かめる。
#   - 新しい・変えた as の直前に、型が表す性質（安全な整数・範囲・符号など）を確かめる検査があるか。
#     検査がない as は、計算の結果が必ずその性質を満たすことを、入力の型だけから言えるか
#     （例：安全な整数を 0 から引いた値は安全な整数）。コメントや呼び出し側の事情に頼っていないか。
#   - 既存の関数の入力の型を広げて、出力の型の保証を崩していないか（例：BoundedYen だけを受けていた関数が、より広い型を受ける）。
# 更新：node .github/scripts/check-assertion-exempt-files.mjs --update
`;

/** biome.json から、noUnsafeTypeAssertion を切っている includes の一覧を取り出す */
export const exemptIncludeGroups = (biomeConfig) =>
  (biomeConfig.overrides ?? [])
    .filter((o) => {
      const v = o.linter?.rules?.nursery?.[RULE];
      const level = typeof v === "object" && v !== null ? v.level : v;
      return level === "off";
    })
    .map((o) => o.includes ?? []);

/** Biome の includes（「!」で始まるものは除外）に、パスが当たるか */
export const matchesIncludes = (path, includes) => {
  const positives = includes.filter((g) => !g.startsWith("!"));
  const negatives = includes.filter((g) => g.startsWith("!")).map((g) => g.slice(1));
  return (
    positives.some((g) => matchesGlob(path, g)) && !negatives.some((g) => matchesGlob(path, g))
  );
};

/** 対象のファイルの一覧（並べ替え済み） */
export const exemptFiles = (paths, groups) =>
  paths.filter((p) => groups.some((includes) => matchesIncludes(p, includes))).toSorted();

/** フィンガープリントの一覧の本文 */
export const renderManifest = (entries) =>
  `${HEADER}${entries.map(({ path, hash }) => `${hash}  ${path}`).join("\n")}\n`;

/** フィンガープリントの一覧を読む（# の行と空行は飛ばす） */
export const parseManifest = (text) =>
  new Map(
    text
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "" && !l.startsWith("#"))
      .map((l) => {
        const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(l);
        if (m === null) {
          throw new Error(`フィンガープリントの一覧の行の形が違います：${l}`);
        }
        return [m[2], m[1]];
      }),
  );

/** 期待（一覧）と実際を比べ、食い違いを返す */
export const diffManifest = (expected, actual) => {
  const problems = [];
  for (const [path, hash] of actual) {
    if (!expected.has(path)) {
      problems.push({ path, kind: "added" });
    } else if (expected.get(path) !== hash) {
      problems.push({ path, kind: "changed" });
    }
  }
  for (const path of expected.keys()) {
    if (!actual.has(path)) {
      problems.push({ path, kind: "removed" });
    }
  }
  return problems.toSorted((a, b) => a.path.localeCompare(b.path));
};

const KIND_TEXT = {
  added: "as を許すファイルが増えた",
  changed: "as を許すファイルの中身が変わった",
  removed: "as を許すファイルが消えた",
};

// 改行は LF にそろえてから計算する。Windows の手元（core.autocrlf）と CI でフィンガープリントが変わらないようにするため
const sha256 = (text) => createHash("sha256").update(text.replaceAll("\r\n", "\n")).digest("hex");

const main = () => {
  const root = resolve(import.meta.dirname, "../..");
  const manifestPath = join(import.meta.dirname, MANIFEST_NAME);
  const update = process.argv.includes("--update");

  const groups = exemptIncludeGroups(JSON.parse(readFileSync(join(root, "biome.json"), "utf8")));
  if (groups.length === 0) {
    console.error(
      `検査できませんでした：biome.json に ${RULE} を切る overrides が見つかりません。`,
    );
    return 2;
  }
  // 作業ツリーにあるファイル（未追跡を含む、.gitignore は除く）
  const tracked = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\0")
    .filter((p) => p !== "");
  const actual = new Map(
    exemptFiles(tracked, groups).map((p) => [p, sha256(readFileSync(join(root, p), "utf8"))]),
  );

  if (update) {
    writeFileSync(
      manifestPath,
      renderManifest([...actual].map(([path, hash]) => ({ path, hash }))),
    );
    console.log(`${MANIFEST_NAME} を書き直しました（${actual.size} ファイル）。`);
    return 0;
  }

  const problems = diffManifest(parseManifest(readFileSync(manifestPath, "utf8")), actual);
  if (problems.length === 0) {
    console.log(`as を許す ${actual.size} ファイルは、フィンガープリントの一覧と一致しています。`);
    return 0;
  }
  for (const { path, kind } of problems) {
    const message = `${KIND_TEXT[kind]}。差分の as に検査があるかを確かめ、--update で一覧を更新する。一覧の更新は別のセッションのレビューを要する（AGENTS.md §5.2、coding-guide §4.1）`;
    if (process.env.GITHUB_ACTIONS === "true") {
      console.log(`::error file=${path}::${message}`);
    } else {
      console.log(`${path}: ${message}`);
    }
  }
  return 1;
};

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (e) {
    console.error(`検査できませんでした：${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 2;
  }
}
