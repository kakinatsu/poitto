// 定期支出マスタの出力画面（/settings/recurring-costs/export）の状態と API 呼び出し（ui-design §5.2）
import { useCallback, useEffect, useRef, useState } from "react";
import { RecurringCostsMarkdownResponse } from "../../../contract/recurring-cost";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import { browserTextFileSaver, type TextFileSaver } from "../save-text-file";

const FILE_NAME = "定期支出マスタ.md";
const LOAD_FAILED = "定期支出を読み込めませんでした。";

type Load =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable"; readonly message: string }
  | { readonly kind: "ready"; readonly markdown: string };

export const useRecurringCostExport = ({
  onNotSetUp,
  writeClipboard = (text) => navigator.clipboard.writeText(text),
  saveFile = browserTextFileSaver,
}: {
  readonly onNotSetUp: () => Promise<void>;
  readonly writeClipboard?: (text: string) => Promise<void>;
  readonly saveFile?: TextFileSaver;
}) => {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const [outputError, setOutputError] = useState<string | null>(null);

  const loadSeqRef = useRef(0);
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const reload = useCallback(async () => {
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setLoad({ kind: "loading" });
    const result = await call(
      () => api["recurring-costs"].markdown.$get(),
      RecurringCostsMarkdownResponse,
    );
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (result.kind === "ok") {
      setLoad({ kind: "ready", markdown: result.value.markdown });
      return;
    }
    const action = classifyFailure(result);
    if (action.pattern === "transition" && action.to === "/setup") {
      await onNotSetUpRef.current();
      return;
    }
    setLoad({ kind: "unavailable", message: failureMessage(result) ?? LOAD_FAILED });
  }, []);

  useEffect(() => {
    void reload();
    return () => {
      loadSeqRef.current += 1;
    };
  }, [reload]);

  const copy = async (markdown: string) => {
    setNotice(null);
    setOutputError(null);
    try {
      await writeClipboard(markdown);
      setNotice("定期支出マスタをコピーしました。");
    } catch {
      setOutputError(
        "コピーできませんでした。下の内容を長押しして選択し、手動でコピーしてください。",
      );
    }
  };

  const save = async (markdown: string) => {
    setNotice(null);
    setOutputError(null);
    try {
      const result = await saveFile(FILE_NAME, markdown);
      // 共有シートは、保存できたかを利用者に自分で見せる。ダウンロードだけ、こちらから知らせる
      if (result === "downloaded") {
        setNotice(`「${FILE_NAME}」をダウンロードしました。`);
      }
    } catch {
      setOutputError(
        "ファイルに保存できませんでした。「テキストをコピー」で内容を取り出してください。",
      );
    }
  };

  return {
    load,
    notice,
    outputError,
    reload: () => void reload(),
    copy: (markdown: string) => void copy(markdown),
    save: (markdown: string) => void save(markdown),
    dismissNotice: () => setNotice(null),
  };
};
