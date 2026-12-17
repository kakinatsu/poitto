# ぽいっとすいーぷ（poitto） 自動デプロイ手順書

作成：2026-12-04（構成案）
改訂：2026-12-07（Cloudflare ダッシュボード中心の手順へ整理、カスタムドメインのダッシュボード管理方針を明記）
改訂：2026-12-08（段階 3 の本番実機確認の結果を §6 と手順 6・7 に反映）
改訂：2026-12-09（PR #47 のショートカット連携に合わせて、Access 例外・SHORTCUT_TOKEN・iPhone ショートカットの設定と動作確認手順を追加）
改訂：2026-12-11（検査の中身に画面のビルドを追加（§1））
改訂：2026-12-11（精算リマインダーの Cron と VAPID 鍵の登録手順を追加（§1・手順 7・§6））
改訂：2026-12-13（本番 D1 を空にして初回導入からやり直す手順を追加（§4.5・§6））
改訂：2026-12-17（PR #113 のバックエンド切替に合わせて、iPhone ショートカットの要求本文（§2）、本番 D1 を空にしてやり直す手順の表一覧・削除順・スキーマ切替時の進め方（§4.5・§6）を更新）

本書は、main ブランチへのマージで Cloudflare Workers と D1 に自動デプロイするしくみについて、次の 3 点を定める。

- 自動で行われること（`.github/workflows/deploy.yml`）
- 最初に一度だけ手で行う準備
- 失敗したときの戻し方と、本番のデータを空にしてやり直す方法

技術構成と機密情報の扱いの正本は [アーキテクチャ・開発ガイドライン](architecture.md) であり、ここでは転記せず節番号で参照する。

## 1. 自動で行われること

main に push されると（PR をマージすると）、GitHub Actions が次の順に実行する。前の段が失敗したら、後の段は実行しない。

1. **検査**：PR と同じ検査（`.github/workflows/ci.yml`）を実行する。中身は `biome ci --error-on-warnings .`、`tsc --noEmit`、`vite build`、`vitest run --coverage`、`stryker run` などである［architecture §5.2、coding-guide §6］。
2. **wrangler.toml の生成**：`wrangler.toml.example` の `__D1_DATABASE_ID__` を、Secrets の値で置き換える［architecture §4.2］。
3. **D1 マイグレーションの適用**：`wrangler d1 migrations apply poitto --remote` を実行する。
4. **Worker のデプロイ**：`wrangler deploy` を実行する。`wrangler.toml.example` の `[triggers]` に書いた Cron（`crons = ["0 0 * * *"]`）も、このときに Worker へ登録される。この Cron は毎日 UTC 0 時（09:00 JST）に精算リマインダーの判定を動かす［domain-design §7.8.2］。

リポジトリ変数 `DEPLOY_ENABLED` が `true` になるまで、ワークフローは何もせずスキップされる。アプリのコードと Cloudflare 側の準備が揃う前に、main への push のたびに失敗するのを避けるためである。

文書だけの変更（`docs/` 配下、`*.md`、`.agents/` 配下）では、ワークフローは動かない。本番に載るファイルが変わらないためである。1 回の push に文書以外の変更が 1 つでも含まれれば、通常どおり動く。

Actions の画面から手動で実行することもできる（workflow_dispatch）。用途は、コードを変えずにデプロイだけをやり直すことである。

### 1.1 このしくみで防ぎたい失敗

| 防ぎたい失敗 | 防ぎ方 | 判断に使う観測 |
| :--- | :--- | :--- |
| テストが落ちるコードが本番に出る | 検査が通らなければデプロイしない | Actions の「検査」ジョブが赤になり、デプロイのジョブが実行されない |
| 新しいコードが、まだ無い列やテーブルを読みに行く | マイグレーションをデプロイより先に適用する | 「D1 マイグレーションを適用」が成功してから「Worker をデプロイ」が動く |
| 列の削除・改名を 1 回の PR で出してしまう | PR のチェックで `DROP`・`RENAME` などを検知する（本書 §3.1） | PR の「Migration guard」が赤になり、該当行に注釈が付く |
| マイグレーションが 2 本同時に走る | `concurrency` でデプロイを 1 本ずつに並べる | 後から来た実行が「待機中」になる |
| `database_id` がリポジトリに載る | `wrangler.toml` を CI で生成し、値は Secrets から読む | `git ls-files` に `wrangler.toml` が出てこない |
| 依存パッケージのインストールスクリプトが、環境変数から API トークンを読む | トークンを `npm ci` のステップに渡さない | `deploy.yml` で、トークンの `env` が wrangler のステップにだけ書かれている |

### 1.2 このしくみでは防げないこと

- マイグレーションは成功したが、デプロイが失敗した場合。古いコードが新しいスキーマの上で動く。本書 §3 の約束で、この状態でも壊れないようにする。
- 本番でしか起きない不具合。Cloudflare Access の動作、iPhone ショートカットからの呼び出し、Web Push の受信は、自動検査では確かめられない［AGENTS.md §3］。

## 2. 最初に一度だけ行う準備（手作業）

この章の作業は、リポジトリの管理者が自分の手で行う。開発エージェントは、Secrets の設定や本番への操作を行わない［AGENTS.md §1］。

順番に意味がある。特に、手順 6・7（Cloudflare Access・JWT 検証用 Secrets の登録と公開前チェック）は、実際の家計の数値を登録する前に済ませる。

