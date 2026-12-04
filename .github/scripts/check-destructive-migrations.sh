#!/usr/bin/env bash
# D1 マイグレーションの破壊的変更を検知する（.github/workflows/migration-guard.yml から呼ぶ）
#
# 使い方：check-destructive-migrations.sh <比較元のコミット>
#   比較元から HEAD までに変わった、マイグレーションのフォルダ内の .sql を調べる。
#
# 検知するもの（docs/deployment.md §3 の約束に反しうる変更）
#   1. 既存のマイグレーションファイルの変更・削除・改名
#      本番に適用済みのファイルを書き換えても、D1 は再適用しない。
#   2. 新しいマイグレーションに含まれる次のキーワード（大文字・小文字を区別しない）
#      DROP        … テーブル・列・インデックス・トリガー・ビューの削除
#      RENAME      … テーブル・列の改名
#      DELETE FROM … データの削除
#
# 検知の限界
#   - キーワードで見るだけで、SQL を解釈しない。文字列リテラル内の単語でも検知する（誤検知）。
#   - /* */ 形式のコメントは取り除かない。-- 形式のコメントだけを取り除く。
#   - Drizzle は SQLite の列変更を「新テーブル作成 → 移し替え → DROP TABLE → RENAME」で書く。
#     これも検知する。列が消えている可能性があるので、意図どおり検知させている。
#
# 環境変数
#   MIGRATIONS_DIR      マイグレーションのフォルダ（既定：migrations）
#   ALLOW_DESTRUCTIVE   "true" なら、検知しても終了コード 0 で終える（警告だけ出す）
#
# 終了コード：0 = 問題なし または 許可済み、1 = 破壊的変更あり、2 = 使い方の誤り

set -euo pipefail

base="${1:-}"
if [[ -z "$base" ]]; then
  echo "使い方: $0 <比較元のコミット>" >&2
  exit 2
fi

migrations_dir="${MIGRATIONS_DIR:-migrations}"
allow="${ALLOW_DESTRUCTIVE:-false}"

# GitHub Actions 上ならアノテーション、それ以外では普通の行として出す
report() {
  local file="$1" line="$2" message="$3"
  if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
    local level="error"
    [[ "$allow" == "true" ]] && level="warning"
    if [[ -n "$line" ]]; then
      echo "::${level} file=${file},line=${line}::${message}"
    else
      echo "::${level} file=${file}::${message}"
    fi
  else
    echo "${file}${line:+:${line}}: ${message}"
  fi
}

found=0

while IFS=$'\t' read -r status path; do
  [[ -z "$status" ]] && continue
  case "$status" in
    A)
      # -- 以降をコメントとして取り除いてから、行ごとにキーワードを探す
      while IFS=: read -r lineno content; do
        report "$path" "$lineno" "破壊的な可能性がある SQL です：$(echo "$content" | sed -E 's/^[[:space:]]+//')"
        found=1
      done < <(sed -E 's/--.*$//' "$path" | grep -n -i -E '\b(drop|rename)\b|\bdelete[[:space:]]+from\b' || true)
      ;;
    *)
      report "$path" "" "既存のマイグレーションファイルが変更・削除されています（状態：${status}）。適用済みのファイルは書き換えず、新しいマイグレーションを追加してください。"
      found=1
      ;;
  esac
done < <(git diff --name-status --no-renames "${base}...HEAD" -- "${migrations_dir}/*.sql" "${migrations_dir}/**/*.sql")

if [[ "$found" -eq 0 ]]; then
  echo "破壊的な変更は見つかりませんでした。"
  exit 0
fi

if [[ "$allow" == "true" ]]; then
  echo "破壊的な可能性がある変更があります。ラベルで許可されているため、失敗にはしません。"
  exit 0
fi

echo "破壊的な可能性がある変更があります。docs/deployment.md §3 を確認してください。"
exit 1
