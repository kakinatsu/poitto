import { z } from "zod";
import { positiveInputAmount } from "./amount";
import { instant, plainDate } from "./calendar";
import { entityId, entityIdParam } from "./id";
import { optionalText } from "./text";

/** 応答の途中補充（schema §4.3） */
export const DebitTopUp = z.strictObject({
  id: entityId,
  createdAt: instant,
  occurredOn: plainDate,
  amount: positiveInputAmount,
  memo: optionalText,
});
export type DebitTopUp = z.infer<typeof DebitTopUp>;

/** GET /api/top-ups。今のサイクルの途中補充 */
export const ListTopUpsResponse = z.strictObject({ topUps: z.array(DebitTopUp) });
export type ListTopUpsResponse = z.infer<typeof ListTopUpsResponse>;

/** POST /api/top-ups（要件 §5.2）。occurredOn を省略すると登録日（JST）になる */
export const RecordTopUpRequest = z.strictObject({
  amount: positiveInputAmount,
  occurredOn: plainDate.optional(),
  memo: optionalText.optional(),
});
export type RecordTopUpRequest = z.infer<typeof RecordTopUpRequest>;

export const RecordTopUpResponse = DebitTopUp;
export type RecordTopUpResponse = z.infer<typeof RecordTopUpResponse>;

/** PATCH・DELETE /api/top-ups/:id のパス */
export const TopUpParams = z.strictObject({ id: entityIdParam });
export type TopUpParams = z.infer<typeof TopUpParams>;

/** PATCH /api/top-ups/:id。送った項目だけを変える。項目が 1 つも無い要求は拒む */
export const EditTopUpRequest = z
  .strictObject({
    amount: positiveInputAmount.optional(),
    occurredOn: plainDate.optional(),
    memo: optionalText.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0);
export type EditTopUpRequest = z.infer<typeof EditTopUpRequest>;

export const EditTopUpResponse = DebitTopUp;
export type EditTopUpResponse = z.infer<typeof EditTopUpResponse>;
