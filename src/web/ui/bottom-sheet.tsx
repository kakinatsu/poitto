import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "./parts";

export const BottomSheet = ({
  open,
  busy,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open) dialog?.showModal();
    else dialog?.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="expense-title"
      className="quick-sheet w-full max-w-md rounded-t-card bg-surface p-4 text-text"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 id="expense-title" className="font-bold text-xl">
          支出を記録する
        </h2>
        <Button disabled={busy} variant="secondary" onClick={onClose}>
          閉じる
        </Button>
      </header>
      {open ? children : null}
    </dialog>
  );
};
