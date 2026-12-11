// 精算 Step 2（定期支出・臨時固定費・初回利用分）の入力状態と送信変換（ui-design §6.6）
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { COST_LINES_MAX, type CostLine, type CostLineInput } from "../../../contract/cost-line";
import type { CostGroup } from "../../../contract/recurring-cost";
import type { SettlementDraftResponse } from "../../../contract/settlement-draft";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { parseYen } from "../../format/yen";

export type CostGroupKey = CostGroup;

export type Step2PreStartRow = {
  readonly key: string;
  readonly kind: "pre_start";
  readonly name: string;
  readonly amountText: string;
};

export type Step2VariableRow = {
  readonly key: string;
  readonly kind: "variable";
  readonly recurringCostId: number;
  readonly costGroup: CostGroupKey;
  readonly name: string;
  readonly amountText: string;
  readonly previousAmount: number | null;
};

export type Step2OccasionalRow = {
  readonly key: string;
  readonly kind: "occasional";
  readonly recurringCostId: number;
  readonly costGroup: CostGroupKey;
  readonly name: string;
  readonly enabled: boolean;
  readonly amountText: string;
  readonly hintPossible: boolean;
};

export type Step2FixedOrAnnualRow = {
  readonly key: string;
  readonly kind: "fixed_or_annual";
  readonly ruleKind: "fixed" | "annual_reserve";
  readonly recurringCostId: number;
  readonly costGroup: CostGroupKey;
  readonly name: string;
  readonly entryMode: "master" | "manual";
  readonly amountText: string;
  readonly masterAmount: number | null;
  readonly renewalReminder: boolean;
};

export type Step2AdhocRow = {
  readonly key: string;
  readonly kind: "adhoc";
  readonly name: string;
  readonly amountText: string;
};

export type Step2Row =
  | Step2PreStartRow
  | Step2VariableRow
  | Step2OccasionalRow
  | Step2FixedOrAnnualRow
  | Step2AdhocRow;

export type Step2FormState = {
  readonly rows: readonly Step2Row[];
  readonly newAdhocName: string;
  readonly newAdhocAmountText: string;
  readonly rowErrors: Readonly<Record<string, string>>;
  readonly adhocNameError: string | null;
  readonly adhocAmountError: string | null;
  readonly adhocSubmitError: string | null;
  readonly nextAdhocSeq: number;
};

const AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：12,000）。";

const parseInputAmount = (text: string): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value <= INPUT_AMOUNT_LIMIT ? parsed.value : null;
};

const omitError = (
  errors: Readonly<Record<string, string>>,
  key: string,
): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(errors).filter(([entryKey]) => entryKey !== key));

const rowFromLine = (
  line: CostLine,
  index: number,
  previousMap: ReadonlyMap<number, number>,
  occasionalHints: ReadonlySet<number>,
  renewalReminders: ReadonlySet<number>,
): Step2Row => {
  switch (line.source.kind) {
    case "pre_start":
      return {
        key: "pre_start",
        kind: "pre_start",
        name: line.name,
        amountText: line.state === "confirmed" ? String(line.amount) : "",
      };
    case "adhoc":
      return {
        key: `adhoc-${index}`,
        kind: "adhoc",
        name: line.name,
        amountText: line.state === "confirmed" ? String(line.amount) : "",
      };
    case "recurring_cost": {
      const { recurringCostId, costGroup } = line.source;
      switch (line.source.ruleKind) {
        case "variable":
          return {
            key: `rc-${recurringCostId}`,
            kind: "variable",
            recurringCostId,
            costGroup,
            name: line.name,
            amountText: line.state === "confirmed" ? String(line.amount) : "",
            previousAmount: previousMap.get(recurringCostId) ?? null,
          };
        case "occasional": {
          const enabled = line.state === "confirmed" && line.edited && line.amount > 0;
          return {
            key: `rc-${recurringCostId}`,
            kind: "occasional",
            recurringCostId,
            costGroup,
            name: line.name,
            enabled,
            amountText: enabled && line.state === "confirmed" ? String(line.amount) : "",
            hintPossible: occasionalHints.has(recurringCostId),
          };
        }
        case "fixed":
        case "annual_reserve": {
          const confirmedAmount = line.state === "confirmed" ? line.amount : 0;
          const edited = line.state === "confirmed" ? line.edited : false;
          return {
            key: `rc-${recurringCostId}`,
            kind: "fixed_or_annual",
            ruleKind: line.source.ruleKind,
            recurringCostId,
            costGroup,
            name: line.name,
            entryMode: edited ? "manual" : "master",
            amountText: String(confirmedAmount),
            masterAmount: edited ? null : confirmedAmount,
            renewalReminder: renewalReminders.has(recurringCostId),
          };
        }
      }
    }
  }
};

