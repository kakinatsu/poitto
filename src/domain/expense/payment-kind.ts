/** 支払方法（要件 §4 用語、schema §3.2）。外部払いの手段が複数あっても、内部では区別しない */
export type PaymentKind = "debit" | "external";
