import { describe, expect, it } from "vitest";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { COST_LINES_MAX } from "../../../contract/cost-line";
import type { SettlementDraftResponse } from "../../../contract/settlement-draft";
import {
  addAdhocRow,
  buildStep2Payload,
  countUnconfirmedStep2,
  createStep2Form,
  removeAdhocRow,
  renewalReminderNames,
  resetStep2RowToMaster,
  setStep2AdhocAmount,
  setStep2AdhocName,
  setStep2PreStartZero,
  toggleStep2Occasional,
  updateStep2RowAmount,
} from "./step2-form";

const sampleStep2: SettlementDraftResponse["step2"] = {
  lines: [
    {
      state: "confirmed",
      source: {
        kind: "recurring_cost",
        recurringCostId: 1,
        ruleKind: "fixed",
        costGroup: "living",
      },
      name: "家賃",
      amount: 70_000,
      edited: false,
    },
    {
      state: "confirmed",
      source: {
        kind: "recurring_cost",
        recurringCostId: 2,
        ruleKind: "annual_reserve",
        costGroup: "subscription",
      },
      name: "年払いソフト",
      amount: 417,
      edited: false,
    },
    {
      state: "unconfirmed",
      source: {
        kind: "recurring_cost",
        recurringCostId: 3,
        ruleKind: "variable",
        costGroup: "living",
      },
      name: "電気代",
    },
    {
      state: "confirmed",
      source: {
        kind: "recurring_cost",
        recurringCostId: 4,
        ruleKind: "occasional",
        costGroup: "living",
      },
      name: "水道代",
      amount: 0,
      edited: false,
    },
    {
      state: "confirmed",
      source: { kind: "adhoc" },
      name: "掃除用品",
      amount: 2500,
      edited: true,
    },
    {
      state: "unconfirmed",
      source: { kind: "pre_start" },
      name: "使い始める前の利用分",
    },
  ],
  previousActuals: [{ recurringCostId: 3, amount: 6400 }],
  occasionalHints: [4],
  renewalReminders: [2],
};