export const createStep2Form = (step2: SettlementDraftResponse["step2"]): Step2FormState => {
  const previousMap = new Map(
    step2.previousActuals.map((entry) => [entry.recurringCostId, entry.amount]),
  );
  const occasionalHintSet = new Set(step2.occasionalHints);
  const renewalReminderSet = new Set(step2.renewalReminders);
  return {
    rows: step2.lines.map((line, index) =>
      rowFromLine(line, index, previousMap, occasionalHintSet, renewalReminderSet),
    ),
    newAdhocName: "",
    newAdhocAmountText: "",
    rowErrors: {},
    adhocNameError: null,
    adhocAmountError: null,
    adhocSubmitError: null,
    nextAdhocSeq: 0,
  };
};

/** 画面上部の確認件数表示用（ui-design §6.6・§7.2：業務計算は行わない） */
export const countUnconfirmedStep2 = (rows: readonly Step2Row[]): number =>
  unconfirmedStep2Names(rows).length;

export const unconfirmedStep2Names = (rows: readonly Step2Row[]): readonly string[] =>
  rows.flatMap((row) =>
    (row.kind === "pre_start" || row.kind === "variable") && row.amountText.trim() === ""
      ? [row.name]
      : [],
  );

export const renewalReminderNames = (rows: readonly Step2Row[]): readonly string[] =>
  rows.flatMap((row) => (row.kind === "fixed_or_annual" && row.renewalReminder ? [row.name] : []));

export const updateStep2RowAmount = (
  state: Step2FormState,
  key: string,
  amountText: string,
): Step2FormState => ({
  ...state,
  rows: state.rows.map((row) => {
    if (row.key !== key) {
      return row;
    }
    if (row.kind === "fixed_or_annual") {
      return { ...row, entryMode: "manual", amountText };
    }
    return { ...row, amountText };
  }),
  rowErrors: omitError(state.rowErrors, key),
});

export const resetStep2RowToMaster = (state: Step2FormState, key: string): Step2FormState => ({
  ...state,
  rows: state.rows.map((row) => {
    if (row.key !== key || row.kind !== "fixed_or_annual") {
      return row;
    }
    return {
      ...row,
      entryMode: "master",
      amountText: row.masterAmount !== null ? String(row.masterAmount) : "",
    };
  }),
  rowErrors: omitError(state.rowErrors, key),
});

export const toggleStep2Occasional = (
  state: Step2FormState,
  key: string,
  enabled: boolean,
): Step2FormState => ({
  ...state,
  rows: state.rows.map((row) => {
    if (row.key !== key || row.kind !== "occasional") {
      return row;
    }
    return {
      ...row,
      enabled,
      amountText: enabled ? row.amountText : "",
    };
  }),
  rowErrors: omitError(state.rowErrors, key),
});

export const setStep2PreStartZero = (state: Step2FormState): Step2FormState => {
  const preStart = state.rows.find((row) => row.kind === "pre_start");
  if (preStart === undefined) {
    return state;
  }
  return updateStep2RowAmount(state, preStart.key, "0");
};

export const setStep2AdhocName = (state: Step2FormState, name: string): Step2FormState => ({
  ...state,
  newAdhocName: name,
  adhocNameError: null,
  adhocSubmitError: null,
});

export const setStep2AdhocAmount = (state: Step2FormState, amountText: string): Step2FormState => ({
  ...state,
  newAdhocAmountText: amountText,
  adhocAmountError: null,
  adhocSubmitError: null,
});

export const addAdhocRow = (
  state: Step2FormState,
): { readonly next: Step2FormState; readonly added: boolean } => {
  const trimmedName = state.newAdhocName.trim();
  const parsedAmount = parseInputAmount(state.newAdhocAmountText);

  const adhocNameError =
    trimmedName.length === 0
      ? "項目名を入れてください（例：クリーニング代）。"
      : trimmedName.length > NAME_MAX_LENGTH
        ? `項目名は ${NAME_MAX_LENGTH} 文字以内にしてください。`
        : null;
  const adhocAmountError = parsedAmount === null ? AMOUNT_ERROR : null;
  const adhocSubmitError =
    state.rows.length >= COST_LINES_MAX
      ? `登録できる行数は合計 ${COST_LINES_MAX} 件までです。`
      : null;

  if (adhocNameError !== null || adhocAmountError !== null || adhocSubmitError !== null) {
    return {
      next: {
        ...state,
        adhocNameError,
        adhocAmountError,
        adhocSubmitError,
      },
      added: false,
    };
  }

  if (parsedAmount === null) {
    return { next: state, added: false };
  }

  const newRow: Step2AdhocRow = {
    key: `adhoc-new-${state.nextAdhocSeq}`,
    kind: "adhoc",
    name: trimmedName,
    amountText: String(parsedAmount),
  };

  return {
    next: {
      ...state,
      rows: [...state.rows, newRow],
      newAdhocName: "",
      newAdhocAmountText: "",
      adhocNameError: null,
      adhocAmountError: null,
      adhocSubmitError: null,
      nextAdhocSeq: state.nextAdhocSeq + 1,
    },
    added: true,
  };
};

