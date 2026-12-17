# コードから生成した文書

このフォルダの文書は、コードから機械で生成する。手で書き換えない。CI は生成し直した結果と照合し、食い違えば落ちる。

| フォルダ | 中身 | 生成元 |
| :--- | :--- | :--- |
| [db/](db/README.md) | DB の表定義（列・型・既定値・NULL 可否・CHECK・外部キー・インデックス・トリガー）と ER 図 | `migrations/` と `.tbls.yml` |
| [api/](api/README.md) | API の定義（各エンドポイントの要求と応答の形、ステータスコード）。OpenAPI 3.1 の [openapi.json](api/openapi.json) と、それを Markdown にした README.md | `src/api/routes/` の `validator` と `documented`、`src/contract/` の Zod スキーマ |

制約やトリガーの意図のように、生成できない「なぜ」は [DB スキーマ](../schema.md) と [ドメイン設計](../domain-design.md) §7 に書く。

## DB の表定義（db/）

### 仕組み

1. `.github/scripts/build-schema-db.mjs` が、`migrations/` の SQL を `migrations/meta/_journal.json` の順に、空の SQLite（`schema-docs.sqlite`）に当てる。
2. [tbls](https://github.com/k1LoW/tbls) がその DB を読み、`.tbls.yml` の設定で `docs/generated/db/` に Markdown を書く。列の説明は `.tbls.yml` の `comments` に書く。
3. CI は、同じ DB に対して `tbls lint` と `tbls diff` を動かす。
   - `tbls lint`：表と列に説明があるかを確かめる。`id`・`created_at`・`updated_at` の列だけは説明を省いてよい。
   - `tbls diff`：生成物が DB と `.tbls.yml` から作り直したものと一致するかを確かめる。

### 作り直す手順

`migrations/` か `.tbls.yml` を変えたら、次を実行して、生成物の差分もコミットする。

```sh
node .github/scripts/build-schema-db.mjs
tbls lint
tbls doc --rm-dist
```

- Node.js は `.node-version` の版（24）を使う。`node:sqlite` を使うためである。
- `schema-docs.sqlite` は `.gitignore` の `*.sqlite*` に当たるので、コミットされない。
- 新しい表や列を足したときは、`.tbls.yml` の `comments` に説明を足す。足さないと `tbls lint` が落ちる。
- 消した表や列の説明が `.tbls.yml` に残っていると、`tbls doc` も `tbls diff` も失敗する。説明も消す。

### tbls の入れ方

CI と同じ版（v1.94.4）を入れる。版が違うと出力の書式が変わり、`tbls diff` が落ちることがある。版は `.github/workflows/ci.yml` の `TBLS_VERSION` にある。

- Windows：[リリース](https://github.com/k1LoW/tbls/releases/tag/v1.94.4) から `tbls_v1.94.4_windows_amd64.zip` を取り、中の `tbls.exe` を PATH の通ったフォルダに置く。
- macOS・Linux：同じリリースから、OS と CPU に合うアーカイブを取り、中の `tbls` を PATH の通ったフォルダに置く。
- Go がある場合：`go install github.com/k1LoW/tbls@v1.94.4`

## API の定義（api/）

### 仕組み

1. 各ルートは、要求を `hono-openapi` の `validator` で検証し、成功時の応答を `src/api/openapi.ts` の `documented` で宣言する。`documented` は、失敗応答（`4XX` と `500`）の形も全ルートに足す。
2. `test/scenarios/api-docs.test.ts` が、アプリから OpenAPI の定義を作り、`openapi.json` と、それを Markdown にした `README.md` を生成物と照合する。
3. 同じテストが、すべてのルートが生成した定義に載っているかも確かめる。`documented` を付け忘れたルートがあると落ちる。

CI では、このテストが通常の `vitest` の一部として動く。

### 作り直す手順

`src/contract/` のスキーマか `src/api/routes/` を変えたら、次を実行して、生成物の差分もコミットする。

```sh
npx vitest run --project integration test/scenarios/api-docs.test.ts -u
```

- `-u` を付けないと、食い違いがあればテストが落ちる。CI（`CI=true`）では、生成物がないときも落ちる。

### 読むときの注意

- 生成した定義には、1 つの項目の型と範囲だけが表れる。複数の項目にまたがる規則（たとえば、支出額とポイントがどちらも 0 の支出を拒むこと）や、DB を見て決まる失敗は表れない。これらは [ドメイン設計](../domain-design.md) §7・§8 にある。
- 応答のうち、値を変換して返す項目（`memo` など）は、Markdown では型が `null` とだけ表示される。`openapi.json` では `anyOf: [{}, null]` である。実際の型は `src/contract/` のスキーマで確かめる。