初期準備は、手元の端末（Wrangler CLI）を極力使わず、Cloudflare ダッシュボードと GitHub のブラウザ操作だけで完結させることを基本とする。端末から Wrangler CLI で行う手順も代替として併記する。

### 手順 1：D1 データベースを作る

Cloudflare ダッシュボードの「Storage & Databases → D1」を開き、データベース名を `poitto`（`wrangler.toml.example` の `database_name` と一致）にして作成する。

作成後に表示される `database_id`（UUID の形式）を控えておく（手順 4 で使う）。この値はリポジトリやドキュメントに書かない［architecture §4.2］。

ローカルの Wrangler CLI から作る場合（代替）は、次を実行して出力の `database_id` を控える。

```sh
npx wrangler login
npx wrangler d1 create poitto
```

### 手順 2：Cloudflare の API トークンを作る

GitHub Actions が Cloudflare を操作するためのトークンを作る。

1. Cloudflare ダッシュボードの「Manage Account → Account API Tokens」（または「My Profile → API Tokens」）を開き、「Create Token」を押す。
2. テンプレート「Edit Cloudflare Workers」を選ぶ。
3. 権限に「Account → D1 → Edit」を追加する。このテンプレートには D1 の権限が含まれていないためである。
4. 「Account Resources」は、このアプリを置くアカウントだけに絞る。
5. 作成後に表示されるトークンを控える。この画面を閉じると、二度と表示されない。

このテンプレートには、KV・R2・ルートの書き込みなど、このアプリが使わない権限も含まれる。必要な権限だけのカスタムトークンにすると、漏れたときの被害を狭められる。ただし、どこまで削っても `migrations apply` と `deploy` が通るかは、まだ確かめていない（本書 §6）。

### 手順 3：アカウント ID を確かめる

Cloudflare ダッシュボードを開いたときの URL（`dash.cloudflare.com/<アカウント ID>/...`）からアカウント ID を確認できる。

ローカルの Wrangler CLI で確かめる場合（代替）は、`npx wrangler whoami` を実行する。

### 手順 4：GitHub に Environment と Secrets を登録する

リポジトリの「Settings → Environments」で、Environment `production` を作る。

1. 「Deployment branches and tags」を「Selected branches and tags」にし、`main` だけを許可する。これで、main 以外のブランチから本番の Secrets を使えなくなる。
2. 同じ画面の「Environment secrets」に、次の 3 つを登録する。

| 名前 | 値 |
| :--- | :--- |
| `CLOUDFLARE_API_TOKEN` | 手順 2 のトークン |
| `CLOUDFLARE_ACCOUNT_ID` | 手順 3 のアカウント ID |
| `D1_DATABASE_ID` | 手順 1 の `database_id` |

`D1_DATABASE_ID` は厳密には秘密ではない。それでも Secrets に入れる理由は、公開リポジトリの Actions のログは誰でも読めるため、ログ上で値を伏せたいからである。

### 手順 5：自動デプロイを有効にして Worker を作る（まだ非公開）

次の 2 つが揃ってから、「Settings → Secrets and variables → Actions → Variables」で、リポジトリ変数 `DEPLOY_ENABLED` を `true` にする。

- 段階 3 のコード（`package.json`、`npm run build`、マイグレーションのフォルダ、および `workers_dev = false`・`preview_urls = false` を設定し `route` / `routes` を含まない `wrangler.toml.example`）が `main` にマージされている。
- 手順 1〜4 が終わっている。

有効にしたあと、Actions の画面から Deploy を手動実行し、初回デプロイ（Worker `poitto` の作成と初回マイグレーション）が通ることを確かめる。この時点では `workers_dev = false`・`preview_urls = false` かつ Custom Domain 未割り当てのため、Worker はまだ外部 URL に公開されていない。

### 手順 6：カスタムドメインと Cloudflare Access を設定する（一般公開と認証の前段）

本アプリはカスタムドメインで公開する［architecture §4.1］。手順 5 の初回デプロイで Worker（`poitto`）を作成したあと、外部からアクセスできる公開状態にする前・実際の家計の数値を登録する前に、次の前提と手順でドメインと Access を設定する。

- **前提（Cloudflare で管理しているドメイン）**：ドメインの購入元（レジストラ）は Cloudflare 以外（お名前.com 等）でもよい。Worker を置くのと同じ Cloudflare アカウントにドメイン（ゾーン）が追加され、ネームサーバーが Cloudflare を向いてステータスが `Active` になっていれば使える。既存ドメインの未使用サブドメイン（例：`poitto.<既存ドメイン>`）を割り当ててよい。
- **DNS レコードを手動で追加しないこと**：カスタムドメインを Worker に割り当てると、Cloudflare が専用の `Worker` タイプの DNS レコードと SSL/TLS 証明書を自動で作成する。先に DNS 画面で手動の `A` / `AAAA` / `CNAME` レコードを作ると、割り当て時に競合して失敗するため追加しない。