export const removeAdhocRow = (state: Step2FormState, key: string): Step2FormState => ({
  ...state,
  rows: state.rows.filter((row) => !(row.key === key && row.kind === "adhoc")),
  rowErrors: omitError(state.rowErrors, key),
  adhocSubmitError: null,
});

export type BuildStep2Result =
  | { readonly ok: true; readonly lines: readonly CostLineInput[] }
  | {
      readonly ok: false;
      readonly rowErrors: Readonly<Record<string, string>>;
      readonly adhocSubmitError: string | null;
    };

const buildLine = (
  row: Step2Row,
):
  | { readonly ok: true; readonly line: CostLineInput }
  | { readonly ok: false; readonly message: string } => {
  switch (row.kind) {
    case "pre_start": {
      if (row.amountText.trim() === "") {
        return { ok: true, line: { kind: "pre_start", amount: null } };
      }
      const parsed = parseInputAmount(row.amountText);
      return parsed === null
        ? { ok: false, message: AMOUNT_ERROR }
        : { ok: true, line: { kind: "pre_start", amount: parsed } };
    }
    case "variable": {
      if (row.amountText.trim() === "") {
        return {
          ok: true,
          line: {
            kind: "recurring_cost",
            recurringCostId: row.recurringCostId,
            amount: { entry: "master" },
          },
        };
      }
      const parsed = parseInputAmount(row.amountText);
      return parsed === null
        ? { ok: false, message: AMOUNT_ERROR }
        : {
            ok: true,
            line: {
              kind: "recurring_cost",
              recurringCostId: row.recurringCostId,
              amount: { entry: "manual", value: parsed },
            },
          };
    }
    case "occasional": {
      if (!row.enabled) {
        return {
          ok: true,
          line: {
            kind: "recurring_cost",
            recurringCostId: row.recurringCostId,
            amount: { entry: "master" },
          },
        };
      }
      if (row.amountText.trim() === "") {
        return { ok: false, message: "金額を入力するか、スイッチをオフにしてください。" };
      }
      const parsed = parseInputAmount(row.amountText);
      return parsed === null
        ? { ok: false, message: AMOUNT_ERROR }
        : {
            ok: true,
            line: {
              kind: "recurring_cost",
              recurringCostId: row.recurringCostId,
              amount: { entry: "manual", value: parsed },
            },
          };
    }
    case "fixed_or_annual": {
      if (row.entryMode === "master") {
        return {
          ok: true,
          line: {
            kind: "recurring_cost",
            recurringCostId: row.recurringCostId,
            amount: { entry: "master" },
          },
        };
      }
      const parsed = parseInputAmount(row.amountText);
      return parsed === null
        ? { ok: false, message: AMOUNT_ERROR }
        : {
            ok: true,
            line: {
              kind: "recurring_cost",
              recurringCostId: row.recurringCostId,
              amount: { entry: "manual", value: parsed },
            },
          };
    }
    case "adhoc": {
      const parsed = parseInputAmount(row.amountText);
      return parsed === null
        ? { ok: false, message: AMOUNT_ERROR }
        : { ok: true, line: { kind: "adhoc", name: row.name, amount: parsed } };
    }
  }
};

export const buildStep2Payload = (state: Step2FormState): BuildStep2Result => {
  const hasPendingAdhoc =
    state.newAdhocName.trim() !== "" || state.newAdhocAmountText.trim() !== "";
  const adhocSubmitError = hasPendingAdhoc
    ? "入力中の臨時固定費を「臨時固定費を追加」で追加するか、入力を空にしてください。"
    : null;

  const built = state.rows.map((row) => ({ key: row.key, result: buildLine(row) }));
  const rowErrors = Object.fromEntries(
    built.flatMap((entry) => (entry.result.ok ? [] : [[entry.key, entry.result.message] as const])),
  );

  if (adhocSubmitError !== null || Object.keys(rowErrors).length > 0) {
    return { ok: false, rowErrors, adhocSubmitError };
  }

  return {
    ok: true,
    lines: built.flatMap((entry) => (entry.result.ok ? [entry.result.line] : [])),
  };
};
