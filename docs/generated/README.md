# コードから生成した文書

このフォルダの文書は、コードから機械で生成する。手で書き換えない。CI は生成し直した結果と照合し、食い違えば落ちる。

| フォルダ | 中身 | 生成元 |
| :--- | :--- | :--- |
| [db/](db/README.md) | DB の表定義（列・型・既定値・NULL 可否・CHECK・外部キー・インデックス・トリガー）と ER 図 | `migrations/` と `.tbls.yml` |

制約やトリガーの意図のように、生成できない「なぜ」は [DB スキーマ](../schema.md) に書く。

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
