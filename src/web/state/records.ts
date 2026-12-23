import { useState } from "react";
import useSWR from "swr";
import { INPUT_AMOUNT_LIMIT } from "../../contract/amount";
import { ListCategoriesResponse } from "../../contract/category";
import { ErrorResponse } from "../../contract/error";
import { EditExpenseResponse, type Expense, ListExpensesResponse } from "../../contract/expense";
import { GetSettlementDraftResponse } from "../../contract/settlement-draft";
import { MEMO_MAX_LENGTH } from "../../contract/text";
import { formatDate } from "../format/date";
import { parseYen } from "../format/yen";
import { api } from "./api-client";
import { type CallResult, call } from "./call";
import { classifyFailure, type UiErrorAction } from "./error-message";

export type RecordRow = Expense & { readonly kind: "expense" };
const recordsKey = "current-cycle-records";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

const loadRecords = async () => {
  const [expenses, categories, draft] = await Promise.all([
    call(() => api.expenses.$get(), ListExpensesResponse),
    call(() => api.categories.$get(), ListCategoriesResponse),
    call(() => api.settlement.draft.$get(), GetSettlementDraftResponse),
  ]);
  if (expenses.kind !== "ok") return { kind: "failed", action: classifyFailure(expenses) } as const;
  if (categories.kind !== "ok")
    return { kind: "failed", action: classifyFailure(categories) } as const;
  if (draft.kind !== "ok" && !(draft.kind === "failed" && draft.error.type === "NotFound")) {
    return { kind: "failed", action: classifyFailure(draft) } as const;
  }
  const settlementStep3Done = draft.kind === "ok" && draft.value.step3.balances !== null;
  const rows: RecordRow[] = expenses.value.expenses.map((row) => ({
    ...row,
    kind: "expense" as const,
  }));
  rows.sort(
    (a, b) =>
      b.occurredOn.localeCompare(a.occurredOn) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id - a.id,
  );
  // SWR は中身を比べて再描画を決めるが、Map の中身は見ない。Map で返すと修正が一覧に出ないため、配列で返す
  const groups: { readonly date: string; readonly rows: RecordRow[] }[] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last?.date === row.occurredOn) last.rows.push(row);
    else groups.push({ date: row.occurredOn, rows: [row] });
  }
  return {
    kind: "ready",
    groups,
    categories: categories.value.categories,
    expenses: expenses.value.expenses.length,
    settlementStep3Done,
  } as const;
};
export const useRecords = () => useSWR(recordsKey, loadRecords);

const remove = async (row: RecordRow): Promise<CallResult<null>> => {
  const param = { id: String(row.id) };
  try {
    const response = await api.expenses[":id"].$delete({ param });
    if (response.status === 204) return { kind: "ok", value: null };
    const parsed = ErrorResponse.safeParse(await response.json());
    if (!response.ok && parsed.success) return { kind: "failed", error: parsed.data.error };
  } catch {
    return { kind: "unreachable" };
  }
  return { kind: "unreachable" };
};

export const useRecordEditor = (row: RecordRow, today: string, earliest: string) => {
  const [amount, setAmount] = useState(String(row.amount));
  const [points, setPoints] = useState(String(row.pointsUsed));
  const [date, setDate] = useState(row.occurredOn);
  const [memo, setMemo] = useState(row.memo ?? "");
  const [category, setCategory] = useState(row.categoryId);
  const [failure, setFailure] = useState<UiErrorAction | null>(null);
  const [busy, setBusy] = useState(false);

  const parsedAmount = parseYen(amount);
  const parsedPoints = points.trim() === "" ? { ok: true as const, value: 0 } : parseYen(points);

  const patch = {
    ...(parsedAmount.ok && parsedAmount.value !== row.amount ? { amount: parsedAmount.value } : {}),
    ...(parsedPoints.ok && parsedPoints.value !== row.pointsUsed
      ? { pointsUsed: parsedPoints.value }
      : {}),
    ...(date !== row.occurredOn ? { occurredOn: date } : {}),
    ...((memo.trim() || null) !== (row.memo ?? null) ? { memo: memo.trim() || null } : {}),
    ...(category !== row.categoryId ? { categoryId: category } : {}),
  };
  const changed = Object.keys(patch).length > 0 || !parsedAmount.ok || !parsedPoints.ok;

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
    if (!parsedAmount.ok || parsedAmount.value > INPUT_AMOUNT_LIMIT) {
      setFailure({
        pattern: "inline",
        message: "金額は 0 円以上 1 億円以下の整数で入れてください。",
      });
      return false;
    }
    if (!parsedPoints.ok || parsedPoints.value > INPUT_AMOUNT_LIMIT) {
      setFailure({
        pattern: "inline",
        message: "ポイントは 0 以上 1 億以下の整数で入れてください。",
      });
      return false;
    }
    if (parsedAmount.value + parsedPoints.value < 1) {
      setFailure({
        pattern: "inline",
        message: "金額とポイントの合計は 1 円以上にしてください。",
      });
      return false;
    }
    if (!ISO_DATE.test(date) || date < earliest || date > today) {
      setFailure({
        pattern: "inline",
        message: `日付は ${formatDate(earliest)}〜${formatDate(today)} の間で選んでください。`,
      });
      return false;
    }
    if (memo.trim().length > MEMO_MAX_LENGTH) {
      setFailure({
        pattern: "inline",
        message: `メモは ${MEMO_MAX_LENGTH} 文字以内で入力してください。`,
      });
      return false;
    }
    if (Object.keys(patch).length === 0) return false;
    const param = { id: String(row.id) };
    return run(() =>
      call(() => api.expenses[":id"].$patch({ param, json: patch }), EditExpenseResponse),
    );
  };

  return {
    amount,
    setAmount,
    points,
    setPoints,
    date,
    setDate,
    memo,
    setMemo,
    category,
    setCategory,
    failure,
    busy,
    changed,
    save,
    clearFailure: () => setFailure(null),
    remove: () => run(() => remove(row)),
  };
};
