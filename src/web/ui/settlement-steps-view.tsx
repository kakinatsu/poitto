// 月次精算ウィザード Step 1〜4 の表示部品（要件 §5.3・§5.9、ui-design §6.6）
import { formatYen, parseYen } from "../format/yen";
import { AccordionSection, SwitchRow } from "./controls";
import { Badge, Banner } from "./feedback";
import { YenField } from "./fields";
import { TrashIcon } from "./icons";
import { Button, Card, TextField } from "./parts";

export type CostGroupLabelKey = "living" | "subscription" | "debt_minimum" | "other";

export type Step2RowView =
  | {
      readonly key: string;
      readonly kind: "pre_start";
      readonly name: string;
      readonly amountText: string;
    }
  | {
      readonly key: string;
      readonly kind: "variable";
      readonly recurringCostId: number;
      readonly costGroup: CostGroupLabelKey;
      readonly name: string;
      readonly amountText: string;
      readonly previousAmount: number | null;
    }
  | {
      readonly key: string;
      readonly kind: "occasional";
      readonly recurringCostId: number;
      readonly costGroup: CostGroupLabelKey;
      readonly name: string;
      readonly enabled: boolean;
      readonly amountText: string;
      readonly hintPossible: boolean;
    }
  | {
      readonly key: string;
      readonly kind: "fixed_or_annual";
      readonly ruleKind: "fixed" | "annual_reserve";
      readonly recurringCostId: number;
      readonly costGroup: CostGroupLabelKey;
      readonly name: string;
      readonly entryMode: "master" | "manual";
      readonly amountText: string;
      readonly masterAmount: number | null;
      readonly renewalReminder: boolean;
    }
  | {
      readonly key: string;
      readonly kind: "adhoc";
      readonly name: string;
      readonly amountText: string;
    };

const COST_GROUP_LABELS = {
  living: "生活費",
  subscription: "サブスク",
  debt_minimum: "最低返済",
  other: "その他",
} as const satisfies Record<CostGroupLabelKey, string>;

type Step1Props = {
  readonly salaryText: string;
  readonly salaryWasUnset: boolean;
  readonly extraIncomeText: string;
  readonly extraIncomeMemo: string;
  readonly salaryError: string | null;
  readonly extraIncomeError: string | null;
  readonly extraIncomeMemoError: string | null;
  readonly busy: boolean;
  readonly onSalaryChange: (text: string) => void;
  readonly onExtraIncomeChange: (text: string) => void;
  readonly onExtraIncomeMemoChange: (text: string) => void;
};

export const Step1IncomeView = (props: Step1Props) => {
  const hasExtra = props.extraIncomeText.trim() !== "" || props.extraIncomeMemo.trim() !== "";
  const extraParsed = parseYen(props.extraIncomeText);
  const extraSummary =
    props.extraIncomeText.trim() !== "" && extraParsed.ok
      ? formatYen(extraParsed.value)
      : hasExtra
        ? "入力あり"
        : "なし";

  return (
    <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-4">
      <Card>
        <YenField
          label="今月の給料"
          placeholder="例：250,000"
          value={props.salaryText}
          {...(props.salaryWasUnset
            ? {
                hint: "初期値として基本設定の「給料の手取り目安」を入れています。実際の額に直せます。",
              }
            : {})}
          error={props.salaryError}
          disabled={props.busy}
          onChange={props.onSalaryChange}
        />
      </Card>
      <AccordionSection
        title="臨時収入を追加する（任意）"
        summary={extraSummary}
        defaultOpen={hasExtra}
      >
        <YenField
          label="臨時収入"
          placeholder="例：10,000"
          value={props.extraIncomeText}
          hint="人から借りて補填した分や臨時収入があれば入力してください（0円〜1億円）。"
          error={props.extraIncomeError}
          disabled={props.busy}
          onChange={props.onExtraIncomeChange}
        />
        <TextField
          label="メモ（任意）"
          value={props.extraIncomeMemo}
          maxLength={200}
          hint="200 文字以内"
          error={props.extraIncomeMemoError}
          disabled={props.busy}
          onChange={props.onExtraIncomeMemoChange}
        />
      </AccordionSection>
    </fieldset>
  );
};

