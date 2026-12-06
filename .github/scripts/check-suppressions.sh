#!/usr/bin/env bash
# domain と usecase の抑制コメントを検査する（docs/coding-guide.md §4.9・§6.1）
#
# 禁止するもの（テストのファイル *.test.ts は対象外）
#   biome-ignore / @ts-expect-error / @ts-ignore / @ts-nocheck / Stryker disable
# 例外
#   等価な変異の除外だけは許す。ただし、次の形で理由を必ず書く（coding-guide §5.2）
#     // Stryker disable next-line <変異の名前>: <等価である理由>
#
# 終了コード：0 = 問題なし、1 = 違反あり、2 = 検査できなかった

set -euo pipefail

hits="$(mktemp)"
trap 'rm -f "$hits"' EXIT

# git grep の終了コード：0 = 一致あり、1 = 一致なし、それ以外 = エラー
set +e
git grep --untracked -n -I -E 'biome-ignore|@ts-expect-error|@ts-ignore|@ts-nocheck|Stryker[[:space:]]+(disable|restore)' \
  -- 'src/domain/**' 'src/usecase/**' ':(exclude)*.test.ts' > "$hits"
rc=$?
set -e
case "$rc" in
  0) ;;
  1) echo "抑制コメントはありません。"; exit 0 ;;
  *) echo "検査できませんでした：git grep が失敗しました（終了コード ${rc}）" >&2; exit 2 ;;
esac

# 許す形：// Stryker disable next-line <変異の名前（カンマ区切り可）>: <理由（空白以外を 1 文字以上）>
allowed='//[[:space:]]*Stryker[[:space:]]+disable[[:space:]]+next-line[[:space:]]+[A-Za-z]+(,[A-Za-z]+)*:[[:space:]]*[^[:space:]]'

found=0
while IFS= read -r line; do
  if [[ "$line" =~ $allowed ]]; then
    continue
  fi
  file="${line%%:*}"
  rest="${line#*:}"
  lineno="${rest%%:*}"
  if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
    echo "::error file=${file},line=${lineno}::domain・usecase では抑制コメントを使わない。等価な変異の除外だけは「// Stryker disable next-line <変異の名前>: <理由>」の形で書く（coding-guide §4.9）"
  else
    echo "${file}:${lineno}: 抑制コメントは使えません（coding-guide §4.9）"
  fi
  found=1
done < "$hits"

if [[ "$found" -eq 0 ]]; then
  echo "理由付きの等価な変異の除外だけがあります。レビューで 1 件ずつ確かめてください。"
  exit 0
fi
exit 1
