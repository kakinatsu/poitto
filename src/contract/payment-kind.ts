import { z } from "zod";

/** 支払方法（要件 §4 用語、schema §3.2） */
export const PaymentKind = z.enum(["debit", "external"]);
export type PaymentKind = z.infer<typeof PaymentKind>;