type Step2Props = {
  readonly rows: readonly Step2RowView[];
  readonly rowErrors: Readonly<Record<string, string>>;
  readonly unconfirmedCount: number;
  readonly renewalReminders: readonly string[];
  readonly newAdhocName: string;
  readonly newAdhocAmountText: string;
  readonly adhocNameError: string | null;
  readonly adhocAmountError: string | null;
  readonly adhocSubmitError: string | null;
  readonly busy: boolean;
  readonly onAmountChange: (key: string, text: string) => void;
  readonly onFillVariablePrevious: (key: string, previousAmount: number) => void;
  readonly onResetMaster: (key: string) => void;
  readonly onToggleOccasional: (key: string, enabled: boolean) => void;
  readonly onSetPreStartZero: () => void;
  readonly onAdhocNameChange: (text: string) => void;
  readonly onAdhocAmountChange: (text: string) => void;
  readonly onAddAdhoc: () => void;
  readonly onRemoveAdhoc: (key: string) => void;
};

const displayAdhocAmount = (amountText: string): string => {
  const parsed = parseYen(amountText);
  return parsed.ok ? formatYen(parsed.value) : `${amountText}円`;
};

export const Step2CostsView = (props: Step2Props) => {
  const preStartRow = props.rows.find(
    (row): row is Extract<Step2RowView, { readonly kind: "pre_start" }> => row.kind === "pre_start",
  );
  const variableRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "variable" }> => row.kind === "variable",
  );
  const occasionalRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "occasional" }> =>
      row.kind === "occasional",
  );
  const fixedOrAnnualRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "fixed_or_annual" }> =>
      row.kind === "fixed_or_annual",
  );
  const adhocRows = props.rows.filter(
    (row): row is Extract<Step2RowView, { readonly kind: "adhoc" }> => row.kind === "adhoc",
  );

  const hasMasterRows =
    preStartRow !== undefined ||
    variableRows.length > 0 ||
    occasionalRows.length > 0 ||
    fixedOrAnnualRows.length > 0;

  return (
    <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-4">
      <Card variant="subtle">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-sm text-text">
            {props.unconfirmedCount === 0
              ? "すべて確定済み"
              : `未確定の項目：あと ${props.unconfirmedCount} 件`}
          </span>
          <Badge tone={props.unconfirmedCount === 0 ? "success" : "warning"}>
            {props.unconfirmedCount === 0 ? "完了" : "要入力"}
          </Badge>
        </div>
        <p className="text-muted text-xs">確定後の合計見込みは Step 5 の確認画面で表示されます。</p>
      </Card>

      {preStartRow === undefined ? null : (
        <section
          className={`flex min-w-0 flex-col gap-3 rounded-card border p-4 ${
            preStartRow.amountText.trim() === ""
              ? "border-warning-border bg-warning-soft"
              : "border-border bg-surface"
          }`}
        >
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 break-words font-bold text-base text-text">
              {preStartRow.name}
            </h2>
            <Badge tone={preStartRow.amountText.trim() === "" ? "warning" : "success"}>
              {preStartRow.amountText.trim() === "" ? "要入力" : "確定済み"}
            </Badge>
          </div>
          <p className="text-sm text-text">
            アプリを使い始める前のクレジットカード利用（Suica
            のオートチャージを含む）のうち、まだ口座から引き落とされていない金額はいくらですか？
          </p>
          <AccordionSection title="分からないときの案内" defaultOpen={false}>
            <p className="text-xs text-text">
              カード会社のアプリに表示される「次回請求額」と「未確定の利用額」の合計を入力してください。利用開始後の利用分が混ざって多めになっても、余剰分が貯金に回らずメイン口座へ残るだけで支障はありません。反対に少なめに入力すると、引き落とし時にメイン口座が残高不足となるおそれがあります。
            </p>
            <p className="text-muted text-xs">
              例：12月10日に利用を開始し、12月27日に初回精算を行う場合、1月10日に引き落とされるカード請求のうち
              12月9日までの利用分を入力します。
            </p>
          </AccordionSection>
          <YenField
            label="使い始める前の利用分"
            placeholder="例：15,000"
            value={preStartRow.amountText}
            error={props.rowErrors[preStartRow.key] ?? null}
            disabled={props.busy}
            quickActions={[{ label: "なし（0円）", onClick: props.onSetPreStartZero }]}
            onChange={(text) => props.onAmountChange(preStartRow.key, text)}
          />
        </section>
      )}

      {variableRows.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-3">
          <h2 className="font-bold text-sm text-text">毎月変動（要入力）</h2>
          {variableRows.map((row) => {
            const unconfirmed = row.amountText.trim() === "";
            const prev = row.previousAmount;
            return (
              <section
                key={row.key}
                className={`flex min-w-0 flex-col gap-3 rounded-card border p-4 ${
                  unconfirmed ? "border-warning-border bg-warning-soft" : "border-border bg-surface"
                }`}
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 break-words font-bold text-sm text-text">
                      {row.name}
                    </span>
                    <Badge tone="neutral">{COST_GROUP_LABELS[row.costGroup]}</Badge>
                  </div>
                  <Badge tone={unconfirmed ? "warning" : "success"}>
                    {unconfirmed ? "要入力" : "確定済み"}
                  </Badge>
                </div>
                <YenField
                  label={`${row.name}の金額`}
                  placeholder="例：5,000"
                  value={row.amountText}
                  hint={prev !== null ? `前月実績：${formatYen(prev)}` : "前月の実績はありません"}
                  error={props.rowErrors[row.key] ?? null}
                  disabled={props.busy}
                  {...(prev !== null
                    ? {
                        quickActions: [
                          {
                            label: `前月 ${formatYen(prev)} を入力`,
                            onClick: () => props.onFillVariablePrevious(row.key, prev),
                          },
                        ],
                      }
                    : {})}
                  onChange={(text) => props.onAmountChange(row.key, text)}
                />
              </section>
            );
          })}
        </div>
      ) : null}

      {occasionalRows.length > 0 ? (
        <Card>
          <h2 className="font-bold text-sm text-text">不定期（発生時のみ）</h2>
          <ul className="flex flex-col divide-y divide-border">
            {occasionalRows.map((row) => (
              <li key={row.key} className="flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0">
                {row.hintPossible ? (
                  <div className="flex">
                    <Badge tone="warning">今月請求の可能性あり</Badge>
                  </div>
                ) : null}
                <SwitchRow
                  label={row.name}
                  description={row.enabled ? "今月の請求額を入力" : "今月なし（0円確定）"}
                  checked={row.enabled}
                  disabled={props.busy}
                  onChange={(checked) => props.onToggleOccasional(row.key, checked)}
                />
                {row.enabled ? (
                  <YenField
                    label={`${row.name}の金額`}
                    placeholder="例：6,000"
                    value={row.amountText}
                    error={props.rowErrors[row.key] ?? null}
                    disabled={props.busy}
                    onChange={(text) => props.onAmountChange(row.key, text)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {fixedOrAnnualRows.length > 0 ? (
        <AccordionSection
          title="毎月定額・年払い積立"
          summary={`${fixedOrAnnualRows.length}件`}
          defaultOpen={false}
          subline={
            props.renewalReminders.length > 0 ? (
              <p className="break-words font-medium text-warning">
                {`更新月リマインド：${props.renewalReminders.join("・")}`}
              </p>
            ) : undefined
          }
        >
          <ul className="flex min-w-0 flex-col gap-3">
            {fixedOrAnnualRows.map((row) => (
              <li
                key={row.key}
                className="flex min-w-0 flex-col gap-2 rounded-control border border-border bg-surface p-3"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="min-w-0 break-words font-bold text-sm text-text">
                    {row.name}
                  </span>
                  <Badge tone="neutral">
                    {row.ruleKind === "fixed" ? "毎月定額" : "年払い積立"}
                  </Badge>
                  {row.renewalReminder ? <Badge tone="warning">今月が更新月</Badge> : null}
                  {row.entryMode === "manual" ? <Badge tone="primary">手動変更</Badge> : null}
                </div>
                <YenField
                  label={`${row.name}の金額`}
                  value={row.amountText}
                  {...(row.entryMode === "master" && row.masterAmount === null
                    ? {
                        placeholder: "マスタ額に戻す予定",
                        hint: "保存するとマスタの基準額に戻ります。",
                      }
                    : {})}
                  error={props.rowErrors[row.key] ?? null}
                  disabled={props.busy}
                  onChange={(text) => props.onAmountChange(row.key, text)}
                />
                {row.entryMode === "manual" ? (
                  <div className="flex">
                    <Button
                      variant="secondary"
                      disabled={props.busy}
                      onClick={() => props.onResetMaster(row.key)}
                    >
                      マスタ額に戻す
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </AccordionSection>
      ) : null}

      {hasMasterRows ? null : (
        <Card variant="subtle">
          <p className="text-muted text-sm">登録済みの定期支出はありません。</p>
        </Card>
      )}

      <Card>
        <div className="flex flex-col gap-1">
          <h2 className="font-bold text-sm text-text">臨時固定費（任意）</h2>
          <p className="text-muted text-xs">
            その月限りの単発の固定支出（冠婚葬祭や年払い不足分など）があれば追加してください。
          </p>
        </div>

        {adhocRows.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {adhocRows.map((row) => (
              <li
                key={row.key}
                className="flex min-w-0 items-center justify-between gap-2 rounded-control bg-surface-subtle p-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="min-w-0 break-words font-medium text-sm text-text">
                    {row.name}
                  </span>
                  <span className="font-bold text-sm text-text tabular-nums">
                    {displayAdhocAmount(row.amountText)}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`${row.name}を削除`}
                  disabled={props.busy}
                  onClick={() => props.onRemoveAdhoc(row.key)}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control border border-border-strong bg-surface text-danger disabled:opacity-50"
                >
                  <TrashIcon size="sm" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {props.adhocSubmitError === null ? null : (
          <Banner tone="danger" message={props.adhocSubmitError} />
        )}

        <div className="flex min-w-0 flex-col gap-3 border-t border-border pt-3">
          <TextField
            label="臨時固定費の項目名"
            placeholder="例：年払い不足分"
            value={props.newAdhocName}
            maxLength={50}
            error={props.adhocNameError}
            disabled={props.busy}
            onChange={props.onAdhocNameChange}
          />
          <YenField
            label="臨時固定費の金額"
            placeholder="例：5,000"
            value={props.newAdhocAmountText}
            error={props.adhocAmountError}
            disabled={props.busy}
            onChange={props.onAdhocAmountChange}
          />
          <div className="flex">
            <Button variant="secondary" disabled={props.busy} onClick={props.onAddAdhoc}>
              臨時固定費を追加
            </Button>
          </div>
        </div>
      </Card>
    </fieldset>
  );
};

type Step3Props = {
  readonly debitOpeningBalance: number;
  readonly topUpTotal: number;
  readonly debitRecordedTotal: number;
  readonly debitTheoreticalBalance: number;
  readonly actualBalanceStale: boolean;
  readonly debitActualText: string;
  readonly debitActualError: string | null;
  readonly busy: boolean;
  readonly onDebitActualChange: (text: string) => void;
};

export const Step3DebitView = (props: Step3Props) => (
  <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-4">
    {props.actualBalanceStale ? (
      <Banner
        tone="warning"
        message="実残高の入力後にデビット支出または途中補充が変更されました。入れ直してください"
      />
    ) : null}

    <Card variant="subtle">
      <h2 className="font-bold text-sm text-text">参考：デビット理論残高の内訳</h2>
      <dl className="flex flex-col gap-2 text-sm">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">開始残高</dt>
          <dd className="font-medium text-text tabular-nums">
            {formatYen(props.debitOpeningBalance)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">＋ 途中補充合計</dt>
          <dd className="font-medium text-text tabular-nums">{formatYen(props.topUpTotal)}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">− デビット日次入力合計</dt>
          <dd className="font-medium text-text tabular-nums">
            {formatYen(props.debitRecordedTotal)}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
          <dt className="flex items-center gap-1.5 font-bold text-text">
            <span>＝ デビット理論残高</span>
            {props.debitTheoreticalBalance < 0 ? <Badge tone="danger">マイナス</Badge> : null}
          </dt>
          <dd
            className={`font-bold text-base tabular-nums ${
              props.debitTheoreticalBalance < 0 ? "text-danger" : "text-text"
            }`}
          >
            {formatYen(props.debitTheoreticalBalance)}
          </dd>
        </div>
      </dl>
    </Card>

    <Card>
      <YenField
        label="デビット口座の現在残高"
        placeholder="例：18,000"
        value={props.debitActualText}
        hint="銀行アプリに表示されている精算時点の実残高を入力してください（0円〜1億円）。"
        error={props.debitActualError}
        disabled={props.busy}
        onChange={props.onDebitActualChange}
      />
      <p className="text-muted text-xs">
        入力した実残高との差額（未記録分・調整分）は自動で計算され、Step 5
        の見込み確認で確認できます。
      </p>
    </Card>
  </fieldset>
);

type Step4CategoryBreakdown = {
  readonly categoryId: number;
  readonly name: string;
  readonly total: number;
};

type Step4Props = {
  readonly externalLabel: string;
  readonly recordedTotal: number;
  readonly byCategory: readonly Step4CategoryBreakdown[];
  readonly confirmedActual: number | null;
  readonly confirmedStale: boolean;
  readonly externalActualText: string;
  readonly externalActualError: string | null;
  readonly busy: boolean;
  readonly onConfirmRecorded: () => void;
  readonly onExternalActualChange: (text: string) => void;
  readonly onConfirmEdited: () => void;
};

export const Step4ExternalView = (props: Step4Props) => (
  <fieldset disabled={props.busy} className="flex min-w-0 flex-col gap-4">
    {props.confirmedStale ? (
      <Banner
        tone="warning"
        message="確認後に外部払いの日次入力が変更されました。最新の合計を確認し直してください。"
      />
    ) : null}

    <Card>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words font-medium text-muted text-sm">
          {`${props.externalLabel} の日次入力合計`}
        </span>
        {props.confirmedActual !== null && !props.confirmedStale ? (
          <Badge tone="success">{`確定済み：${formatYen(props.confirmedActual)}`}</Badge>
        ) : null}
      </div>
      <p className="font-bold text-hero text-text tabular-nums wrap-anywhere">
        {formatYen(props.recordedTotal)}
      </p>

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <h2 className="font-bold text-xs text-muted">カテゴリ別内訳（参考）</h2>
        {props.byCategory.length === 0 ? (
          <p className="text-muted text-xs">このサイクルの記録はありません（0円）。</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {props.byCategory.map((item) => (
              <li
                key={item.categoryId}
                className="flex min-w-0 items-baseline justify-between gap-2 text-sm"
              >
                <span className="min-w-0 flex-1 break-words text-text">{item.name}</span>
                <span className="shrink-0 font-medium text-text tabular-nums">
                  {formatYen(item.total)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        disabled={props.busy}
        onClick={props.onConfirmRecorded}
        className="min-h-11 w-full break-words rounded-control bg-primary px-4 py-2 font-bold text-on-primary text-sm tabular-nums disabled:opacity-50"
      >
        {`この金額（${formatYen(props.recordedTotal)}）で確定`}
      </button>
    </Card>

    <AccordionSection
      title="実際の利用額とズレがある場合は修正"
      defaultOpen={props.confirmedActual !== null && props.confirmedActual !== props.recordedTotal}
    >
      <YenField
        label={`${props.externalLabel} の実際の利用額`}
        placeholder="例：12,000"
        value={props.externalActualText}
        hint="実際の利用額とズレがある場合のみ入力してください（0円〜1兆円）。"
        error={props.externalActualError}
        disabled={props.busy}
        onChange={props.onExternalActualChange}
      />
      <div className="flex">
        <Button variant="secondary" disabled={props.busy} onClick={props.onConfirmEdited}>
          修正した金額で確定
        </Button>
      </div>
    </AccordionSection>
  </fieldset>
);
