# ぽいっとすいーぷ API

- **OpenAPI Version:** `3.1.0`
- **API Version:** `0`

コードから生成した API の定義。失敗の種類と状態コードの対応は docs/domain-design.md §8 にある。

## Contents

**Operations**

- [POST /api/shortcut/expenses](#scalar-operation-post-apishortcutexpenses)
- [GET /api/statement](#scalar-operation-get-apistatement)
- [GET /api/push-subscriptions/public-key](#scalar-operation-get-apipush-subscriptionspublic-key)
- [POST /api/push-subscriptions](#scalar-operation-post-apipush-subscriptions)
- [DELETE /api/push-subscriptions](#scalar-operation-delete-apipush-subscriptions)
- [GET /api/setup/first-cycle](#scalar-operation-get-apisetupfirst-cycle)
- [POST /api/setup](#scalar-operation-post-apisetup)
- [GET /api/budget-boxes](#scalar-operation-get-apibudget-boxes)
- [PUT /api/budget-boxes](#scalar-operation-put-apibudget-boxes)
- [GET /api/categories](#scalar-operation-get-apicategories)
- [PUT /api/categories](#scalar-operation-put-apicategories)
- [GET /api/cards](#scalar-operation-get-apicards)
- [PUT /api/cards](#scalar-operation-put-apicards)
- [GET /api/expenses](#scalar-operation-get-apiexpenses)
- [POST /api/expenses](#scalar-operation-post-apiexpenses)
- [DELETE /api/expenses/{id}](#scalar-operation-delete-apiexpensesid)
- [PATCH /api/expenses/{id}](#scalar-operation-patch-apiexpensesid)
- [GET /api/dashboard](#scalar-operation-get-apidashboard)
- [GET /api/plan](#scalar-operation-get-apiplan)
- [PUT /api/plan](#scalar-operation-put-apiplan)
- [POST /api/plan/preview](#scalar-operation-post-apiplanpreview)
- [GET /api/recurring-costs](#scalar-operation-get-apirecurring-costs)
- [PUT /api/recurring-costs](#scalar-operation-put-apirecurring-costs)
- [GET /api/recurring-costs/markdown](#scalar-operation-get-apirecurring-costsmarkdown)
- [GET /api/settings](#scalar-operation-get-apisettings)
- [PUT /api/settings](#scalar-operation-put-apisettings)
- [POST /api/settlement/draft/complete](#scalar-operation-post-apisettlementdraftcomplete)
- [POST /api/settlements/latest/undo](#scalar-operation-post-apisettlementslatestundo)
- [GET /api/settlement/draft](#scalar-operation-get-apisettlementdraft)
- [POST /api/settlement/draft](#scalar-operation-post-apisettlementdraft)
- [PUT /api/settlement/draft/steps/{step}](#scalar-operation-put-apisettlementdraftstepsstep)
- [GET /api/settlements](#scalar-operation-get-apisettlements)
- [PATCH /api/settlements/{id}/transfers/{transferId}](#scalar-operation-patch-apisettlementsidtransferstransferid)

**Schemas**

- [ApiError](#scalar-schema-apierror)

## Operations

<a id="scalar-operation-post-apishortcutexpenses"></a>

### ショートカットから支出を記録する

- **Method:** `POST`
- **Path:** `/api/shortcut/expenses`
- **Operation ID:** `postApiShortcutExpenses`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
- **`category`**: `string | null`, maxLength: `50`
- **`clientRequestId`**: `string | null`, maxLength: `200`
- **`memo`**: `string | null`, maxLength: `200`

#### Responses

##### 200 同じ clientRequestId で記録済みの支出（二重送信）

**Content type:** `application/json`

no additional properties

- **`categoryName` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`duplicated` (required)**: `boolean`
- **`expense` (required)**: `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`categoryId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`createdAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`fromSavings` (required)**: `boolean`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`memo` (required)**: `null`
  - **`occurredOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`pointsUsed` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`source` (required)**: `string`, possible values: `"web", "shortcut"`

##### 201 記録した支出

**Content type:** `application/json`

no additional properties

- **`categoryName` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`duplicated` (required)**: `boolean`
- **`expense` (required)**: `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`categoryId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`createdAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`fromSavings` (required)**: `boolean`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`memo` (required)**: `null`
  - **`occurredOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`pointsUsed` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`source` (required)**: `string`, possible values: `"web", "shortcut"`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apistatement"></a>

### 明細を Markdown で出力する

- **Method:** `GET`
- **Path:** `/api/statement`
- **Operation ID:** `getApiStatement`

#### Query parameters

- **`cycleId` (required)**: `string`, pattern: `^[1-9][0-9]*$`

#### Responses

##### 200 明細

**Content type:** `application/json`

no additional properties

- **`markdown` (required)**: `string`, minLength: `1`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apipush-subscriptionspublic-key"></a>

### 端末で購読するときに使う VAPID の公開鍵を返す

- **Method:** `GET`
- **Path:** `/api/push-subscriptions/public-key`
- **Operation ID:** `getApiPushSubscriptionsPublicKey`

#### Responses

##### 200 公開鍵。未登録か形が正しくなければ null

**Content type:** `application/json`

no additional properties

- **`publicKey` (required)**: `string | null`, pattern: `^B[A-Za-z0-9_-]{86}$`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-post-apipush-subscriptions"></a>

### プッシュ通知の購読を登録する

- **Method:** `POST`
- **Path:** `/api/push-subscriptions`
- **Operation ID:** `postApiPushSubscriptions`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`endpoint` (required)**: `string`, format: `uri`, maxLength: `2048`
- **`keys` (required)**: `object`, no additional properties
  - **`auth` (required)**: `string`, maxLength: `200`, pattern: `^[A-Za-z0-9_-]+$`
  - **`p256dh` (required)**: `string`, maxLength: `200`, pattern: `^[A-Za-z0-9_-]+$`
- **`expirationTime`**: `number | null`

#### Responses

##### 204 登録した

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-delete-apipush-subscriptions"></a>

### プッシュ通知の購読を削除する

- **Method:** `DELETE`
- **Path:** `/api/push-subscriptions`
- **Operation ID:** `deleteApiPushSubscriptions`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`endpoint` (required)**: `string`, format: `uri`, maxLength: `2048`

#### Responses

##### 204 削除した

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apisetupfirst-cycle"></a>

### 初回サイクルの今日・目安日・日数

- **Method:** `GET`
- **Path:** `/api/setup/first-cycle`
- **Operation ID:** `getApiSetupFirstCycle`

#### Query parameters

- **`payday` (required)**: `string`, pattern: `^[1-9][0-9]?$`

#### Responses

##### 200 今セットアップしたときの初回サイクル

**Content type:** `application/json`

no additional properties

- **`days` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`settlementTargetDate` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
- **`today` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
- **`weekdays` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-post-apisetup"></a>

### 初回セットアップ

- **Method:** `POST`
- **Path:** `/api/setup`
- **Operation ID:** `postApiSetup`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`balances` (required)**: `object`, no additional properties
  - **`cards` (required)**: `array`, maxItems: `10`

    **Items:**

    no additional properties
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`firstCycleOtherAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`lunchDailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`otherCycleAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`payday` (required)**: `integer`, minimum: `1`, maximum: `31`

#### Responses

##### 201 作った設定と初回サイクル

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`cards` (required)**: `array`

  **Items:**

  no additional properties
  - **`archived` (required)**: `boolean`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`cycle` (required)**: `object`, no additional properties
  - **`boxes` (required)**: `array`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`kind` (required)**: `string`, const: `"weekday"`
    - `object`, no additional properties
      - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - **`kind` (required)**: `string`, const: `"period"`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`openingNetBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`startedAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
- **`settings` (required)**: `object`, no additional properties
  - **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`payday` (required)**: `integer`, minimum: `1`, maximum: `31`
  - **`pushEnabled` (required)**: `boolean`
  - **`reminderOffsetDays` (required)**: `integer`, minimum: `0`, maximum: `27`
  - **`shortcutDefaultCategoryId` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
  - **`sweepRule` (required)**

    **One of:**
    - `object`, no additional properties
      - **`kind` (required)**: `string`, const: `"savings_only"`
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
      - **`kind` (required)**: `string`, const: `"fixed"`
      - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - `object`, no additional properties
      - **`kind` (required)**: `string`, const: `"ratio"`
      - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apibudget-boxes"></a>

### 予算の枠の一覧

- **Method:** `GET`
- **Path:** `/api/budget-boxes`
- **Operation ID:** `getApiBudgetBoxes`

#### Responses

##### 200 予算の枠の一覧

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-put-apibudget-boxes"></a>

### 予算の枠の一覧を更新する

- **Method:** `PUT`
- **Path:** `/api/budget-boxes`
- **Operation ID:** `putApiBudgetBoxes`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`, maxItems: `100`

  **Items:**

  no additional properties
  - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

#### Responses

##### 200 更新後の一覧

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apicategories"></a>

### カテゴリの一覧

- **Method:** `GET`
- **Path:** `/api/categories`
- **Operation ID:** `getApiCategories`

#### Responses

##### 200 カテゴリの一覧

**Content type:** `application/json`

no additional properties

- **`categories` (required)**: `array`

  **Items:**

  no additional properties
  - **`archived` (required)**: `boolean`
  - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-put-apicategories"></a>

### カテゴリの一覧を更新する

- **Method:** `PUT`
- **Path:** `/api/categories`
- **Operation ID:** `putApiCategories`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`categories` (required)**: `array`, maxItems: `100`

  **Items:**

  no additional properties
  - **`archived` (required)**: `boolean`
  - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`id` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

#### Responses

##### 200 更新後の一覧

**Content type:** `application/json`

no additional properties

- **`categories` (required)**: `array`

  **Items:**

  no additional properties
  - **`archived` (required)**: `boolean`
  - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apicards"></a>

### カードの一覧

- **Method:** `GET`
- **Path:** `/api/cards`
- **Operation ID:** `getApiCards`

#### Responses

##### 200 カードの一覧

**Content type:** `application/json`

no additional properties

- **`cards` (required)**: `array`

  **Items:**

  no additional properties
  - **`archived` (required)**: `boolean`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-put-apicards"></a>

### カードの一覧を更新する

- **Method:** `PUT`
- **Path:** `/api/cards`
- **Operation ID:** `putApiCards`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`cards` (required)**: `array`, maxItems: `100`

  **Items:**

  no additional properties
  - **`archived` (required)**: `boolean`
  - **`id` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

#### Responses

##### 200 更新後の一覧

**Content type:** `application/json`

no additional properties

- **`cards` (required)**: `array`

  **Items:**

  no additional properties
  - **`archived` (required)**: `boolean`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apiexpenses"></a>

### 今のサイクルの支出の一覧

- **Method:** `GET`
- **Path:** `/api/expenses`
- **Operation ID:** `getApiExpenses`

#### Responses

##### 200 支出の一覧

**Content type:** `application/json`

no additional properties

- **`expenses` (required)**: `array`

  **Items:**

  no additional properties
  - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`categoryId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`createdAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`fromSavings` (required)**: `boolean`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`memo` (required)**: `null`
  - **`occurredOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`pointsUsed` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`source` (required)**: `string`, possible values: `"web", "shortcut"`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-post-apiexpenses"></a>

### 支出を記録する

- **Method:** `POST`
- **Path:** `/api/expenses`
- **Operation ID:** `postApiExpenses`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`categoryId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`fromSavings`**: `boolean`
- **`memo`**: `string | null`, maxLength: `200`
- **`occurredOn`**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
- **`pointsUsed`**: `integer`, minimum: `0`, maximum: `100000000`

#### Responses

##### 201 記録した支出

**Content type:** `application/json`

no additional properties

- **`box` (required)**

  **One of:**
  - `object`, no additional properties
    - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`carriedOver` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`overflowToday` (required)**: `object | null`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`fromBoxName` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`today` (required)**

      **One of:**
      - `object`, no additional properties
        - **`kind` (required)**: `string`, const: `"weekday"`
        - **`remaining` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - `object`, no additional properties
        - **`kind` (required)**: `string`, const: `"not_weekday"`
  - `object`, no additional properties
    - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`cycleRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`dailyGuide` (required)**: `integer | null`, minimum: `0`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`overflowReceived` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`weekAllowance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`weekAllowanceChange` (required)**: `integer | null`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`weekRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
- **`expense` (required)**: `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`categoryId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`createdAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`fromSavings` (required)**: `boolean`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`memo` (required)**: `null`
  - **`occurredOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`pointsUsed` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`source` (required)**: `string`, possible values: `"web", "shortcut"`
- **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-delete-apiexpensesid"></a>

### 支出を削除する

- **Method:** `DELETE`
- **Path:** `/api/expenses/{id}`
- **Operation ID:** `deleteApiExpensesById`

#### Path parameters

- **`id` (required)**: `string`, pattern: `^[1-9][0-9]*$`

#### Responses

##### 204 削除した

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-patch-apiexpensesid"></a>

### 支出を修正する

- **Method:** `PATCH`
- **Path:** `/api/expenses/{id}`
- **Operation ID:** `patchApiExpensesById`

#### Path parameters

- **`id` (required)**: `string`, pattern: `^[1-9][0-9]*$`

#### Request body

**Content type:** `application/json`

no additional properties

- **`amount`**: `integer`, minimum: `0`, maximum: `100000000`
- **`categoryId`**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`fromSavings`**: `boolean`
- **`memo`**: `string | null`, maxLength: `200`
- **`occurredOn`**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
- **`pointsUsed`**: `integer`, minimum: `0`, maximum: `100000000`

#### Responses

##### 200 修正後の支出

**Content type:** `application/json`

no additional properties

- **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`categoryId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`createdAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
- **`fromSavings` (required)**: `boolean`
- **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`memo` (required)**: `null`
- **`occurredOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
- **`pointsUsed` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`source` (required)**: `string`, possible values: `"web", "shortcut"`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apidashboard"></a>

### ダッシュボード

- **Method:** `GET`
- **Path:** `/api/dashboard`
- **Operation ID:** `getApiDashboard`

#### Responses

##### 200 今のサイクルの枠と残り

**Content type:** `application/json`

no additional properties

- **`boxes` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`carriedOver` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`overflowToday` (required)**: `object | null`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`fromBoxName` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`today` (required)**

      **One of:**
      - `object`, no additional properties
        - **`kind` (required)**: `string`, const: `"weekday"`
        - **`remaining` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - `object`, no additional properties
        - **`kind` (required)**: `string`, const: `"not_weekday"`
  - `object`, no additional properties
    - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`cycleRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`dailyGuide` (required)**: `integer | null`, minimum: `0`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`overflowReceived` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`weekAllowance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`weekAllowanceChange` (required)**: `integer | null`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`weekRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
- **`cycleId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`cycleStartedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
- **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
- **`settlementDue` (required)**: `boolean`
- **`settlementTargetDate` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
- **`today` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apiplan"></a>

### 1か月の計画

- **Method:** `GET`
- **Path:** `/api/plan`
- **Operation ID:** `getApiPlan`

#### Responses

##### 200 保存済みの値での 1か月の計画と前回の実績

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`budgetBoxTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
- **`period` (required)**: `object`, no additional properties
  - **`end` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`start` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`weekdays` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
- **`previousActual` (required)**: `object | null`, no additional properties
  - **`completedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`recurringCostTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`startedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`variableTotal` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
- **`recurringCosts` (required)**: `object`, no additional properties
  - **`includedCount` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - **`occasional` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
  - **`total` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`unestimatedVariables` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`surplus` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-put-apiplan"></a>

### 1か月の計画を保存する

- **Method:** `PUT`
- **Path:** `/api/plan`
- **Operation ID:** `putApiPlan`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`, maxItems: `100`

  **Items:**

  no additional properties
  - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`

#### Responses

##### 200 保存後の 1か月の計画

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`budgetBoxTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
- **`period` (required)**: `object`, no additional properties
  - **`end` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`start` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`weekdays` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
- **`previousActual` (required)**: `object | null`, no additional properties
  - **`completedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`recurringCostTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`startedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`variableTotal` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
- **`recurringCosts` (required)**: `object`, no additional properties
  - **`includedCount` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - **`occasional` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
  - **`total` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`unestimatedVariables` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`surplus` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-post-apiplanpreview"></a>

### 1か月の計画を保存せずに計算する

- **Method:** `POST`
- **Path:** `/api/plan/preview`
- **Operation ID:** `postApiPlanPreview`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`, maxItems: `100`

  **Items:**

  no additional properties
  - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`

#### Responses

##### 200 編集中の給料と枠の額での計算結果

**Content type:** `application/json`

no additional properties

- **`budgetBoxes` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`dailyAmount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"weekday"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`cycleAmount` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"period"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`budgetBoxTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
- **`period` (required)**: `object`, no additional properties
  - **`end` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`start` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`weekdays` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
- **`previousActual` (required)**: `object | null`, no additional properties
  - **`completedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`recurringCostTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`startedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`variableTotal` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
- **`recurringCosts` (required)**: `object`, no additional properties
  - **`includedCount` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - **`occasional` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
  - **`total` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`unestimatedVariables` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`surplus` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apirecurring-costs"></a>

### 定期支出の一覧

- **Method:** `GET`
- **Path:** `/api/recurring-costs`
- **Operation ID:** `getApiRecurringCosts`

#### Responses

##### 200 定期支出の一覧

**Content type:** `application/json`

no additional properties

- **`recurringCosts` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeAmount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`installment` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`intervalMonths` (required)**: `integer`, minimum: `2`, maximum: `60`
    - **`kind` (required)**: `string`, const: `"annual_reserve"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`nextChargeDate` (required)**: `string | null`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
    - **`nextChargeMonth` (required)**: `object | null`, no additional properties
      - **`month` (required)**: `integer`, minimum: `1`, maximum: `12`
      - **`year` (required)**: `integer`, minimum: `1900`, maximum: `9999`
    - **`renewalMonth` (required)**: `integer`, minimum: `1`, maximum: `12`
    - **`renewalYear` (required)**: `integer | null`, minimum: `1900`, maximum: `9999`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"variable"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"occasional"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
- **`today` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-put-apirecurring-costs"></a>

### 定期支出の一覧を更新する

- **Method:** `PUT`
- **Path:** `/api/recurring-costs`
- **Operation ID:** `putApiRecurringCosts`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`recurringCosts` (required)**: `array`, maxItems: `100`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeAmount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
    - **`intervalMonths` (required)**: `integer`, minimum: `2`, maximum: `60`
    - **`kind` (required)**: `string`, const: `"annual_reserve"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`renewalMonth` (required)**: `integer`, minimum: `1`, maximum: `12`
    - **`renewalYear` (required)**: `integer | null`, minimum: `1900`, maximum: `9999`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"variable"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"occasional"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`

#### Responses

##### 200 更新後の一覧

**Content type:** `application/json`

no additional properties

- **`recurringCosts` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeAmount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`installment` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`intervalMonths` (required)**: `integer`, minimum: `2`, maximum: `60`
    - **`kind` (required)**: `string`, const: `"annual_reserve"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`nextChargeDate` (required)**: `string | null`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
    - **`nextChargeMonth` (required)**: `object | null`, no additional properties
      - **`month` (required)**: `integer`, minimum: `1`, maximum: `12`
      - **`year` (required)**: `integer`, minimum: `1900`, maximum: `9999`
    - **`renewalMonth` (required)**: `integer`, minimum: `1`, maximum: `12`
    - **`renewalYear` (required)**: `integer | null`, minimum: `1900`, maximum: `9999`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"variable"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
  - `object`, no additional properties
    - **`archived` (required)**: `boolean`
    - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
    - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"occasional"`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`referenceAmount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
- **`today` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apirecurring-costsmarkdown"></a>

### 定期支出マスタを Markdown で出力する

- **Method:** `GET`
- **Path:** `/api/recurring-costs/markdown`
- **Operation ID:** `getApiRecurringCostsMarkdown`

#### Responses

##### 200 定期支出マスタの Markdown

**Content type:** `application/json`

no additional properties

- **`markdown` (required)**: `string`, minLength: `1`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apisettings"></a>

### 設定

- **Method:** `GET`
- **Path:** `/api/settings`
- **Operation ID:** `getApiSettings`

#### Responses

##### 200 設定

**Content type:** `application/json`

no additional properties

- **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`payday` (required)**: `integer`, minimum: `1`, maximum: `31`
- **`pushEnabled` (required)**: `boolean`
- **`reminderOffsetDays` (required)**: `integer`, minimum: `0`, maximum: `27`
- **`shortcutDefaultCategoryId` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
- **`sweepRule` (required)**

  **One of:**
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"savings_only"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"ratio"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-put-apisettings"></a>

### 設定を更新する

- **Method:** `PUT`
- **Path:** `/api/settings`
- **Operation ID:** `putApiSettings`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`payday` (required)**: `integer`, minimum: `1`, maximum: `31`
- **`pushEnabled` (required)**: `boolean`
- **`reminderOffsetDays` (required)**: `integer`, minimum: `0`, maximum: `27`
- **`shortcutDefaultCategoryId` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
- **`sweepRule` (required)**

  **One of:**
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"savings_only"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"ratio"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

#### Responses

##### 200 更新後の設定

**Content type:** `application/json`

no additional properties

- **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`payday` (required)**: `integer`, minimum: `1`, maximum: `31`
- **`pushEnabled` (required)**: `boolean`
- **`reminderOffsetDays` (required)**: `integer`, minimum: `0`, maximum: `27`
- **`shortcutDefaultCategoryId` (required)**: `integer | null`, minimum: `1`, maximum: `9007199254740991`
- **`sweepRule` (required)**

  **One of:**
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"savings_only"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"ratio"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-post-apisettlementdraftcomplete"></a>

### 精算を確定する

- **Method:** `POST`
- **Path:** `/api/settlement/draft/complete`
- **Operation ID:** `postApiSettlementDraftComplete`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`acknowledged` (required)**: `object`, no additional properties
  - **`lowVariable` (required)**: `boolean`
  - **`samePayPeriod` (required)**: `boolean`
  - **`unrecorded` (required)**: `boolean`

#### Responses

##### 200 完了した精算

**Content type:** `application/json`

no additional properties

- **`budgetLeftover` (required)**: `object`, no additional properties
  - **`boxes` (required)**: `array`

    **Items:**

    no additional properties
    - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`leftover` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - **`total` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`unrecorded` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
- **`completedAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
- **`cycleId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`input` (required)**: `object`, no additional properties
  - **`balances` (required)**: `object`, no additional properties
    - **`cards` (required)**: `array`

      **Items:**

      no additional properties
      - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`costLines` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`source` (required)**

      **One of:**
      - `object`, no additional properties
        - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
        - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
        - **`kind` (required)**: `string`, const: `"recurring_cost"`
        - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
        - **`ruleKind` (required)**: `string`, possible values: `"fixed", "annual_reserve", "variable", "occasional"`
      - `object`, no additional properties
        - **`kind` (required)**: `string`, const: `"adhoc"`
  - **`extraIncome` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncomeMemo` (required)**: `null`
  - **`nextVariableBudget` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- **`payMonth` (required)**: `object | null`, no additional properties
  - **`month` (required)**: `integer`, minimum: `1`, maximum: `12`
  - **`year` (required)**: `integer`, minimum: `1900`, maximum: `9999`
- **`result` (required)**: `object`, no additional properties
  - **`allocation` (required)**

    **One of:**
    - `object`, no additional properties
      - **`extraRepayment` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`kind` (required)**: `string`, const: `"surplus"`
      - **`savings` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
    - `object`, no additional properties
      - **`kind` (required)**: `string`, const: `"deficit"`
      - **`shortfall` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`chargedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - **`debitRefill` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`expectedNetBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`flowSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
  - **`mainRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`mainRequired` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - **`netBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`previousOutflow` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`savingsNet` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`sweepReduction` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`totalSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`unreflectedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
- **`startedAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
- **`transfers` (required)**: `array`

  **Items:**

  **One of:**
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"debit_refill"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"debit_return"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"extra_repayment"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"savings"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"savings_withdrawal"`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-post-apisettlementslatestundo"></a>

### 直近の精算を取り消す

- **Method:** `POST`
- **Path:** `/api/settlements/latest/undo`
- **Operation ID:** `postApiSettlementsLatestUndo`

#### Request body

**Content type:** `application/json`

`object`, no additional properties

#### Responses

##### 200 下書きに戻した精算

**Content type:** `application/json`

no additional properties

- **`currentStep` (required)**: `integer`, minimum: `1`, maximum: `5`
- **`cycleId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`isFirstSettlement` (required)**: `boolean`
- **`nextVariableBudget` (required)**: `integer | null`, minimum: `0`, maximum: `1000000000000`
- **`preview` (required)**

  **One of:**
  - `object`, no additional properties
    - **`chargesToday` (required)**: `array`

      **Items:**

      no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"ready"`
    - **`needsUnrecordedConfirmation` (required)**: `boolean`
    - **`result` (required)**: `object`, no additional properties
      - **`allocation` (required)**

        **One of:**
        - `object`, no additional properties
          - **`extraRepayment` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"surplus"`
          - **`savings` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"deficit"`
          - **`shortfall` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`chargedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`debitRefill` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`expectedNetBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`flowSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - **`mainRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`mainRequired` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`netBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`previousOutflow` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`savingsNet` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`sweepReduction` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`totalSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`transfers` (required)**: `array`

        **Items:**

        **One of:**
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_refill"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_return"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"extra_repayment"`
          - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings_withdrawal"`
      - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`unreflectedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - `object`, no additional properties
    - **`errors` (required)**: `array`, minItems: `1`

      **Items:**

      **One of:**
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CycleMismatch"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SalaryMissing"`
      - `object`, no additional properties
        - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
        - **`type` (required)**: `string`, const: `"CostLineUnconfirmed"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CostTotalOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"VariableBudgetOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesMissing"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesStale"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesCardsChanged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"LowVariableNotAcknowledged"`
        - **`warnings` (required)**: `array`, minItems: `1`

          **Items:**

          no additional properties
          - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
          - **`previous` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SamePayPeriodNotAcknowledged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"UnrecordedNotAcknowledged"`
        - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"not_ready"`
- **`samePayPeriod` (required)**: `boolean`
- **`step1` (required)**: `object`, no additional properties
  - **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncome` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncomeMemo` (required)**: `null`
  - **`salary` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
- **`step2` (required)**: `object`, no additional properties
  - **`lines` (required)**: `array`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`edited` (required)**: `boolean`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**

        **One of:**
        - `object`, no additional properties
          - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
          - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
          - **`kind` (required)**: `string`, const: `"recurring_cost"`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`ruleKind` (required)**: `string`, possible values: `"fixed", "annual_reserve", "variable", "occasional"`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"adhoc"`
      - **`state` (required)**: `string`, const: `"confirmed"`
    - `object`, no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**: `object`, no additional properties
        - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
        - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
        - **`kind` (required)**: `string`, const: `"recurring_cost"`
        - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
        - **`ruleKind` (required)**: `string`, const: `"variable"`
      - **`state` (required)**: `string`, const: `"unconfirmed"`
  - **`occasionalHints` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`previousActuals` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`renewalReminders` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
- **`step3` (required)**: `object`, no additional properties
  - **`activeCards` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - **`balances` (required)**: `object | null`, no additional properties
    - **`cards` (required)**: `array`

      **Items:**

      no additional properties
      - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`cardsChanged` (required)**: `boolean`
  - **`recentCharges` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
    - **`chargedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`unreflected` (required)**: `boolean`
  - **`stale` (required)**: `boolean`
- **`sweepRule` (required)**

  **One of:**
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"savings_only"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"ratio"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apisettlementdraft"></a>

### 精算の下書き

- **Method:** `GET`
- **Path:** `/api/settlement/draft`
- **Operation ID:** `getApiSettlementDraft`

#### Responses

##### 200 精算の下書き

**Content type:** `application/json`

no additional properties

- **`currentStep` (required)**: `integer`, minimum: `1`, maximum: `5`
- **`cycleId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`isFirstSettlement` (required)**: `boolean`
- **`nextVariableBudget` (required)**: `integer | null`, minimum: `0`, maximum: `1000000000000`
- **`preview` (required)**

  **One of:**
  - `object`, no additional properties
    - **`chargesToday` (required)**: `array`

      **Items:**

      no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"ready"`
    - **`needsUnrecordedConfirmation` (required)**: `boolean`
    - **`result` (required)**: `object`, no additional properties
      - **`allocation` (required)**

        **One of:**
        - `object`, no additional properties
          - **`extraRepayment` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"surplus"`
          - **`savings` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"deficit"`
          - **`shortfall` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`chargedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`debitRefill` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`expectedNetBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`flowSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - **`mainRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`mainRequired` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`netBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`previousOutflow` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`savingsNet` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`sweepReduction` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`totalSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`transfers` (required)**: `array`

        **Items:**

        **One of:**
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_refill"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_return"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"extra_repayment"`
          - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings_withdrawal"`
      - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`unreflectedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - `object`, no additional properties
    - **`errors` (required)**: `array`, minItems: `1`

      **Items:**

      **One of:**
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CycleMismatch"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SalaryMissing"`
      - `object`, no additional properties
        - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
        - **`type` (required)**: `string`, const: `"CostLineUnconfirmed"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CostTotalOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"VariableBudgetOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesMissing"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesStale"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesCardsChanged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"LowVariableNotAcknowledged"`
        - **`warnings` (required)**: `array`, minItems: `1`

          **Items:**

          no additional properties
          - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
          - **`previous` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SamePayPeriodNotAcknowledged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"UnrecordedNotAcknowledged"`
        - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"not_ready"`
- **`samePayPeriod` (required)**: `boolean`
- **`step1` (required)**: `object`, no additional properties
  - **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncome` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncomeMemo` (required)**: `null`
  - **`salary` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
- **`step2` (required)**: `object`, no additional properties
  - **`lines` (required)**: `array`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`edited` (required)**: `boolean`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**

        **One of:**
        - `object`, no additional properties
          - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
          - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
          - **`kind` (required)**: `string`, const: `"recurring_cost"`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`ruleKind` (required)**: `string`, possible values: `"fixed", "annual_reserve", "variable", "occasional"`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"adhoc"`
      - **`state` (required)**: `string`, const: `"confirmed"`
    - `object`, no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**: `object`, no additional properties
        - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
        - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
        - **`kind` (required)**: `string`, const: `"recurring_cost"`
        - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
        - **`ruleKind` (required)**: `string`, const: `"variable"`
      - **`state` (required)**: `string`, const: `"unconfirmed"`
  - **`occasionalHints` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`previousActuals` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`renewalReminders` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
- **`step3` (required)**: `object`, no additional properties
  - **`activeCards` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - **`balances` (required)**: `object | null`, no additional properties
    - **`cards` (required)**: `array`

      **Items:**

      no additional properties
      - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`cardsChanged` (required)**: `boolean`
  - **`recentCharges` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
    - **`chargedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`unreflected` (required)**: `boolean`
  - **`stale` (required)**: `boolean`
- **`sweepRule` (required)**

  **One of:**
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"savings_only"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"ratio"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-post-apisettlementdraft"></a>

### 精算を始める（下書きを作る・再開する）

- **Method:** `POST`
- **Path:** `/api/settlement/draft`
- **Operation ID:** `postApiSettlementDraft`

#### Request body

**Content type:** `application/json`

`object`, no additional properties

#### Responses

##### 200 精算の下書き

**Content type:** `application/json`

no additional properties

- **`currentStep` (required)**: `integer`, minimum: `1`, maximum: `5`
- **`cycleId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`isFirstSettlement` (required)**: `boolean`
- **`nextVariableBudget` (required)**: `integer | null`, minimum: `0`, maximum: `1000000000000`
- **`preview` (required)**

  **One of:**
  - `object`, no additional properties
    - **`chargesToday` (required)**: `array`

      **Items:**

      no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"ready"`
    - **`needsUnrecordedConfirmation` (required)**: `boolean`
    - **`result` (required)**: `object`, no additional properties
      - **`allocation` (required)**

        **One of:**
        - `object`, no additional properties
          - **`extraRepayment` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"surplus"`
          - **`savings` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"deficit"`
          - **`shortfall` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`chargedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`debitRefill` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`expectedNetBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`flowSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - **`mainRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`mainRequired` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`netBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`previousOutflow` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`savingsNet` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`sweepReduction` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`totalSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`transfers` (required)**: `array`

        **Items:**

        **One of:**
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_refill"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_return"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"extra_repayment"`
          - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings_withdrawal"`
      - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`unreflectedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - `object`, no additional properties
    - **`errors` (required)**: `array`, minItems: `1`

      **Items:**

      **One of:**
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CycleMismatch"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SalaryMissing"`
      - `object`, no additional properties
        - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
        - **`type` (required)**: `string`, const: `"CostLineUnconfirmed"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CostTotalOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"VariableBudgetOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesMissing"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesStale"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesCardsChanged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"LowVariableNotAcknowledged"`
        - **`warnings` (required)**: `array`, minItems: `1`

          **Items:**

          no additional properties
          - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
          - **`previous` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SamePayPeriodNotAcknowledged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"UnrecordedNotAcknowledged"`
        - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"not_ready"`
- **`samePayPeriod` (required)**: `boolean`
- **`step1` (required)**: `object`, no additional properties
  - **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncome` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncomeMemo` (required)**: `null`
  - **`salary` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
- **`step2` (required)**: `object`, no additional properties
  - **`lines` (required)**: `array`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`edited` (required)**: `boolean`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**

        **One of:**
        - `object`, no additional properties
          - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
          - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
          - **`kind` (required)**: `string`, const: `"recurring_cost"`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`ruleKind` (required)**: `string`, possible values: `"fixed", "annual_reserve", "variable", "occasional"`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"adhoc"`
      - **`state` (required)**: `string`, const: `"confirmed"`
    - `object`, no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**: `object`, no additional properties
        - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
        - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
        - **`kind` (required)**: `string`, const: `"recurring_cost"`
        - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
        - **`ruleKind` (required)**: `string`, const: `"variable"`
      - **`state` (required)**: `string`, const: `"unconfirmed"`
  - **`occasionalHints` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`previousActuals` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`renewalReminders` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
- **`step3` (required)**: `object`, no additional properties
  - **`activeCards` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - **`balances` (required)**: `object | null`, no additional properties
    - **`cards` (required)**: `array`

      **Items:**

      no additional properties
      - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`cardsChanged` (required)**: `boolean`
  - **`recentCharges` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
    - **`chargedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`unreflected` (required)**: `boolean`
  - **`stale` (required)**: `boolean`
- **`sweepRule` (required)**

  **One of:**
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"savings_only"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"ratio"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-put-apisettlementdraftstepsstep"></a>

### 精算のステップを保存する

- **Method:** `PUT`
- **Path:** `/api/settlement/draft/steps/{step}`
- **Operation ID:** `putApiSettlementDraftStepsByStep`

#### Path parameters

- **`step` (required)**: `string`, possible values: `"1", "2", "3"`

#### Request body

**Required:** `true`

**Content type:** `application/json`

**Any of:**

- `object`, no additional properties
  - **`extraIncome` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncomeMemo` (required)**: `string | null`, maxLength: `200`
  - **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
- `object`, no additional properties
  - **`lines` (required)**: `array`, maxItems: `200`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`amount` (required)**

        **One of:**
        - `object`, no additional properties
          - **`entry` (required)**: `string`, const: `"master"`
        - `object`, no additional properties
          - **`entry` (required)**: `string`, const: `"manual"`
          - **`value` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`kind` (required)**: `string`, const: `"recurring_cost"`
      - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`kind` (required)**: `string`, const: `"adhoc"`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
- `object`, no additional properties
  - **`cards` (required)**: `array`, maxItems: `10`

    **Items:**

    no additional properties
    - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`unreflectedCostIds` (required)**: `array`, maxItems: `200`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`

#### Responses

##### 200 保存後の下書き

**Content type:** `application/json`

no additional properties

- **`currentStep` (required)**: `integer`, minimum: `1`, maximum: `5`
- **`cycleId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
- **`isFirstSettlement` (required)**: `boolean`
- **`nextVariableBudget` (required)**: `integer | null`, minimum: `0`, maximum: `1000000000000`
- **`preview` (required)**

  **One of:**
  - `object`, no additional properties
    - **`chargesToday` (required)**: `array`

      **Items:**

      no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"ready"`
    - **`needsUnrecordedConfirmation` (required)**: `boolean`
    - **`result` (required)**: `object`, no additional properties
      - **`allocation` (required)**

        **One of:**
        - `object`, no additional properties
          - **`extraRepayment` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"surplus"`
          - **`savings` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"deficit"`
          - **`shortfall` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`chargedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`debitRefill` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`expectedNetBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`flowSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
      - **`mainRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`mainRequired` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - **`netBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`previousOutflow` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`savingsNet` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`sweepReduction` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`totalSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`transfers` (required)**: `array`

        **Items:**

        **One of:**
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_refill"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"debit_return"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"extra_repayment"`
          - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings"`
        - `object`, no additional properties
          - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`kind` (required)**: `string`, const: `"savings_withdrawal"`
      - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`unreflectedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - `object`, no additional properties
    - **`errors` (required)**: `array`, minItems: `1`

      **Items:**

      **One of:**
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CycleMismatch"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SalaryMissing"`
      - `object`, no additional properties
        - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
        - **`type` (required)**: `string`, const: `"CostLineUnconfirmed"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"CostTotalOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"VariableBudgetOutOfRange"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesMissing"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesStale"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"BalancesCardsChanged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"LowVariableNotAcknowledged"`
        - **`warnings` (required)**: `array`, minItems: `1`

          **Items:**

          no additional properties
          - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
          - **`previous` (required)**: `integer`, minimum: `0`, maximum: `100000000`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"SamePayPeriodNotAcknowledged"`
      - `object`, no additional properties
        - **`type` (required)**: `string`, const: `"UnrecordedNotAcknowledged"`
        - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`kind` (required)**: `string`, const: `"not_ready"`
- **`samePayPeriod` (required)**: `boolean`
- **`step1` (required)**: `object`, no additional properties
  - **`defaultSalary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncome` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`extraIncomeMemo` (required)**: `null`
  - **`salary` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
- **`step2` (required)**: `object`, no additional properties
  - **`lines` (required)**: `array`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`edited` (required)**: `boolean`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**

        **One of:**
        - `object`, no additional properties
          - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
          - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
          - **`kind` (required)**: `string`, const: `"recurring_cost"`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`ruleKind` (required)**: `string`, possible values: `"fixed", "annual_reserve", "variable", "occasional"`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"adhoc"`
      - **`state` (required)**: `string`, const: `"confirmed"`
    - `object`, no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**: `object`, no additional properties
        - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
        - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
        - **`kind` (required)**: `string`, const: `"recurring_cost"`
        - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
        - **`ruleKind` (required)**: `string`, const: `"variable"`
      - **`state` (required)**: `string`, const: `"unconfirmed"`
  - **`occasionalHints` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`previousActuals` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`renewalReminders` (required)**: `array`

    **Items:**

    `integer`, minimum: `1`, maximum: `9007199254740991`
- **`step3` (required)**: `object`, no additional properties
  - **`activeCards` (required)**: `array`

    **Items:**

    no additional properties
    - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - **`balances` (required)**: `object | null`, no additional properties
    - **`cards` (required)**: `array`

      **Items:**

      no additional properties
      - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`cardsChanged` (required)**: `boolean`
  - **`recentCharges` (required)**: `array`

    **Items:**

    no additional properties
    - **`amount` (required)**: `integer | null`, minimum: `0`, maximum: `100000000`
    - **`chargedOn` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
    - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`unreflected` (required)**: `boolean`
  - **`stale` (required)**: `boolean`
- **`sweepRule` (required)**

  **One of:**
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"savings_only"`
  - `object`, no additional properties
    - **`amount` (required)**: `integer`, minimum: `1`, maximum: `100000000`
    - **`kind` (required)**: `string`, const: `"fixed"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
  - `object`, no additional properties
    - **`kind` (required)**: `string`, const: `"ratio"`
    - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`ratioBp` (required)**: `integer`, minimum: `0`, maximum: `10000`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-get-apisettlements"></a>

### 精算の履歴

- **Method:** `GET`
- **Path:** `/api/settlements`
- **Operation ID:** `getApiSettlements`

#### Responses

##### 200 完了した精算の一覧

**Content type:** `application/json`

no additional properties

- **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
- **`settlements` (required)**: `array`

  **Items:**

  no additional properties
  - **`budgetLeftover` (required)**: `object`, no additional properties
    - **`boxes` (required)**: `array`

      **Items:**

      no additional properties
      - **`budgetBoxId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`leftover` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
    - **`total` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`unrecorded` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`completedAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`cycleId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`input` (required)**: `object`, no additional properties
    - **`balances` (required)**: `object`, no additional properties
      - **`cards` (required)**: `array`

        **Items:**

        no additional properties
        - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
        - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
        - **`unpaid` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`cash` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`debit` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`main` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`paypay` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`suica` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`costLines` (required)**: `array`

      **Items:**

      no additional properties
      - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`source` (required)**

        **One of:**
        - `object`, no additional properties
          - **`chargeDay` (required)**: `integer`, minimum: `1`, maximum: `31`
          - **`costGroup` (required)**: `string`, possible values: `"living", "subscription", "debt_minimum", "other"`
          - **`kind` (required)**: `string`, const: `"recurring_cost"`
          - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
          - **`ruleKind` (required)**: `string`, possible values: `"fixed", "annual_reserve", "variable", "occasional"`
        - `object`, no additional properties
          - **`kind` (required)**: `string`, const: `"adhoc"`
    - **`extraIncome` (required)**: `integer`, minimum: `0`, maximum: `100000000`
    - **`extraIncomeMemo` (required)**: `null`
    - **`nextVariableBudget` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`salary` (required)**: `integer`, minimum: `0`, maximum: `100000000`
  - **`payMonth` (required)**: `object | null`, no additional properties
    - **`month` (required)**: `integer`, minimum: `1`, maximum: `12`
    - **`year` (required)**: `integer`, minimum: `1900`, maximum: `9999`
  - **`result` (required)**: `object`, no additional properties
    - **`allocation` (required)**

      **One of:**
      - `object`, no additional properties
        - **`extraRepayment` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
        - **`kind` (required)**: `string`, const: `"surplus"`
        - **`savings` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
      - `object`, no additional properties
        - **`kind` (required)**: `string`, const: `"deficit"`
        - **`shortfall` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - **`chargedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
    - **`debitRefill` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`expectedNetBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`flowSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`fromSavingsTotal` (required)**: `integer`, minimum: `0`, maximum: `1000000000000`
    - **`mainRemaining` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`mainRequired` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
    - **`netBalance` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`previousOutflow` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`savingsNet` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`sweepReduction` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`totalSweep` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
    - **`unreflectedCostTotal` (required)**: `integer`, minimum: `0`, maximum: `9007199254740991`
  - **`startedAt` (required)**: `string`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`transfers` (required)**: `array`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
      - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`kind` (required)**: `string`, const: `"debit_refill"`
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
      - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`kind` (required)**: `string`, const: `"debit_return"`
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
      - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`kind` (required)**: `string`, const: `"extra_repayment"`
      - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
      - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`kind` (required)**: `string`, const: `"savings"`
    - `object`, no additional properties
      - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
      - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
      - **`kind` (required)**: `string`, const: `"savings_withdrawal"`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

<a id="scalar-operation-patch-apisettlementsidtransferstransferid"></a>

### 振替を実行済みにする・戻す

- **Method:** `PATCH`
- **Path:** `/api/settlements/{id}/transfers/{transferId}`
- **Operation ID:** `patchApiSettlementsByIdTransfersByTransferId`

#### Path parameters

- **`id` (required)**: `string`, pattern: `^[1-9][0-9]*$`
- **`transferId` (required)**: `string`, pattern: `^[1-9][0-9]*$`

#### Request body

**Required:** `true`

**Content type:** `application/json`

no additional properties

- **`checked` (required)**: `boolean`

#### Responses

##### 200 更新後の振替

**Content type:** `application/json`

**One of:**

- `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`kind` (required)**: `string`, const: `"debit_refill"`
- `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`kind` (required)**: `string`, const: `"debit_return"`
- `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`kind` (required)**: `string`, const: `"extra_repayment"`
  - **`label` (required)**: `string`, minLength: `1`, maxLength: `50`
- `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`kind` (required)**: `string`, const: `"savings"`
- `object`, no additional properties
  - **`amount` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`checkedAt` (required)**: `string | null`, format: `date-time`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z))$`
  - **`id` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`kind` (required)**: `string`, const: `"savings_withdrawal"`

##### 500 想定外の失敗（type は InternalError）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

##### 4XX 要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）

**Content type:** `application/json`

no additional properties

- **`error` (required)**: [ApiError](#scalar-schema-apierror)

## Schemas

<a id="scalar-schema-apierror"></a>

### ApiError

**One of:**

- `object`, no additional properties
  - **`issues` (required)**: `array`

    **Items:**

    no additional properties
    - **`message` (required)**: `string`
    - **`path` (required)**: `array of (string | number)`
  - **`type` (required)**: `string`, const: `"InvalidRequest"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"Unauthorized"`
- `object`, no additional properties
  - **`resource` (required)**: `string`, possible values: `"expense", "budget_box", "category", "recurring_cost", "card", "settlement_draft", "settlement", "transfer", "push_subscription", "cycle"`
  - **`type` (required)**: `string`, const: `"NotFound"`
- `object`, no additional properties
  - **`earliest` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`latest` (required)**: `string`, format: `date`, pattern: `^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$`
  - **`type` (required)**: `string`, const: `"OccurredOnOutOfRange"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"NotSetUp"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"AlreadySetUp"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"DefaultCategoryNotSet"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"CategoryArchived"`
- `object`, no additional properties
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - **`type` (required)**: `string`, const: `"CategoryNameDuplicated"`
- `object`, no additional properties
  - **`categoryId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`type` (required)**: `string`, const: `"ActiveCategoryMissing"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"CategoriesChanged"`
- `object`, no additional properties
  - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`type` (required)**: `string`, const: `"ActiveRecurringCostMissing"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"RecurringCostsChanged"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"BudgetBoxesChanged"`
- `object`, no additional properties
  - **`cardId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
  - **`type` (required)**: `string`, const: `"ActiveCardMissing"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"CardsChanged"`
- `object`, no additional properties
  - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
  - **`type` (required)**: `string`, const: `"CardNameDuplicated"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"CardSetChanged"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"NothingSpent"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"ShortcutDefaultCategoryArchived"`
- `object`, no additional properties
  - **`scope` (required)**: `string`, possible values: `"cycle_expenses", "week_expenses", "master", "step2", "plan"`
  - **`type` (required)**: `string`, const: `"AboveTotalLimit"`
- `object`, no additional properties
  - **`errors` (required)**: `array`, minItems: `1`

    **Items:**

    **One of:**
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"CycleMismatch"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"SalaryMissing"`
    - `object`, no additional properties
      - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
      - **`type` (required)**: `string`, const: `"CostLineUnconfirmed"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"CostTotalOutOfRange"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"VariableBudgetOutOfRange"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"BalancesMissing"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"BalancesStale"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"BalancesCardsChanged"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"LowVariableNotAcknowledged"`
      - **`warnings` (required)**: `array`, minItems: `1`

        **Items:**

        no additional properties
        - **`amount` (required)**: `integer`, minimum: `0`, maximum: `100000000`
        - **`name` (required)**: `string`, minLength: `1`, maxLength: `50`
        - **`previous` (required)**: `integer`, minimum: `0`, maximum: `100000000`
        - **`recurringCostId` (required)**: `integer`, minimum: `1`, maximum: `9007199254740991`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"SamePayPeriodNotAcknowledged"`
    - `object`, no additional properties
      - **`type` (required)**: `string`, const: `"UnrecordedNotAcknowledged"`
      - **`unrecordedAmount` (required)**: `integer`, minimum: `-9007199254740991`, maximum: `9007199254740991`
  - **`type` (required)**: `string`, const: `"SettlementNotReady"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"NotLatest"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"NextCycleNotEmpty"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"CompleteConflict"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"UndoConflict"`
- `object`, no additional properties
  - **`type` (required)**: `string`, const: `"InternalError"`
