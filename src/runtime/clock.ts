import { Instant } from "../domain/calendar/instant";
import type { Clock } from "../usecase/ports";

/** 現在時刻を読む唯一の時計（coding-guide §4.5）。Date.now() を呼んでよいのは runtime だけ */
export const systemClock: Clock = {
  now: () => {
    const now = Instant.of(Date.now());
    if (now.isErr()) {
      // 時刻が 1900〜9999 年の外にあるのは、実行環境の時計が壊れているときだけ
      throw new Error(`現在時刻が範囲の外です: ${JSON.stringify(now.error)}`);
    }
    return now.value;
  },
};
