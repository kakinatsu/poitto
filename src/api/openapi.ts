// ルートの検証と、OpenAPI の宣言（docs/generated/api/ の生成元）。
// 要求の検証は hono-openapi の validator で行う。検証に使う Zod のスキーマが、そのまま生成物の要求の形になる。
// 応答は、成功の形（contract の <操作>Response）だけを宣言する。失敗は共通の ErrorResponse を 4XX と 500 に付ける。
// ルートごとの失敗の種類と状態コードは宣言しない。宣言は手書きになり、toFailure との食い違いを機械で止められないため（domain-design §8）。
import type { Context } from "hono";
import { describeRoute, resolver } from "hono-openapi";
import { z } from "zod";
import { ApiError } from "../contract/error";
import { invalidRequestFromIssues, type StandardIssue } from "./error-response";
import { fail } from "./respond";

/** 検証の結果（@hono/standard-validator の Hook が受け取る形のうち、使うものだけを書く） */
type ValidationResult =
  | { readonly success: true }
  | { readonly success: false; readonly error: readonly StandardIssue[] };

/** 検証の失敗を 400 InvalidRequest にする。validator の第 3 引数に渡す */
export const onInvalid = (result: ValidationResult, c: Context) =>
  result.success ? undefined : fail(c, invalidRequestFromIssues(result.error));

type SuccessResponse = {
  readonly status: 200 | 201 | 204;
  readonly description: string;
  /** 本文の形。204 のように本文がない応答では省く */
  readonly schema?: z.ZodType;
};

const jsonContent = (schema: z.ZodType) => ({ "application/json": { schema: resolver(schema) } });

/**
 * 生成物に載せる ErrorResponse。contract の ErrorResponse と同じ形で、ApiError に名前（components.schemas）を付ける。
 * 名前がないと、Markdown がルートごとに失敗の全種類を展開し、読めない長さになる
 */
const documentedErrorResponse = z.strictObject({ error: ApiError.meta({ id: "ApiError" }) });

/** generateSpecs に渡す設定。失敗の応答は 1 か所で定義し、各ルートから参照する */
export const specOptions = {
  documentation: {
    info: {
      title: "ぽいっとすいーぷ API",
      version: "0",
      description:
        "コードから生成した API の定義。失敗の種類と状態コードの対応は docs/domain-design.md §8 にある。",
    },
    components: {
      responses: {
        Error: {
          description: "要求の不備・対象がない・競合など（種類と状態コードは domain-design §8）",
          content: jsonContent(documentedErrorResponse),
        },
        InternalError: {
          description: "想定外の失敗（type は InternalError）",
          content: jsonContent(documentedErrorResponse),
        },
      },
    },
  },
  // 検証の失敗（400）は、各ルートの 4XX（Error）に含まれる
  defaultValidationErrorResponse: false,
};

/** ルートを OpenAPI に載せる。付け忘れたルートは生成物に出ず、test/scenarios/api-docs.test.ts が落ちる */
export const documented = (summary: string, ...successes: readonly SuccessResponse[]) =>
  describeRoute({
    summary,
    responses: {
      ...Object.fromEntries(
        successes.map(({ status, description, schema }) => [
          String(status),
          schema === undefined ? { description } : { description, content: jsonContent(schema) },
        ]),
      ),
      "4XX": { $ref: "#/components/responses/Error" },
      "500": { $ref: "#/components/responses/InternalError" },
    },
  });