1. Cloudflare ダッシュボードで、手順 5 で作成された Worker（`poitto`）の「Settings → Domains & Routes → Add → Custom Domain」から未使用のサブドメインを割り当てる。ステータスが `Active` になり、対象ドメインの DNS 一覧に `Worker` タイプのレコードが自動生成されることを確かめる。
2. カスタムドメインはダッシュボード側だけで管理し、`wrangler.toml` には `workers_dev = false` と `preview_urls = false` のみを置き、**`route` / `routes` キーは書かない**。
   - **この方針にする理由（防ぎたい失敗）**：①公開リポジトリおよび GitHub Actions の公開ログに独自ドメイン名が露出するのを防ぐ、②CI 用 API トークンに対象ゾーン側の権限を渡さずに済ませる、③`wrangler.toml` に `route` / `routes` を書いてダッシュボードの Custom Domain 設定を上書き・削除してしまうのを防ぐ（`route` / `routes` を置かず `workers_dev = false` とした構成で、再デプロイ後もダッシュボード設定が維持されることを本リポジトリの本番環境で確認済み。本書 §6。[Wrangler Configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) の仕様とも整合する）。トレードオフとして、Worker を作り直す場合のみダッシュボードで再割り当てが必要になる。
3. カスタムドメインを対象に Cloudflare Access のアプリケーションを作成し、本人のアカウントのみアクセスを許可する（Access はホスト名単位で設定できるため、同じ親ドメインで運用中の他サイトには影響しない。念のため親ドメインにワイルドカードルールがないかだけ確認する）。
4. 作成した Access アプリケーションの **チームドメイン**（`https://` と末尾 `/` なしのホスト名。チーム名だけでなく `.cloudflareaccess.com` まで含める。例：`myteam.cloudflareaccess.com`）と **AUD タグ** を控えておく。これらは続けて手順 7 で Worker の Secrets として登録する。

公開リポジトリでは、デプロイのログに Worker の URL が出る可能性がある。手順 6（Access 設定）と手順 7（Secrets 登録と公開前チェック）が終わるまで、実際の家計の数値を登録しない。

#### ショートカット専用の Access 例外（#40 のデプロイ・Secret 登録後）

iPhone ショートカットからの支出登録（`POST /api/shortcut/expenses`）だけは、Cloudflare Access を通さずに専用トークン（`SHORTCUT_TOKEN`）で認証する［architecture §4.1］。この設定は、手順 7 で `SHORTCUT_TOKEN` を登録し、ショートカット API を含む Worker をデプロイしたあとで行う。