describe("step2-form（Step 2 定期支出・臨時固定費の状態管理）", () => {
  it("未編集の定額・年払い行は master として送出し、手動編集時のみ manual にして戻せる", () => {
    const initial = createStep2Form(sampleStep2);
    expect(countUnconfirmedStep2(initial.rows)).toBe(2);
    expect(renewalReminderNames(initial.rows)).toEqual(["年払いソフト"]);

    const untouchedPayload = buildStep2Payload(initial);
    expect(untouchedPayload).toEqual({
      ok: true,
      lines: [
        { kind: "recurring_cost", recurringCostId: 1, amount: { entry: "master" } },
        { kind: "recurring_cost", recurringCostId: 2, amount: { entry: "master" } },
        { kind: "recurring_cost", recurringCostId: 3, amount: { entry: "master" } },
        { kind: "recurring_cost", recurringCostId: 4, amount: { entry: "master" } },
        { kind: "adhoc", name: "掃除用品", amount: 2500 },
        { kind: "pre_start", amount: null },
      ],
    });

    // 同じ金額でも手で編集したら manual として送信する
    const editedSameAmount = updateStep2RowAmount(initial, "rc-1", "70000");
    const manualPayload = buildStep2Payload(editedSameAmount);
    expect(manualPayload.ok).toBe(true);
    if (manualPayload.ok) {
      expect(manualPayload.lines[0]).toEqual({
        kind: "recurring_cost",
        recurringCostId: 1,
        amount: { entry: "manual", value: 70_000 },
      });
    }

    // マスタ額に戻すと再び entry: "master" と元の金額に戻る
    const reset = resetStep2RowToMaster(editedSameAmount, "rc-1");
    expect(reset.rows[0]).toMatchObject({ entryMode: "master", amountText: "70000" });
    const resetPayload = buildStep2Payload(reset);
    expect(resetPayload.ok).toBe(true);
    if (resetPayload.ok) {
      expect(resetPayload.lines[0]).toEqual({
        kind: "recurring_cost",
        recurringCostId: 1,
        amount: { entry: "master" },
      });
    }
  });

  it("すでに edited=true で保存済みの定額行をマスタ額に戻すと amountText を空にし master を送る", () => {
    const editedDraft: SettlementDraftResponse["step2"] = {
      lines: [
        {
          state: "confirmed",
          source: {
            kind: "recurring_cost",
            recurringCostId: 10,
            ruleKind: "fixed",
            costGroup: "debt_minimum",
          },
          name: "奨学金",
          amount: 12_000,
          edited: true,
        },
      ],
      previousActuals: [],
      occasionalHints: [],
      renewalReminders: [],
    };

    const form = createStep2Form(editedDraft);
    expect(form.rows[0]).toMatchObject({ entryMode: "manual", masterAmount: null });

    const reset = resetStep2RowToMaster(form, "rc-10");
    expect(reset.rows[0]).toMatchObject({ entryMode: "master", amountText: "" });
    expect(buildStep2Payload(reset)).toEqual({
      ok: true,
      lines: [{ kind: "recurring_cost", recurringCostId: 10, amount: { entry: "master" } }],
    });
  });

  it("pre_start の「なし（0円）」・毎月変動の入力・不定期スイッチのオン／オフを変換する", () => {
    let state = createStep2Form(sampleStep2);
    state = setStep2PreStartZero(state);
    state = updateStep2RowAmount(state, "rc-3", "5,800");
    state = toggleStep2Occasional(state, "rc-4", true);
    expect(countUnconfirmedStep2(state.rows)).toBe(0);

    // 不定期をオンにしたまま空欄ならエラーになる
    const missingOccasional = buildStep2Payload(state);
    expect(missingOccasional).toEqual({
      ok: false,
      rowErrors: { "rc-4": "金額を入力するか、スイッチをオフにしてください。" },
      adhocSubmitError: null,
    });

    state = updateStep2RowAmount(state, "rc-4", "6200");
    const valid = buildStep2Payload(state);
    expect(valid).toEqual({
      ok: true,
      lines: [
        { kind: "recurring_cost", recurringCostId: 1, amount: { entry: "master" } },
        { kind: "recurring_cost", recurringCostId: 2, amount: { entry: "master" } },
        { kind: "recurring_cost", recurringCostId: 3, amount: { entry: "manual", value: 5800 } },
        { kind: "recurring_cost", recurringCostId: 4, amount: { entry: "manual", value: 6200 } },
        { kind: "adhoc", name: "掃除用品", amount: 2500 },
        { kind: "pre_start", amount: 0 },
      ],
    });

    // 不定期をオフに戻すと入力値が消え master 送信に戻る
    const turnedOff = toggleStep2Occasional(state, "rc-4", false);
    const turnedOffPayload = buildStep2Payload(turnedOff);
    expect(turnedOffPayload.ok).toBe(true);
    if (turnedOffPayload.ok) {
      expect(turnedOffPayload.lines[3]).toEqual({
        kind: "recurring_cost",
        recurringCostId: 4,
        amount: { entry: "master" },
      });
    }
  });

  it("臨時固定費の追加・削除・50 文字境界・1 億円上限・未追加入力の検知ができる", () => {
    let state = createStep2Form({
      lines: [],
      previousActuals: [],
      occasionalHints: [],
      renewalReminders: [],
    });

    // 未入力や上限超えはエラーにする
    state = setStep2AdhocName(state, "あ".repeat(51));
    state = setStep2AdhocAmount(state, String(INPUT_AMOUNT_LIMIT + 1));
    const invalidAdd = addAdhocRow(state);
    expect(invalidAdd.added).toBe(false);
    expect(invalidAdd.next.adhocNameError).toContain("50 文字以内");
    expect(invalidAdd.next.adhocAmountError).toContain("1 億円以下");

    // 入力途中のまま送信しようとすると警告を出す
    state = setStep2AdhocName(invalidAdd.next, "冠婚葬祭");
    state = setStep2AdhocAmount(state, "10,000");
    const pendingPayload = buildStep2Payload(state);
    expect(pendingPayload.ok).toBe(false);
    if (!pendingPayload.ok) {
      expect(pendingPayload.adhocSubmitError).toContain("臨時固定費を追加");
    }

    // 追加して送信・削除できる
    const added = addAdhocRow(state);
    expect(added.added).toBe(true);
    expect(added.next.rows).toHaveLength(1);
    const addedKey = added.next.rows[0]?.key ?? "";

    expect(buildStep2Payload(added.next)).toEqual({
      ok: true,
      lines: [{ kind: "adhoc", name: "冠婚葬祭", amount: 10_000 }],
    });

    const removed = removeAdhocRow(added.next, addedKey);
    expect(removed.rows).toHaveLength(0);
    expect(buildStep2Payload(removed)).toEqual({ ok: true, lines: [] });
  });

  it("行数が COST_LINES_MAX に達すると臨時固定費の追加を拒む", () => {
    const maxLines: SettlementDraftResponse["step2"]["lines"] = Array.from(
      { length: COST_LINES_MAX },
      (_, i) => ({
        state: "confirmed" as const,
        source: { kind: "adhoc" as const },
        name: `臨時${i + 1}`,
        amount: 100,
        edited: true,
      }),
    );
    let state = createStep2Form({
      lines: maxLines,
      previousActuals: [],
      occasionalHints: [],
      renewalReminders: [],
    });
    state = setStep2AdhocName(state, "上限超過");
    state = setStep2AdhocAmount(state, "500");

    const result = addAdhocRow(state);
    expect(result.added).toBe(false);
    expect(result.next.adhocSubmitError).toContain(String(COST_LINES_MAX));
  });
});
