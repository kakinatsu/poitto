// 精算 Step 3 のカードの未払いの入力（要件 §5.3-3、ui-design §6.6）
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import type {
  SettlementDraftResponse,
  UpdateSettlementStep3Request,
} from "../../../contract/settlement-draft";
import { formatYen, parseYen } from "../../format/yen";

/** カードの未払いは、カード会社のアプリに出る 2 つの額を別々に入れ、足し算はアプリがする */
export type CardAmountField = "billed" | "pending";

export type Step3CardState = {
  readonly cardId: number;
  readonly name: string;
  /**
   * 保存済みの合計。サーバーは合計だけを持つので、2 つの額が分からないときにだけ入る。
   * 2 欄とも空欄なら、この合計のまま送る。分かるとき・未保存のときは null
   */
  readonly savedTotal: number | null;
  /** 次回請求額 */
  readonly billedText: string;
  /** 未確定の利用額 */
  readonly pendingText: string;
  readonly billedError: string | null;
  readonly pendingError: string | null;
};

/** この画面で最後に保存した、カードごとの 2 つの額 */
export type CardBreakdowns = ReadonlyMap<
  number,
  { readonly billed: number; readonly pending: number }
>;

type CardInput = UpdateSettlementStep3Request["cards"][number];

export type ParsedStep3Cards =
  | {
      readonly ok: true;
      readonly inputs: readonly CardInput[];
      readonly breakdowns: CardBreakdowns;
    }
  | { readonly ok: false; readonly cards: readonly Step3CardState[] };

const AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：120,000）。";
const CARD_TOTAL_ERROR = "次回請求額と未確定の利用額の合計が 1 億円を超えています。";

const missingError = (savedTotal: number): string =>
  `前に写した合計（${formatYen(savedTotal)}）を直すときは、この欄も入れてください（なければ 0）。`;

const isBlank = (text: string): boolean => text.trim() === "";

const readAmount = (text: string): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value <= INPUT_AMOUNT_LIMIT ? parsed.value : null;
};

/** 欄の並びは、応答の今写すべきカードの順（ui-design §6.6） */
export const createStep3Cards = (
  step3: SettlementDraftResponse["step3"],
  breakdowns: CardBreakdowns,
): readonly Step3CardState[] =>
  step3.activeCards.map(({ id, name }) => {
    const total = step3.balances?.cards.find((card) => card.cardId === id)?.unpaid ?? null;
    const card = { cardId: id, name, billedError: null, pendingError: null };
    if (total === null) {
      return { ...card, savedTotal: null, billedText: "", pendingText: "" };
    }
    // 合計が 0 円なら、どちらも 0 円である
    const known = total === 0 ? { billed: 0, pending: 0 } : breakdowns.get(id);
    return known !== undefined && known.billed + known.pending === total
      ? {
          ...card,
          savedTotal: null,
          billedText: String(known.billed),
          pendingText: String(known.pending),
        }
      : { ...card, savedTotal: total, billedText: "", pendingText: "" };
  });

export const setStep3CardAmount = (
  cards: readonly Step3CardState[],
  cardId: number,
  field: CardAmountField,
  text: string,
): readonly Step3CardState[] =>
  cards.map((card) => {
    if (card.cardId !== cardId) {
      return card;
    }
    // 2 つの額の組み合わせで出すエラーがあるので、どちらを直しても両方を消す
    const cleared = { ...card, billedError: null, pendingError: null };
    return field === "billed"
      ? { ...cleared, billedText: text }
      : { ...cleared, pendingText: text };
  });

type ReadCard =
  | { readonly kind: "saved_total"; readonly unpaid: number }
  | { readonly kind: "breakdown"; readonly billed: number; readonly pending: number }
  | {
      readonly kind: "invalid";
      readonly billedError: string | null;
      readonly pendingError: string | null;
    };

const readCard = (card: Step3CardState): ReadCard => {
  const { savedTotal, billedText, pendingText } = card;
  if (savedTotal !== null && isBlank(billedText) && isBlank(pendingText)) {
    return { kind: "saved_total", unpaid: savedTotal };
  }
  // 保存済みの合計があるときは、片方だけの入力を 0 円で補わない。もう片方の分が黙って消えるため
  const blankError = savedTotal === null ? null : missingError(savedTotal);
  const errorOf = (text: string, amount: number | null): string | null => {
    if (isBlank(text)) {
      return blankError;
    }
    return amount === null ? AMOUNT_ERROR : null;
  };
  const billed = isBlank(billedText) ? 0 : readAmount(billedText);
  const pending = isBlank(pendingText) ? 0 : readAmount(pendingText);
  const billedError = errorOf(billedText, billed);
  const pendingError = errorOf(pendingText, pending);
  if (billed === null || pending === null || billedError !== null || pendingError !== null) {
    return { kind: "invalid", billedError, pendingError };
  }
  return billed + pending > INPUT_AMOUNT_LIMIT
    ? { kind: "invalid", billedError: null, pendingError: CARD_TOTAL_ERROR }
    : { kind: "breakdown", billed, pending };
};

/** 2 つの額を足して送る形にする。読めない欄があれば、欄ごとのエラーを付けて返す */
export const parseStep3Cards = (cards: readonly Step3CardState[]): ParsedStep3Cards => {
  const read = cards.map((card) => ({ card, value: readCard(card) }));
  if (read.some(({ value }) => value.kind === "invalid")) {
    return {
      ok: false,
      cards: read.map(({ card, value }) => ({
        ...card,
        billedError: value.kind === "invalid" ? value.billedError : null,
        pendingError: value.kind === "invalid" ? value.pendingError : null,
      })),
    };
  }
  const inputs: CardInput[] = [];
  const breakdowns = new Map<number, { readonly billed: number; readonly pending: number }>();
  for (const { card, value } of read) {
    if (value.kind === "saved_total") {
      inputs.push({ cardId: card.cardId, unpaid: value.unpaid });
    } else if (value.kind === "breakdown") {
      inputs.push({ cardId: card.cardId, unpaid: value.billed + value.pending });
      breakdowns.set(card.cardId, { billed: value.billed, pending: value.pending });
    }
  }
  return { ok: true, inputs, breakdowns };
};
