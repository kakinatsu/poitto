// 下から出るシート（広い画面では中央のダイアログ）と確認ダイアログ（ui-design §5.1・§5.2 パターン 4・§5.3）
import { type ReactNode, useEffect, useId, useRef } from "react";
import { CloseIcon } from "./icons";
import { Button } from "./parts";

type BottomSheetProps = {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly dismissible?: boolean;
  readonly children: ReactNode;
};

export const BottomSheet = ({
  open,
  title,
  onClose,
  dismissible = true,
  children,
}: BottomSheetProps) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 初回フォーカスは開いたときだけ。onClose に依存させると、再描画のたびに入力欄から奪う
    if (open) {
      dialogRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !dismissible) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, dismissible, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center lg:p-4">
      {dismissible ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="閉じる"
          onClick={onClose}
          className="fixed inset-0 bg-overlay"
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-overlay" />
      )}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 flex max-h-dvh w-full max-w-md flex-col rounded-t-card bg-surface pb-safe-0 lg:max-h-full lg:rounded-card"
      >
        <div className="flex min-h-12 items-center justify-between gap-2 border-b border-border px-4 py-2">
          <h2 id={titleId} className="min-w-0 flex-1 truncate font-bold text-base text-text">
            {title}
          </h2>
          {dismissible ? (
            <button
              type="button"
              aria-label="閉じる"
              onClick={onClose}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-muted"
            >
              <CloseIcon size="md" />
            </button>
          ) : null}
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
};

type ConfirmDialogProps = {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly details?: readonly string[];
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly tone?: "primary" | "danger";
  /** 同意必須ダイアログ保護のため既定は false（ui-design §5.3） */
  readonly dismissible?: boolean;
  readonly busy?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

export const ConfirmDialog = ({
  open,
  title,
  description,
  details,
  confirmLabel,
  cancelLabel = "やめる",
  tone = "primary",
  dismissible = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) => {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const canDismiss = dismissible && !busy;

  useEffect(() => {
    // 初回フォーカスは開いたときだけ。onCancel に依存させると、再描画のたびにボタンから奪う
    if (open) {
      dialogRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !canDismiss) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCancel();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, canDismiss, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {canDismiss ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="閉じる"
          onClick={onCancel}
          className="fixed inset-0 bg-overlay"
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-overlay" />
      )}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="relative z-10 flex w-full max-w-md flex-col gap-4 rounded-card bg-surface p-5"
      >
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="font-bold text-lg text-text">
            {title}
          </h2>
          <p id={descId} className="text-sm text-text">
            {description}
          </p>
          {details !== undefined && details.length > 0 ? (
            <ul className="flex list-disc flex-col gap-1 rounded-control bg-surface-subtle py-2 pr-3 pl-7 text-xs text-text">
              {details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
