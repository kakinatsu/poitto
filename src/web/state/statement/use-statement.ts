// 明細出力画面（/statement）の状態と API 呼び出し（要件 §5.7、ui-design §5.2・§6.5）
import { useCallback, useEffect, useRef, useState } from "react";
import { ListSettlementsResponse } from "../../../contract/settlement";
import { StatementResponse } from "../../../contract/statement";
import { api } from "../api-client";
import { type CallResult, call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

/** 明細を出せるサイクル。今のサイクルと、精算を確定したサイクル（新しい順） */
export type StatementCycleOption =
  | { readonly kind: "current"; readonly cycleId: number; readonly startedOn: string }
  | {
      readonly kind: "settled";
      readonly cycleId: number;
      readonly payMonth: { readonly year: number; readonly month: number } | null;
      readonly completedAt: string;
    };

/** クリップボードへの書き込み。テストで差し替える */
export type ClipboardWriter = (text: string) => Promise<void>;

const browserClipboard: ClipboardWriter = (text) => navigator.clipboard.writeText(text);

type Failure = Exclude<CallResult<unknown>, { readonly kind: "ok" }>;

export const useStatement = ({
  currentCycleId,
  currentCycleStartedOn,
  onNotSetUp,
  writeClipboard = browserClipboard,
}: {
  readonly currentCycleId: number;
  readonly currentCycleStartedOn: string;
  readonly onNotSetUp: () => Promise<void>;
  readonly writeClipboard?: ClipboardWriter;
}) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);
  const [options, setOptions] = useState<readonly StatementCycleOption[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState(currentCycleId);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const statementSeqRef = useRef(0);
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;
  const writeClipboardRef = useRef(writeClipboard);
  writeClipboardRef.current = writeClipboard;

  /** 失敗の扱い。セットアップ前なら /setup へ、ログイン切れ・500・通信断なら回復画面、それ以外はバナー */
  const showFailure = useCallback(async (result: Failure) => {
    const action = classifyFailure(result);
    switch (action.pattern) {
      case "transition":
        if (action.to === "/setup") {
          await onNotSetUpRef.current();
          return;
        }
        setBannerError(failureMessage(result));
        return;
      case "unavailable":
        setUnavailableOverlay(action.message);
        return;
      case "inline":
      case "banner":
      case "blocking_list":
      case "confirm":
        setBannerError(failureMessage(result));
        return;
    }
  }, []);

  const fetchStatement = useCallback(
    async (cycleId: number) => {
      const seq = statementSeqRef.current + 1;
      statementSeqRef.current = seq;
      setFetching(true);
      setBannerError(null);
      setCopyNotice(null);
      setCopyError(null);
      setMarkdown(null);
      const result = await call(
        () => api.statement.$get({ query: { cycleId: String(cycleId) } }),
        StatementResponse,
      );
      if (statementSeqRef.current !== seq) {
        return;
      }
      setFetching(false);
      if (result.kind !== "ok") {
        await showFailure(result);
        return;
      }
      setMarkdown(result.value.markdown);
    },
    [showFailure],
  );

  const load = useCallback(async () => {
    setPhase("loading");
    setLoadError(null);
    setUnavailableOverlay(null);
    const settlements = await call(() => api.settlements.$get(), ListSettlementsResponse);
    if (settlements.kind === "failed" && settlements.error.type === "NotSetUp") {
      await onNotSetUpRef.current();
      return;
    }
    if (settlements.kind !== "ok") {
      setLoadError(failureMessage(settlements) ?? "精算の履歴を読み込めませんでした。");
      setPhase("unavailable");
      return;
    }
    setOptions([
      { kind: "current", cycleId: currentCycleId, startedOn: currentCycleStartedOn },
      ...settlements.value.settlements.map(
        (settlement): StatementCycleOption => ({
          kind: "settled",
          cycleId: settlement.cycleId,
          payMonth: settlement.payMonth,
          completedAt: settlement.completedAt,
        }),
      ),
    ]);
    setSelectedCycleId(currentCycleId);
    setPhase("ready");
    await fetchStatement(currentCycleId);
  }, [currentCycleId, currentCycleStartedOn, fetchStatement]);

  useEffect(() => {
    void load();
    return () => {
      statementSeqRef.current += 1;
    };
  }, [load]);

  const select = (cycleId: number) => {
    if (cycleId === selectedCycleId) {
      return;
    }
    setSelectedCycleId(cycleId);
    void fetchStatement(cycleId);
  };

  const copy = async () => {
    if (markdown === null) {
      return;
    }
    setCopyNotice(null);
    setCopyError(null);
    try {
      await writeClipboardRef.current(markdown);
      setCopyNotice("明細をコピーしました。");
    } catch {
      setCopyError(
        "コピーできませんでした。下の明細を長押しして選択し、手動でコピーしてください。",
      );
    }
  };

  return {
    phase,
    loadError,
    unavailableOverlay,
    options,
    selectedCycleId,
    markdown,
    fetching,
    bannerError,
    copyNotice,
    copyError,
    select,
    copy: () => void copy(),
    retryStatement: () => void fetchStatement(selectedCycleId),
    dismissCopyNotice: () => setCopyNotice(null),
    reload: () => void load(),
  };
};
