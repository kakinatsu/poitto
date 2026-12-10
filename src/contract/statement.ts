import { z } from "zod";
import { entityIdParam } from "./id";

/** GET /api/statement。明細を出すサイクルを 1 つ指定する */
export const StatementQuery = z.strictObject({ cycleId: entityIdParam });
export type StatementQuery = z.infer<typeof StatementQuery>;

export const StatementResponse = z.strictObject({ markdown: z.string().min(1) });
export type StatementResponse = z.infer<typeof StatementResponse>;
