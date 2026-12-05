#!/usr/bin/env bash
# テストでだけ注入するバインディング（TEST_MIGRATIONS）の型が、本番の型検査に漏れていないかを確かめる。
#
# 同じ参照 env.TEST_MIGRATIONS を書いた一時ファイルを、実際の設定のまま検査する。
#   - src/ に置いてルートの設定（npm run typecheck の 1 段目）で検査すると、TS2339 で失敗する
#   - test/integration/ に置いて test/integration/tsconfig.json で検査すると、成功する
# どちらかが崩れたら失敗する。設定の include・exclude・types の変更による漏れも検知できるよう、
# 検査用の設定は作らない。
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

probe_name="type-probe-$$.ts"
src_probe="src/${probe_name}"
test_probe="test/integration/${probe_name}"
trap 'rm -f "$src_probe" "$test_probe"' EXIT

for probe in "$src_probe" "$test_probe"; do
  cat > "$probe" <<'TS'
import { env } from "cloudflare:workers";

export const probe: number = env.TEST_MIGRATIONS.length;
TS
done

status=0

if output="$(npx tsc --noEmit 2>&1)"; then
  echo "NG  本番の型検査で env.TEST_MIGRATIONS が通ってしまう"
  status=1
elif grep -q "${src_probe}.*TS2339" <<< "$output"; then
  echo "OK  本番の型検査では env.TEST_MIGRATIONS が型エラー（TS2339）になる"
else
  echo "NG  本番の型検査が、想定外の理由で失敗した"
  echo "$output"
  status=1
fi

if output="$(npx tsc --noEmit -p test/integration 2>&1)"; then
  echo "OK  統合テストの型検査では env.TEST_MIGRATIONS が通る"
else
  echo "NG  統合テストの型検査で env.TEST_MIGRATIONS が通らない"
  echo "$output"
  status=1
fi

exit "$status"
