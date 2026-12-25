import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDiscardConfirm } from "./use-discard-confirm";

afterEach(cleanup);

describe("useDiscardConfirm（未保存の破棄の確認）", () => {
  it("未保存の変更が無ければ、確認せずにすぐ離れる", () => {
    const exit = vi.fn();
    const { result } = renderHook(() => useDiscardConfirm(false));
    act(() => result.current.requestExit(exit));
    expect(exit).toHaveBeenCalledTimes(1);
    expect(result.current.discardConfirmOpen).toBe(false);
  });

  it("未保存の変更があれば確認を開き、同意したときに 1 回だけ離れる", () => {
    const exit = vi.fn();
    const { result } = renderHook(() => useDiscardConfirm(true));
    act(() => result.current.requestExit(exit));
    expect(result.current.discardConfirmOpen).toBe(true);
    expect(exit).not.toHaveBeenCalled();

    act(() => result.current.confirmDiscard());
    expect(result.current.discardConfirmOpen).toBe(false);
    act(() => result.current.confirmDiscard());
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("取り消したら離れず、前の離れる処理も残さない", () => {
    const exit = vi.fn();
    const { result } = renderHook(() => useDiscardConfirm(true));
    act(() => result.current.requestExit(exit));
    act(() => result.current.cancelDiscard());
    expect(result.current.discardConfirmOpen).toBe(false);
    act(() => result.current.confirmDiscard());
    expect(exit).not.toHaveBeenCalled();
  });
});
