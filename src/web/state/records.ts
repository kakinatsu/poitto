import { useState } from "react";
import useSWR from "swr";
import { INPUT_AMOUNT_LIMIT } from "../../contract/amount";
import { ListCategoriesResponse } from "../../contract/category";
import { ErrorResponse } from "../../contract/error";
import { EditExpenseResponse, type Expense, ListExpensesResponse } from "../../contract/expense";
import { MEMO_MAX_LENGTH } from "../../contract/text";
import {
  type DebitTopUp,
  EditTopUpResponse,
  ListTopUpsResponse,
  RecordTopUpResponse,
} from "../../contract/top-up";
import { parseYen } from "../format/yen";
import { api } from "./api-client";
import { type CallResult, call } from "./call";
import { classifyFailure, type UiErrorAction } from "./error-message";

export type RecordRow = (Expense & { kind: "expense" }) | (DebitTopUp & { kind: "top-up" });
const recordsKey = "current-cycle-records";

const loadRecords = async () => {
  const [expenses, topUps, categories] = await Promise.all([
    call(() => api.expenses.$get(), ListExpensesResponse),
    call(() => api["top-ups"].$get(), ListTopUpsResponse),
    call(() => api.categories.$get(), ListCategoriesResponse),
  ]);
  if (expenses.kind !== "ok") return { kind: "failed", action: classifyFailure(expenses) } as const;
  if (topUps.kind !== "ok") return { kind: "failed", action: classifyFailure(topUps) } as const;
  if (categories.kind !== "ok")
    return { kind: "failed", action: classifyFailure(categories) } as const;
  const rows: RecordRow[] = [
    ...expenses.value.expenses.map((row) => ({ ...row, kind: "expense" as const })),
    ...topUps.value.topUps.map((row) => ({ ...row, kind: "top-up" as const })),
  ];
  // API は UTC のミリ秒まで揃えた時刻を返す。同時刻は安定ソートで支出が先に残る。
  rows.sort(
    (a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt),
  );
  const groups = new Map<string, RecordRow[]>();
  for (const row of rows) {
    const group = groups.get(row.occurredOn);
    if (group) group.push(row);
    else groups.set(row.occurredOn, [row]);
  }
  return {
    kind: "ready",
    groups,
    categories: categories.value.categories,
    expenses: expenses.value.expenses.length,
    topUps: topUps.value.topUps.length,
  } as const;
};
export const useRecords = () => useSWR(recordsKey, loadRecords);

const remove = async (row: RecordRow): Promise<CallResult<null>> => {
  const param = { id: String(row.id) };
  try {
    const response = await (row.kind === "expense" ? api.expenses : api["top-ups"])[":id"].$delete({
      param,
    });
    if (response.status === 204) return { kind: "ok", value: null };
    const parsed = ErrorResponse.safeParse(await response.json());
    if (!response.ok && parsed.success) return { kind: "failed", error: parsed.data.error };
  } catch {
    return { kind: "unreachable" };
  }
  return { kind: "unreachable" };
};

export const useRecordEditor = (row: RecordRow | null, today: string, earliest: string) => {
  const [amount, setAmount] = useState(row ? String(row.amount) : "");
  const [date, setDate] = useState(row?.occurredOn ?? today);
  const [memo, setMemo] = useState(row?.memo ?? "");
  const [category, setCategory] = useState(row?.kind === "expense" ? row.categoryId : 0);
  const [payment, setPayment] = useState<Expense["paymentKind"]>(
    row?.kind === "expense" ? row.paymentKind : "debit",
  );
  const [failure, setFailure] = useState<UiErrorAction | null>(null);
  const [busy, setBusy] = useState(false);
  const parsed = parseYen(amount);
  const common = {
    ...(parsed.ok && parsed.value !== row?.amount ? { amount: parsed.value } : {}),
    ...(date !== row?.occurredOn ? { occurredOn: date } : {}),
    ...((memo.trim() || null) !== (row?.memo ?? null) ? { memo: memo.trim() || null } : {}),
  };
  const patch = {
    ...common,
    ...(row?.kind === "expense" && category !== row.categoryId ? { categoryId: category } : {}),
    ...(row?.kind === "expense" && payment !== row.paymentKind ? { paymentKind: payment } : {}),
  };
  const changed = Object.keys(patch).length > 0 || !parsed.ok;
  const run = async (request: () => Promise<CallResult<unknown>>) => {
    setBusy(true);
    setFailure(null);
    const result = await request();
    setBusy(false);
    if (result.kind === "ok") return true;
    setFailure(classifyFailure(result));
    return false;
  };
  const save = async () => {
    if (!parsed.ok || parsed.value < 1 || parsed.value > INPUT_AMOUNT_LIMIT) {
      setFailure({ pattern: "inline", message: "金額は1円から1億円で入力してください。" });
      return false;
    }
    if (date < earliest || date > today) {
      setFailure({
        pattern: "inline",
        message: `日付は ${earliest}〜${today} の間で選んでください。`,
      });
      return false;
    }
    if (memo.trim().length > MEMO_MAX_LENGTH) {
      setFailure({ pattern: "inline", message: "メモは200文字以内で入力してください。" });
      return false;
    }
    if (row === null)
      return run(() =>
        call(
          () => api["top-ups"].$post({ json: { amount: parsed.value, occurredOn: date, memo } }),
          RecordTopUpResponse,
        ),
      );
    if (!changed) return false;
    const param = { id: String(row.id) };
    return row.kind === "expense"
      ? run(() =>
          call(() => api.expenses[":id"].$patch({ param, json: patch }), EditExpenseResponse),
        )
      : run(() =>
          call(() => api["top-ups"][":id"].$patch({ param, json: common }), EditTopUpResponse),
        );
  };
  return {
    amount,
    setAmount,
    date,
    setDate,
    memo,
    setMemo,
    category,
    setCategory,
    payment,
    setPayment,
    failure,
    busy,
    changed,
    save,
    clearFailure: () => setFailure(null),
    remove: () => (row === null ? Promise.resolve(false) : run(() => remove(row))),
  };
};