1. 既存のホスト全体に対する Access アプリケーションと Allow ポリシーは変更しない。
2. Zero Trust の「Access controls → Applications」で、別の Self-hosted アプリケーションを追加する。公開ホスト名は poitto と同じにし、Path に `/api/shortcut/expenses` を指定する。
3. このアプリケーションにだけ、`Bypass` アクションで `Include: Everyone` のポリシーを設定する（[特定パスの Bypass](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/common-policies/#bypass-a-public-endpoint)）。Path にはホスト全体・`/api/*`・`/api/shortcut/*` を使わず、実装済みの `/api/shortcut/expenses` だけに絞る。

Cloudflare Access の評価はパス単位で行われ、より具体的なルールが優先される。また、親パスの設定を子パスが継承する場合がある（[Application paths](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/)）。一方、Worker 側では **`POST /api/shortcut/expenses` のメソッドとパスが完全一致する場合だけ** `SHORTCUT_TOKEN` で認証し、同じパスの GET を含め他の API リクエストには Access の JWT を求める。将来 `/api/shortcut/expenses` の配下に別の API を追加するときは、先に Access のバイパス範囲を見直す。

### 手順 7：Workers の Secrets を登録し、公開前チェックを行う

Cloudflare Access の JWT 検証に使う設定値や、ショートカット用の API トークン・VAPID の鍵などは GitHub Actions に渡さず、Worker の Secrets として直接登録する［architecture §4.2］。

| 名前 | 値 | 必要になる時期 |
| :--- | :--- | :--- |
| `ACCESS_TEAM_DOMAIN` | 手順 6 で控えた Access のチームドメイン（**`https://`・末尾 `/` なし、`.cloudflareaccess.com` まで含める**。例：`myteam.cloudflareaccess.com`） | 段階 3（必須） |
| `ACCESS_AUD` | 手順 6 で控えた Access アプリケーションの AUD タグ | 段階 3（必須） |
| `SHORTCUT_TOKEN` | ショートカット登録専用のトークン。信頼できる端末で生成した十分な長さの乱数（例：`openssl rand -hex 32` で作る 32 バイト・64 桁の 16 進文字列。Bearer として送れる RFC 6750 の `b64token` 形式の文字を使う） | 段階 4（#40。この連携を使う場合。未設定・空文字・空白のみの場合はショートカット登録が `401` になる） |
| `VAPID_PUBLIC_KEY` | VAPID 鍵ペアの公開鍵。P-256 の非圧縮点（65 バイト）を base64url で書いたもの（下の「精算リマインダーの VAPID 鍵」） | 通知を使う場合 |
| `VAPID_PRIVATE_KEY` | 同じ鍵ペアの秘密鍵。P-256 のスカラー（32 バイト）を base64url で書いたもの | 通知を使う場合 |
| `VAPID_SUBJECT` | プッシュサービスが運営者に連絡するための URI（例：`mailto:admin@example.com`） | 通知を使う場合 |

`ACCESS_TEAM_DOMAIN` または `ACCESS_AUD` が未設定（または `ACCESS_AUD` の値違い）だと、Cloudflare Access のログインを通過しても Worker 側の JWT 検証（`src/worker.ts`・`src/api/access-auth.ts`）が**ショートカット登録以外の API リクエスト**を `401` で拒否する。例外として、`POST /api/shortcut/expenses` は `ACCESS_TEAM_DOMAIN`・`ACCESS_AUD` の有無にかかわらず、`SHORTCUT_TOKEN` だけで独立に認証する。`SHORTCUT_TOKEN` が未設定・空文字・空白のみの場合は `401` を返す。

一方、`ACCESS_TEAM_DOMAIN` にチーム名だけを入れた（`.cloudflareaccess.com` 抜け）り、先頭に `https://` を含めたりすると、公開鍵の取得（`https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`）が失敗して `500`（画面には「サーバーで問題が起きました〜」）になる。末尾に `/` を含めた場合も、公開鍵 URL（`//cdn-cgi/access/certs`）への応答と `iss` 照合の結果により `401` か `500` で失敗する。登録前にブラウザで `https://<チームドメイン>/cdn-cgi/access/certs` を開き、`{"keys":[...` が返ることを確かめておくと切り分けしやすい。

- **基本手順（Cloudflare ダッシュボード）**：
  1. Worker の「Settings → Variables and Secrets → Add」を開く（[Cloudflare Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)）。
  2. Type に **`Secret`** を選んで名前と値を入力し、「Deploy」を押す。
  3. Type = `Secret` で登録した値は登録後に画面や Wrangler から見えず、通常の `wrangler deploy` でも保持される。平文の通常変数（Type = `Text`）は `wrangler.toml` 側の定義で上書きされうる（維持するには `keep_vars = true` が必要）ため、機密値には必ず `Secret` を選ぶ。
- **代替手順（Wrangler CLI）**：ローカルから登録する場合は次を実行する。

```sh
npx wrangler secret put <SECRET_NAME>
```

**公開前チェック**：Secrets を登録したら、実際の家計の数値を登録する前に次の 2 点を確かめる。

1. GitHub Actions から Deploy を再実行し、①Custom Domain が `Active` のまま消えていないこと、②`workers.dev` とプレビュー URL が無効であること、③公開 Actions ログに意図しない URL や機密情報が出ていないことを確かめる。
2. カスタムドメインへアクセスし、①未認証アクセスが Cloudflare Access で遮断されること、②本人のアカウントでログインしたあと、API を呼ぶ画面操作（初回セットアップなど）が `401` や `500` にならず通ることを確かめる。

#### 精算リマインダーの VAPID 鍵

Web Push で通知を送るには、送り手を示す VAPID の鍵ペアが要る。管理者が一度だけ作り、Worker の Secrets に登録する。

1. 信頼できる端末で、P-256 の鍵ペアを作る。公開鍵は非圧縮点（65 バイト）、秘密鍵はスカラー（32 バイト）を、それぞれ base64url で書き出す。
2. 公開鍵を `VAPID_PUBLIC_KEY`、秘密鍵を `VAPID_PRIVATE_KEY`、連絡先の URI を `VAPID_SUBJECT` として、上の基本手順で Secret に登録する。
3. 端末で購読するときにも、同じ公開鍵を使う。鍵ペアを作り直すと、それまでの購読には届かなくなる。

鍵の値は、リポジトリにも Issue・PR にも書かない［architecture §4.2］。3 つのどれかが未設定のまま通知を有効にすると、送信のたびに失敗し、Cron の実行が失敗として Cloudflare のログに残る。通知の設定（`pushEnabled`）は既定で無効なので、有効にしない限り送信は起きない。

#### iPhone ショートカットの設定と動作確認

管理者が `SHORTCUT_TOKEN` の登録と Access 例外の設定を終えたら、iPhone の「ショートカット」アプリから支出を登録できるように設定し、動作を確かめる。Secret の登録と実機での確認は管理者が行う。

**ショートカットの設定**

1. 「URL の内容を取得」アクションを追加し、次のとおり設定する。
   - **URL**：`https://poitto.example.com/api/shortcut/expenses`（実際のカスタムドメインへ置き換える）
   - **方法**：`POST`
   - **ヘッダー**：`Authorization` に `Bearer <SHORTCUT_TOKEN の値>` を指定する。実値を書いたショートカットは共有・公開しない［architecture §4.2］。
   - **要求本文**：`JSON`
2. JSON の本文を設定する。必須は `amount` のみである。発生日（`occurredOn`）・支払い方法（`paymentKind`）・ポイント（`pointsUsed`）のキーは受け付けず、送ると未知のキーとして `400`（`InvalidRequest`）になる［domain-design §7.1］。発生日には登録時の JST の日付が、使ったポイントには `0` が自動で入る［要件 §5.2］。以下はダミーの本文例である。

   ```json
   {
     "amount": 120,
     "category": "交通費",
     "memo": "サンプル",
     "clientRequestId": "demo-01"
   }
   ```

   - `amount`：円単位の正の整数を数値で指定する。
   - `category`：カテゴリ名で指定する（前後の空白を除いて完全一致）。省略または空文字にすると、設定済みの既定カテゴリを使う。
   - `memo`：任意のメモ。省略または空文字にすると未設定になる。
   - `clientRequestId`：二重送信を防ぐための任意の ID。自動化で同じ操作を再送する可能性があるときは、その操作に固有の ID を最初に 1 回だけ決め、再送時も同じ値を送る。別の支出には別の ID を使う。省略または空文字にすると、毎回別の支出として登録される。
3. 応答は、新規登録なら HTTP `201`（`duplicated: false`）、同じ `clientRequestId` の再送なら HTTP `200`（`duplicated: true`）になる。再送時は最初に記録した支出と、そのカテゴリの現在の名前が返る。

**書き込まずに切り分ける確認**

支出を DB に書き込まずに、Access の前段と Worker の認証を切り分けるには、Access にログインしていない状態で次の 3 点を確かめる。

1. `POST /api/shortcut/expenses` へ、トークンなし、または誤ったトークンで送る。Worker から JSON の `401 Unauthorized` が返れば、このパスは Access を通過して Worker に届いている。Access のログイン画面へ遷移するなら、専用アプリケーションのパス設定を見直す。
2. `POST /api/shortcut/expenses` へ、正しいトークンと不正な本文（例：`{"amount": 0}`）で送る。Worker から JSON の `400 InvalidRequest` が返れば、`SHORTCUT_TOKEN` の認証が通っている。
3. 別の API（例：`GET /api/dashboard`）へショートカット用トークンだけでアクセスし、Cloudflare Access のログイン要求または拒否になることを確かめる。仮に別 API が Access を通過して Worker に届いた場合、Worker も JSON の `401 Unauthorized` で拒む。そのため、Worker の `401` だけでは Access の前段保護が効いていると判断しない。

**実機確認**

初回セットアップを済ませたあと、iPhone からテスト用の支出を 1 件送る。ダッシュボードに反映されることと、同じ `clientRequestId` で再送しても件数と金額が増えないことを確かめる。

## 3. マイグレーションを書くときの約束

デプロイは「マイグレーション → コード」の順に進む。そのため、マイグレーションの直後は、短い時間だけ「新しいスキーマ ＋ 古いコード」の状態になる。デプロイが失敗すれば、この状態が続く。

この状態でも壊れないように、1 回のマイグレーションは「古いコードがそのまま動く変更」にとどめる。

- **そのまま入れてよい変更**：テーブルの追加、NULL 可の列や既定値つきの列の追加、インデックスの追加。
- **2 回の PR に分ける変更**：列やテーブルの削除・改名。1 回目でコードがその列を使わないようにし、デプロイを済ませてから、2 回目でスキーマから消す。

マイグレーションのファイルは、本番に適用したあとで書き換えない。D1 は、適用済みのファイル名を `d1_migrations` テーブルに記録しており、同じ名前のファイルを再適用しないためである。修正は、新しいマイグレーションとして追加する。

### 3.1 PR での自動検知

この約束を忘れたまま PR を出すミスは、PR のチェック「Migration guard」が見つける（`.github/workflows/migration-guard.yml`）。チェックは、PR で変わった `migrations/` 内の `.sql` を調べ、次のどちらかがあれば失敗する。

- 既存のマイグレーションファイルの変更・削除・改名
- 新しいマイグレーションに含まれる `DROP`・`RENAME`・`DELETE`（外部キーの `ON DELETE` と、トリガーの宣言の `BEFORE DELETE`・`AFTER DELETE`・`INSTEAD OF DELETE` は除く）

失敗すると、該当する行が PR の「Files changed」に注釈として表示される。

このチェックは 1 つのジョブ「破壊的マイグレーションの検知」で動く。マイグレーションの `.sql` が変わっていない PR では、検査のステップだけをスキップし、ジョブは成功になる。ブランチ保護の必須チェックにする場合は、このジョブを指定する。

組み方には、必須チェックで素通りや足止めが起きないための理由がある（[GitHub Docs: Troubleshooting required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)）。

- ワークフローの `paths` 条件では絞らない。ワークフローごとスキップされると、必須チェックが「待機中」のまま残り、PR をマージできなくなる。
- ジョブを分けない。スキップされたジョブは必須チェックとしては成功扱いになるため、上流のジョブが失敗して下流がスキップされると、未検査のまま通ってしまう。
- 検査そのものが失敗したとき（`git diff` のエラー、ファイルが読めないなど）は、「問題なし」で通さずチェックを失敗させる。

2 回に分けた 2 回目の PR など、意図した変更であれば、PR にラベル `destructive-migration-ok` を付ける。チェックが再実行され、注釈を警告として残したまま成功する。このラベルは、初めて使うときに「Issues → Labels」で作っておく。

このチェックはキーワードを探すだけで、SQL の意味は解釈しない。そのため、次の限界がある。

- **誤検知**：文字列リテラルや `/* */` 形式のコメントの中の `drop` などにも反応する。`--` 形式のコメント、外部キーの `ON DELETE`、トリガーの宣言（`AFTER DELETE ON expenses` など。Issue #13。語の間に改行や空行があっても同じ）、`dropdown_order` のような識別子の一部には反応しない。直後に `FROM` が続く `DELETE`（トリガーの本体の中を含む）には、直前の語によらず反応する。判定は行単位ではなく語の並びで行う。
- **検査スクリプトのテスト**：検知する例と除外する例は、`.github/scripts/check-destructive-migrations.test.sh` に並べてあり、CI で毎回確かめる。
- **見逃し**：`UPDATE` によるデータの書き換えや、`NOT NULL` 制約の追加は検知しない。
- **Drizzle の列変更**：Drizzle は SQLite の列変更を「新しいテーブルを作る → データを移す → `DROP TABLE` → `RENAME`」の順で書く。これも検知する。列が消えている可能性があるので、生成された SQL を読んで判断する。

## 4. 失敗したとき・戻したいとき

戻す操作は本番を直接変えるので、リポジトリの管理者が手で行う［AGENTS.md §1］。

### 4.1 検査で失敗した

本番には何も起きていない。修正を PR にして、マージし直す。

### 4.2 マイグレーションで失敗した

失敗したマイグレーションは、D1 がロールバックする。同じ実行のなかで先に成功したマイグレーションは、適用されたまま残る。デプロイは実行されないので、古いコードが動き続ける。

原因を直した新しいマイグレーションを PR にする。失敗したファイルがまだ本番に適用されていなければ、そのファイル自体を直してよい。

### 4.3 デプロイで失敗した

本番は「新しいスキーマ ＋ 古いコード」の状態になっている。本書 §3 の約束を守っていれば、アプリは動き続ける。

一時的な失敗（ネットワークなど）が原因なら、Actions の画面から Deploy を手動実行してやり直す。コードが原因なら、修正を PR にする。

### 4.4 デプロイ後に不具合が見つかった

**コードだけを戻す**ときは、Cloudflare ダッシュボードで Worker の「Deployments」タブを開き、ひとつ前のバージョンを選んでロールバックする（[Cloudflare Workers Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)）。

ローカルの Wrangler CLI から戻す場合（代替）は、次を実行する。

```sh
npx wrangler deployments list
npx wrangler rollback
```

これは D1 のスキーマとデータを戻さない。戻したコードが新しいスキーマで動くかは、本書 §3 の約束に依存する。

**データも戻す**ときは、D1 の Time Travel で、マイグレーション直前の時刻に戻す（この復元操作は、手元の端末から Wrangler CLI で実行する）。時刻は、Actions の実行結果の概要（Summary）に「D1 マイグレーション直前の時刻（UTC）」として残っている。

```sh
npx wrangler d1 time-travel restore poitto --timestamp=<Summary に出ている時刻>
```

この操作には次の性質がある（[Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)）。

- データベースをその場で上書きする。指定した時刻より後に登録したデータは消える。
- 戻せるのは、Workers Free プランで 7 日前まで、Workers Paid プランで 30 日前までである。
- 実行時に表示される「元のブックマーク」を指定すれば、この restore 自体を取り消せる。

### 4.5 データを空にして初回導入からやり直す

本番の D1 に入っているデータをすべて消し、初回セットアップの画面から使い直す手順である。試しに入れたデータを捨てるときや、過去の履歴が要らなくなったときに使う。何度でも繰り返せる。

D1 のデータベース自体は作り直さない。アプリの表と、適用済みマイグレーションの記録（`d1_migrations`）を消し、マイグレーションを最初から当て直す。データベースが同じなので、`D1_DATABASE_ID` などの Secrets を登録し直す必要はない。

#### 消えるものと残るもの

| 消えるもの | 残るもの |
| :--- | :--- |
| 初回セットアップで入れた設定、予算の枠、カテゴリ、定期支出、カード | Worker の Secrets（`ACCESS_TEAM_DOMAIN`・`ACCESS_AUD`・`SHORTCUT_TOKEN`・VAPID の鍵） |
| サイクルとサイクルの予算の枠、支出、精算（写した残高・定期支出行・振替を含む） | GitHub の Environment Secrets と、リポジトリ変数 `DEPLOY_ENABLED` |
| 通知の購読と、振り返り通知の配信記録 | カスタムドメイン、Cloudflare Access の設定、Cron |

消したあとは、次の 3 つに気をつける。

- **通知**：サーバー側の購読の記録が消える。端末が購読したままでも、サーバーは送り先を知らないので通知は届かない。通知を使うなら、端末で購読し直す。
- **iPhone ショートカット**：カテゴリと既定カテゴリの設定が消える。初回セットアップを済ませるまで、ショートカットからは登録できない。その後も、ショートカットが名前で指定するカテゴリは、同じ名前で作り直すまで使えない。カテゴリを省略するショートカットは、既定カテゴリを設定し直してから使う。
- **二重送信を防ぐ ID**：`clientRequestId` の記録も消える。消す前に送ったことのある ID で送ると、新しい支出として登録される。

#### 作業中に起きること

手順 3 で表を消してから手順 5 のデプロイが終わるまで、アプリの API は表が無いためにエラーを返す。この間は、画面やショートカットを使わない。デプロイは検査から始まるので、終わるまで数十分かかることがある。

毎日 09:00 JST の Cron（本書 §1）がこの間に動くと、実行が失敗として Cloudflare のログに残る。データへの害はないが、避けたいなら、この時刻をまたがないように作業する。

#### 手順

SQL は、Cloudflare ダッシュボードの「Storage & Databases → D1」でデータベース `poitto` を選び、「Console」タブに貼り付けて「Execute」で実行する。

1. **今の時刻を控える。** やり直しを取り消すときに使う（本節の最後）。時刻は UTC で、`2026-01-01T00:00:00Z` の形で控える。
2. **表の一覧を確かめる。** 次の SQL を実行する。

   ```sql
   SELECT name FROM sqlite_master
   WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'
   ORDER BY name;
   ```

   結果が次の 15 個と一致することを確かめる。`_cf_` で始まる表は D1 が内部で使うもので、消せないので除いている。必要に応じて `SELECT name FROM d1_migrations ORDER BY id;` で適用済みマイグレーションの履歴も確かめる。

   `budget_boxes`、`cards`、`categories`、`cycle_budget_boxes`、`cycles`、`d1_migrations`、`expenses`、`push_subscriptions`、`recurring_costs`、`reflection_deliveries`、`settings`、`settlement_balances`、`settlement_cost_lines`、`settlement_transfers`、`settlements`

   この 15 個にない表が出たら、ここで止める。手順 3 の SQL が今のマイグレーションに追いついていないので、先に本節を直す。
3. **表を消す。** 次の SQL を、まとめて貼り付けて実行する。

   ```sql
   DROP TABLE IF EXISTS reflection_deliveries;
   DROP TABLE IF EXISTS settlement_transfers;
   DROP TABLE IF EXISTS settlement_cost_lines;
   DROP TABLE IF EXISTS settlement_balances;
   DROP TABLE IF EXISTS settlements;
   DROP TABLE IF EXISTS expenses;
   DROP TABLE IF EXISTS cycle_budget_boxes;
   DROP TABLE IF EXISTS settings;
   DROP TABLE IF EXISTS categories;
   DROP TABLE IF EXISTS budget_boxes;
   DROP TABLE IF EXISTS cards;
   DROP TABLE IF EXISTS recurring_costs;
   DROP TABLE IF EXISTS push_subscriptions;
   DROP TABLE IF EXISTS cycles;
   DROP TABLE IF EXISTS d1_migrations;
   ```

   途中で失敗したら、同じ SQL をもう一度実行してよい。`IF EXISTS` を付けているので、消し終えた表は飛ばされる。
4. **消えたことを確かめる。** 手順 2 の SQL をもう一度実行し、結果が 0 行であることを確かめる。
5. **マイグレーションを当て直してデプロイする。** GitHub の「Actions → Deploy → Run workflow」で、ブランチに `main` を選んで実行する。`d1_migrations` が空なので、`migrations/` のファイル（現行スキーマでは `0000_net_balance_init.sql`・`0001_net_balance_triggers.sql`）が `0000` から順にすべて適用される。
6. **初回セットアップから使い始める。** デプロイが成功したら、アプリを開く。初回セットアップの画面が出れば完了である。ショートカットや通知を使うなら、上の「消えるものと残るもの」に沿って設定し直す。

手元の端末から Wrangler CLI で行う場合（代替）は、ローカル開発用の `wrangler.toml` を用意したうえで、手順 3 の SQL をファイルに保存して `npx wrangler d1 execute poitto --remote --file=<ファイル>` を実行し、手順 5 の代わりに `npx wrangler d1 migrations apply poitto --remote` を実行する。この場合、Worker の再デプロイは要らない。

#### マイグレーションを作り直す PR と同時に行う場合（スキーマ切替時）

通常のやり直しではなく、PR #113 のようにマイグレーションを `0000` から作り直す PR に合わせて本番 D1 を空にする場合は、次の 4 点に気をつける。

1. **旧履歴を照合し、手順 1〜4 だけを行う。** 確認して消すのは、その時点で本番にある表と適用履歴である（たとえば PR #113 移行前の旧スキーマでは `debit_top_ups` を含み `budget_boxes`・`cards`・`cycle_budget_boxes`・`settlement_balances` を含まない 12 表と、`0000_init.sql`〜`0006_reflection_deliveries.sql` の履歴）。一致を確認してから手順 1〜4 までを行い、切替 PR のマージ前に手順 5（手動 Deploy）は実行しない。
2. **新旧でマイグレーションのファイル名を分ける。** 切替 PR のマージ前に旧 `main` をデプロイすると、旧来のファイル名が `d1_migrations` に再び記録される。新旧でファイル名が同じだと、切替 PR のマージ後に新しい SQL が適用済みとみなされ、黙って飛ばされるおそれがある（PR #113 で `0000_net_balance_init.sql`・`0001_net_balance_triggers.sql` に別名を付けた理由である）。
3. **マージの自動デプロイを手順 5 の代わりにする。** 表を消してから切替 PR をマージするまでの間に、ほかの PR を `main` にマージしない。切替 PR をマージしたときの自動デプロイで、新しいマイグレーションファイルが適用されたことを Actions のログで確かめる。
4. **新しい画面が出るまで本番でセットアップ・精算をしない。** バックエンドだけを先に切り替える場合、互換用の旧画面では新しいセットアップ項目や残高を正しく送れない。初回セットアップは `AlreadySetUp` で 2 回目を拒むため、誤った値で一度作ると本番 D1 をもう一度空にしないとやり直せない。新しい画面（#103 など）が本番に出るまで、本番での操作を控える。

#### SQL の順番の理由

手順 3 は、外部キーで他の表を参照している表から先に消す。D1 は外部キーを常に検査し、利用者のクエリからは検査を止められない（[Cloudflare D1 Foreign keys](https://developers.cloudflare.com/d1/sql-api/foreign-keys/)）。参照されている表を先に消そうとすると、`FOREIGN KEY constraint failed` で止まる。

トリガーとインデックスは、それが属する表と一緒に消える。また `DROP TABLE` は、中の行を消すときにトリガーを動かさない（[SQLite: DROP TABLE](https://www.sqlite.org/lang_droptable.html)）。そのため、閉じたサイクルの支出の削除を拒むトリガー（[DBスキーマ](schema.md) §4.5）には止められない。

マイグレーションで表を追加・削除したときは、手順 2 の一覧と手順 3 の SQL も合わせて直す。追加した表を参照する表があれば、参照する側を先に消す順番にする。

#### やり直しを取り消す

消したデータは、§4.4 の Time Travel で戻せる。`--timestamp` には、手順 1 で控えた時刻を渡す。戻せる期間は §4.4 のとおりで、それを過ぎると取り消せない。

## 5. 公開リポジトリでの注意

- 公開リポジトリの Actions のログは、誰でも読める。ログに値を出す `echo` やデバッグ出力を、ワークフローに足さない。
- Secrets はログ上で伏せ字になる。ただし、値を加工して（たとえば一部だけ切り出して）出力すると伏せられない。
- このワークフローは `push`（main）と手動実行でしか動かない。フォークからの PR では動かないので、外部の人が本番の Secrets を使うことはできない。

## 6. 未確定事項・まだ確かめていないこと

デプロイと本番設定のうち、確認済みの項目とまだ確かめていない項目は次のとおりである。

| 項目 | いまの扱い | 確定させる時期 |
| :--- | :--- | :--- |
| ビルドのコマンドと出力先 | 確定：`npm run build`（`vite build`）で `./dist` に出力する。初期構築の時点では、ルートの `index.html`（準備中の表示）だけを出力する。`wrangler deploy --dry-run` で、`./dist` を静的アセットとして読めることを確かめた | ― |
| Worker の入口ファイル | 確定：`src/worker.ts`（coding-guide §2.1） | ― |
| マイグレーションのフォルダ構成 | 確定：`migrations`。drizzle-kit 0.31.11 は平らな形（`migrations/0000_<名前>.sql`）で出力し、wrangler がそのまま読めることを確かめた（Issue #18）。`migrations_pattern` は要らない | ― |
| Node.js のバージョン | 確定：`.node-version` の `24`。`deploy.yml` と `ci.yml` は、このファイルを読む | ― |
| カスタムドメイン | 確認済み（2026-12-08、PR #33・#34）：Cloudflare ダッシュボードで Custom Domain を割り当て、`wrangler.toml` には `route` / `routes` を書かず `workers_dev = false` と `preview_urls = false` のみを設定する（本書 手順 5・6）。初回デプロイと再デプロイの両方で Custom Domain が `Active` のまま維持され、`workers.dev` とプレビュー URL が無効のままであることを実機で確かめた | ― |
| Access の JWT 検証用設定値の渡し方 | 確認済み（2026-12-08、PR #32・#34）：Worker の Secrets（`ACCESS_TEAM_DOMAIN`・`ACCESS_AUD`）を Cloudflare ダッシュボードから登録する（本書 手順 7）。再デプロイ後も Secrets が保持され、未認証・未許可メールが Access で遮断されること、およびログイン後に初回セットアップ・カテゴリ登録・支出 1 件記録の API が通ることを実機で確かめた | ― |
| API トークンの最小権限 | テンプレート＋D1 Edit で案内している。どこまで削れるかは未確認 | 段階 5 完了後（トークン見直し時） |
| `wrangler deploy` のログに出る情報 | 確認済み（2026-12-08）：`workers_dev = false`・`preview_urls = false`・`routes` なしの構成では、初回・再デプロイとも `No targets deployed for poitto` が出力され、カスタムドメイン名・`workers.dev`・Worker Secrets の名前と値は公開 Actions ログに出なかった。`D1_DATABASE_ID`・`CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID` も `***` で伏せ字になることを確かめた | ― |
| 精算リマインダーの本番配信 | 未確認：VAPID 鍵の本番登録、デプロイ用 API トークンで Cron Triggers を登録できること、Cron が 09:00 JST に動くこと、iPhone のホーム画面に追加した PWA で通知を受け取れることは、本番で確かめていない | 通知を有効にするとき |
| iPhone ショートカットの本番接続・Access バイパス | 未確認（PR #47 で実装済み）：`SHORTCUT_TOKEN` の本番登録、`/api/shortcut/expenses` のみの Access バイパス設定、他 API が引き続き Access で保護されること、および iPhone 実機からの登録・同一 ID 再送の確認は本番で未実施 | PR #47・#48 マージ後の本番設定時 |
| データを空にしてやり直す手順（本書 §4.5） | 未確認：新 15 表の削除順は、ローカルの SQLite 3.45 で外部キーの検査を有効にし、閉じたサイクルを含むダミーデータに対して手順 2〜4 を流して確かめた（旧 12 表では手順 2〜5 まで確認済み）。本番の D1 では、まだ実行していない | 初めて本番で実行するとき |

## 7. 提案：PR ごとのプレビュー（未採用）

PR ごとに、本番とは別の URL で動作確認できる環境を出すことはできる。ただし、いまは採用しない案として、ここに残す。

採用しない理由は、D1 の扱いが決まっていないためである。プレビューが本番と同じ `wrangler.toml` を使うと、本番の D1 につながる。PR のコードが本番データを書き換えうる。

採用するなら、少なくとも次の 3 点を先に決める必要がある。

1. プレビュー用の D1 を別に作り、ダミーデータだけを入れる（Free プランの上限は 10 データベース）。
2. プレビューの URL にも Cloudflare Access をかける。
3. プレビュー用の D1 に、PR のマイグレーションをどう当て、どう片付けるか。

個人利用で、利用者も開発者も 1 人であることを考えると、当面はローカルの `wrangler dev` で十分だと思います。
