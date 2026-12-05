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
#      DROP   … テーブル・列・インデックス・トリガー・ビューの削除
#      RENAME … テーブル・列の改名
#      DELETE … データの削除。次の 2 つは、データを消す文ではないので除く
#                 - 外部キーの「ON DELETE」
#                 - トリガーの宣言の「BEFORE DELETE」「AFTER DELETE」「INSTEAD OF DELETE」（Issue #13）
#                 どちらも、語の間に改行・空行・-- コメントがあっても除く
#                 直後の語が FROM の DELETE（トリガーの本体の中を含む）は、引き続き検知する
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
# 終了コード：0 = 問題なし または 許可済み、1 = 破壊的変更あり、2 = 使い方の誤り・検査できなかった
#
# 検査そのものが失敗したとき（git や sed のエラー、ファイルが読めない）は、
# 「問題なし」で通さず、必ず終了コード 2 で失敗させる（フェイルクローズ）。

set -euo pipefail

fail() {
  echo "検査できませんでした：$1" >&2
  exit 2
}

base="${1:-}"
[[ -n "$base" ]] || fail "比較元のコミットを指定してください（使い方: $0 <比較元のコミット>）"

migrations_dir="${MIGRATIONS_DIR:-migrations}"
allow="${ALLOW_DESTRUCTIVE:-false}"

# GitHub Actions 上ならアノテーション、それ以外では普通の行として出す
report() {
  local file="$1" line="$2" message="$3"
  if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
    local level="error"
    [[ "$allow" == "true" ]] && level="warning"
    echo "::${level} file=${file}${line:+,line=${line}}::${message}"
  else
    echo "${file}${line:+:${line}}: ${message}"
  fi
}

# 差分の一覧を一時ファイルに書き出す。
# プロセス置換を使うと git の失敗が捨てられるため、ここで終了コードを確かめる。
# -z と core.quotePath=false で、日本語や空白を含むファイル名もそのまま扱う。
# pathspec の * は Git の既定で / にも一致するので、サブフォルダ内の .sql も対象になる。
diff_list="$(mktemp)"
trap 'rm -f "$diff_list"' EXIT
git -c core.quotePath=false diff -z --name-status --no-renames "${base}...HEAD" -- "${migrations_dir}/*.sql" > "$diff_list" \
  || fail "git diff が失敗しました（比較元：${base}）"

mapfile -d '' -t entries < "$diff_list"
(( ${#entries[@]} % 2 == 0 )) || fail "git diff の出力を解釈できません"

found=0

for (( i = 0; i < ${#entries[@]}; i += 2 )); do
  status="${entries[i]}"
  path="${entries[i + 1]}"

  if [[ "$status" != "A" ]]; then
    report "$path" "" "既存のマイグレーションファイルが変更・削除されています（状態：${status}）。適用済みのファイルは書き換えず、新しいマイグレーションを追加してください。"
    found=1
    continue
  fi

  [[ -f "$path" ]] || fail "${path} を読めません"
  # -- 以降をコメントとして取り除く。sed の失敗は set -e で止まる。
  stripped="$(sed -E 's/--.*$//' "$path")" || fail "${path} を読めません"

  # 行ではなく語の並びで判定する。トリガーの宣言や「DELETE FROM」が、改行や空行をはさんで
  # 複数の行に分かれていても、同じ結果になるようにするため（Issue #13 のレビュー指摘）。
  # 語は英数字と _ の連なりで、grep -n で行番号を付ける（行番号:語）。
  mapfile -t lines <<< "$stripped"
  mapfile -t tokens < <(printf '%s\n' "$stripped" | grep -noE '[[:alnum:]_]+' || true)
  words=()
  word_lines=()
  for token in "${tokens[@]}"; do
    word_lines+=("${token%%:*}")
    word="${token#*:}"
    words+=("${word^^}")
  done

  last_reported=0
  for (( k = 0; k < ${#words[@]}; k++ )); do
    hit=0
    case "${words[k]}" in
      DROP | RENAME)
        hit=1
        ;;
      DELETE)
        # 直前の語が ON（外部キーの ON DELETE）か、BEFORE・AFTER・INSTEAD OF（トリガーの宣言）なら、
        # データを消す文ではなく宣言の一部なので除く。
        # ただし、直後の語が FROM なら宣言ではありえない（SQLite の DELETE 文は必ず FROM を伴う）ので、
        # 直前の語によらず検知する。
        prev="${words[k - 1]:-}"
        prev2="${words[k - 2]:-}"
        next="${words[k + 1]:-}"
        (( k >= 1 )) || prev=""
        (( k >= 2 )) || prev2=""
        if [[ "$next" == "FROM" ]]; then
          hit=1
        elif [[ "$prev" == "ON" || "$prev" == "BEFORE" || "$prev" == "AFTER" ]]; then
          hit=0
        elif [[ "$prev" == "OF" && "$prev2" == "INSTEAD" ]]; then
          hit=0
        else
          hit=1
        fi
        ;;
    esac
    lineno="${word_lines[k]}"
    if (( hit )) && (( lineno != last_reported )); then
      line="${lines[lineno - 1]}"
      report "$path" "$lineno" "破壊的な可能性がある SQL です：$(printf '%s' "$line" | sed -E 's/^[[:space:]]+//')"
      found=1
      last_reported="$lineno"
    fi
  done
done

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
