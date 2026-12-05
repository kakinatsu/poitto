#!/usr/bin/env bash
# check-destructive-migrations.sh のテスト
#
# 一時フォルダに Git リポジトリを作り、比較元のコミットのあとにマイグレーションを足して、
# 検査の終了コードが期待どおりかを確かめる。
#
# 使い方：bash .github/scripts/check-destructive-migrations.test.sh
# 終了コード：0 = すべて期待どおり、1 = 期待と違うものがある

set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/check-destructive-migrations.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

failures=0

# 使い方：run_case <名前> <期待する終了コード> <追加する SQL> [ALLOW_DESTRUCTIVE の値]
run_case() {
  local name="$1" expected="$2" sql="$3" allow="${4:-false}"
  local repo="$work/$RANDOM$RANDOM"
  mkdir -p "$repo/migrations"
  git -C "$repo" init -q
  git -C "$repo" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m base
  local base
  base="$(git -C "$repo" rev-parse HEAD)"
  printf '%s\n' "$sql" > "$repo/migrations/0001_new.sql"
  git -C "$repo" add -A
  git -C "$repo" -c user.name=t -c user.email=t@example.invalid commit -q -m change

  local actual=0
  (cd "$repo" && GITHUB_ACTIONS=false ALLOW_DESTRUCTIVE="$allow" bash "$script" "$base" > /dev/null 2>&1) || actual=$?
  if [[ "$actual" -eq "$expected" ]]; then
    echo "OK  ${name}"
  else
    echo "NG  ${name}（期待 ${expected}、実際 ${actual}）"
    failures=$((failures + 1))
  fi
}

# Issue #13：トリガーの宣言は、データを消す文ではないので検知しない
run_case "AFTER DELETE ON のトリガー" 0 "CREATE TRIGGER t AFTER DELETE ON expenses BEGIN UPDATE cycles SET n = n + 1; END;"
run_case "BEFORE DELETE ON のトリガー" 0 "CREATE TRIGGER t BEFORE DELETE ON expenses BEGIN UPDATE cycles SET n = n + 1; END;"
run_case "INSTEAD OF DELETE ON のトリガー" 0 "CREATE TRIGGER t INSTEAD OF DELETE ON v BEGIN UPDATE cycles SET n = n + 1; END;"
run_case "小文字のトリガーの宣言" 0 "create trigger t after delete on expenses begin update cycles set n = n + 1; end;"
run_case "ON が次の行にあるトリガーの宣言" 0 $'CREATE TRIGGER t AFTER DELETE\n  ON expenses\nBEGIN\n  UPDATE cycles SET n = n + 1;\nEND;'
run_case "AFTER と DELETE が別の行のトリガーの宣言" 0 $'CREATE TRIGGER t AFTER\nDELETE ON a\nBEGIN\n  SELECT 1;\nEND;'
run_case "INSTEAD と OF DELETE が別の行のトリガーの宣言" 0 $'CREATE TRIGGER t INSTEAD\nOF DELETE ON v\nBEGIN\n  SELECT 1;\nEND;'
run_case "空行とコメントをはさんだトリガーの宣言" 0 $'CREATE TRIGGER t BEFORE -- 削除の前\n\n  DELETE\n  ON a\nBEGIN\n  SELECT 1;\nEND;'
run_case "ON と DELETE が別の行の外部キー" 0 $'CREATE TABLE a (id INTEGER PRIMARY KEY, b INTEGER REFERENCES b(id) ON\nDELETE CASCADE);'
run_case "外部キーの ON DELETE" 0 "CREATE TABLE a (id INTEGER PRIMARY KEY, b INTEGER REFERENCES b(id) ON DELETE CASCADE);"
run_case "識別子の一部の drop" 0 "ALTER TABLE a ADD COLUMN dropdown_order INTEGER;"
run_case "-- コメントの中の DELETE" 0 "CREATE TABLE a (id INTEGER PRIMARY KEY); -- DELETE FROM a は書かない"

# 本当に消す文は、引き続き検知する
run_case "DELETE FROM" 1 "DELETE FROM expenses;"
run_case "DELETE と FROM が別の行" 1 $'DELETE\nFROM expenses;'
run_case "トリガーの本体の DELETE FROM" 1 "CREATE TRIGGER t AFTER DELETE ON expenses BEGIN DELETE FROM logs; END;"
run_case "複数行のトリガーの本体の DELETE FROM" 1 $'CREATE TRIGGER t AFTER DELETE ON expenses\nBEGIN\n  DELETE FROM logs;\nEND;'
run_case "複数行の宣言と本体の DELETE FROM" 1 $'CREATE TRIGGER t AFTER\nDELETE ON a\nBEGIN\n  DELETE FROM logs;\nEND;'
run_case "空行をはさんだ DELETE と FROM" 1 $'DELETE\n\nFROM expenses;'
run_case "AFTER の直後でも FROM が続く DELETE" 1 $'UPDATE a SET n = 1 WHERE after;\nDELETE FROM expenses;'
run_case "DROP TABLE" 1 "DROP TABLE expenses;"
run_case "RENAME" 1 "ALTER TABLE a RENAME TO b;"
run_case "ラベルで許可された DELETE FROM" 0 "DELETE FROM expenses;" true

if [[ "$failures" -gt 0 ]]; then
  echo "${failures} 件が期待と違います。"
  exit 1
fi
echo "すべて期待どおりです。"
