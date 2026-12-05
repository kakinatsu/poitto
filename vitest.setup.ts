import { Err, Ok } from "better-result";
import { expect } from "vitest";

// better-result の Ok・Err は、Result.gen の yield* のために反復可能（Symbol.iterator を持つ）。
// Vitest の toEqual は反復可能な値を中身の列として比べるため、Err を比べると Err の反復が失敗する。
// そこで、状態（成功か失敗か）と中身だけで比べる。
// 引数と this の型は addEqualityTesters の引数から推論させる（Vitest は Tester 型を公開していない）。
expect.addEqualityTesters([
  function resultEquality(a, b, customTesters) {
    const aIsResult = a instanceof Ok || a instanceof Err;
    const bIsResult = b instanceof Ok || b instanceof Err;
    if (!aIsResult && !bIsResult) {
      return undefined;
    }
    if (a instanceof Ok && b instanceof Ok) {
      return this.equals(a.value, b.value, customTesters);
    }
    if (a instanceof Err && b instanceof Err) {
      return this.equals(a.error, b.error, customTesters);
    }
    return false;
  },
]);
