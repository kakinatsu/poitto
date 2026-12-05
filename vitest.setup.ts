import { Err, Ok } from "better-result";
import { expect, type TesterContext } from "vitest";

// better-result の Ok・Err は、Result.gen の yield* のために反復可能（Symbol.iterator を持つ）。
// Vitest の toEqual は反復可能な値を中身の列として比べるため、Err を比べると Err の反復が失敗する。
// そこで、状態（成功か失敗か）と中身だけで比べる。
expect.addEqualityTesters([
  function resultEquality(this: TesterContext, a: unknown, b: unknown) {
    const aIsResult = a instanceof Ok || a instanceof Err;
    const bIsResult = b instanceof Ok || b instanceof Err;
    if (!aIsResult && !bIsResult) {
      return undefined;
    }
    if (a instanceof Ok && b instanceof Ok) {
      return this.equals(a.value, b.value, this.customTesters);
    }
    if (a instanceof Err && b instanceof Err) {
      return this.equals(a.error, b.error, this.customTesters);
    }
    return false;
  },
]);
