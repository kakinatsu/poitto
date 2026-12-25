// 未保存の変更があるまま画面を離れるときの、破棄の確認
import { useRef, useState } from "react";

/** dirty のときだけ確認を挟む。破棄に同意したら、離れるときの処理（action）を実行する */
export const useDiscardConfirm = (dirty: boolean) => {
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const pendingExitRef = useRef<(() => void) | null>(null);

  const requestExit = (action: () => void) => {
    if (!dirty) {
      action();
      return;
    }
    pendingExitRef.current = action;
    setDiscardConfirmOpen(true);
  };

  const confirmDiscard = () => {
    const action = pendingExitRef.current;
    pendingExitRef.current = null;
    setDiscardConfirmOpen(false);
    action?.();
  };

  const cancelDiscard = () => {
    pendingExitRef.current = null;
    setDiscardConfirmOpen(false);
  };

  return { discardConfirmOpen, requestExit, confirmDiscard, cancelDiscard };
};
