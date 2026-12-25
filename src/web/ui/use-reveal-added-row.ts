// 追加した行を画面内に出すフック。追加ボタンが下端に固定されていて、一覧の途中からでも押せるため
import { useEffect, useRef } from "react";

/** 追加シートを開いた状態から行が増えたとき、一覧の末尾の行までスクロールする。復元で増えたときは動かさない */
export const useRevealAddedRow = (rowCount: number, adding: boolean) => {
  const listRef = useRef<HTMLUListElement>(null);
  const previous = useRef({ rowCount, adding });

  useEffect(() => {
    const before = previous.current;
    previous.current = { rowCount, adding };
    if (before.adding && rowCount > before.rowCount) {
      listRef.current?.lastElementChild?.scrollIntoView({ block: "center" });
    }
  }, [rowCount, adding]);

  return listRef;
};
