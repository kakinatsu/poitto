// 状態表示・フィードバック部品（ui-design §5.1・§5.2・§5.3）
import { type ReactNode, useEffect } from "react";
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from "./icons";
import { Button } from "./parts";

type BadgeTone = "neutral" | "primary" | "danger" | "warning" | "success";

const badgeToneClass = (tone: BadgeTone): string => {
  switch (tone) {
    case "neutral":
      return "bg-surface-subtle text-text";
    case "primary":
      return "bg-primary-soft text-primary";
    case "danger":
      return "bg-danger-soft text-danger";
    case "warning":
      return "bg-warning-soft text-warning";
    case "success":
      return "bg-success-soft text-success";
  }
};

export const Badge = ({
  children,
  tone = "neutral",
}: {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
}) => (
  <span
    className={`inline-flex max-w-full items-center break-words rounded-pill px-2.5 py-0.5 font-medium text-xs ${badgeToneClass(tone)}`}
  >
    {children}
  </span>
);

type BannerTone = "warning" | "danger" | "success" | "info";

export type BannerItem = {
  readonly key?: string;
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
};

type BannerProps = {
  readonly tone: BannerTone;
  readonly title?: string;
  readonly message?: string;
  readonly items?: readonly BannerItem[];
  readonly action?: { readonly label: string; readonly onClick: () => void };
};

const bannerToneClass = (tone: BannerTone): string => {
  switch (tone) {
    case "warning":
      return "border-warning-border bg-warning-soft text-warning";
    case "danger":
      return "border-danger bg-danger-soft text-danger";
    case "success":
      return "border-border bg-success-soft text-success";
    case "info":
      return "border-border bg-primary-soft text-primary";
  }
};

const BannerIcon = ({ tone }: { readonly tone: BannerTone }) => {
  switch (tone) {
    case "warning":
    case "danger":
      return <AlertIcon size="sm" />;
    case "success":
      return <CheckIcon size="sm" />;
    case "info":
      return <InfoIcon size="sm" />;
  }
};

export const Banner = ({ tone, title, message, items, action }: BannerProps) => {
  const role = tone === "danger" || tone === "warning" ? "alert" : "status";
  return (
    <div
      role={role}
      className={`flex min-w-0 flex-col gap-2 rounded-card border p-4 text-sm ${bannerToneClass(tone)}`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <span className="mt-0.5 shrink-0">
          <BannerIcon tone={tone} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {title === undefined ? null : <p className="break-words font-bold">{title}</p>}
          {message === undefined ? null : <p className="break-words">{message}</p>}
        </div>
      </div>
      {items !== undefined && items.length > 0 ? (
        <ul className="flex min-w-0 flex-col gap-2">
          {items.map((item, index) => (
            <li
              key={item.key ?? `${index}-${item.message}`}
              className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-control bg-surface p-2 text-text"
            >
              <span className="min-w-0 flex-1 break-words text-xs">{item.message}</span>
              {item.actionLabel !== undefined && item.onAction !== undefined ? (
                <button
                  type="button"
                  onClick={item.onAction}
                  className="min-h-11 shrink-0 rounded-control border border-border-strong bg-surface px-3 py-2 font-medium text-primary text-xs"
                >
                  {item.actionLabel}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {action === undefined ? null : (
        <div className="flex">
          <Button variant="secondary" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      )}
    </div>
  );
};

const clampPercent = (value: number): number =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;

export const ProgressBar = ({
  value,
  label,
  over = false,
}: {
  readonly value: number;
  readonly label: string;
  readonly over?: boolean;
}) => (
  <progress
    value={clampPercent(value)}
    max={100}
    aria-label={label}
    className={`h-2 w-full rounded-pill bg-surface-subtle ${over ? "text-danger" : "text-primary"}`}
  />
);

export const Toast = ({
  message,
  onDismiss,
  durationMs = 4000,
}: {
  readonly message: string | null;
  readonly onDismiss?: () => void;
  readonly durationMs?: number;
}) => {
  useEffect(() => {
    if (message === null || onDismiss === undefined) {
      return;
    }
    const timerId = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timerId);
  }, [message, onDismiss, durationMs]);

  if (message === null) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-safe-20 z-40 mx-auto max-w-md px-4"
    >
      <div className="flex min-h-11 items-center justify-between gap-2 rounded-control border border-border bg-success-soft px-4 py-2 text-sm text-success">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <CheckIcon size="sm" />
          <span className="whitespace-pre-line break-words font-medium">{message}</span>
        </span>
        {onDismiss === undefined ? null : (
          <button
            type="button"
            aria-label="閉じる"
            onClick={onDismiss}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-control px-2 text-success"
          >
            <CloseIcon size="sm" />
          </button>
        )}
      </div>
    </div>
  );
};

export const EmptyState = ({
  title,
  description,
  action,
}: {
  readonly title: string;
  readonly description?: string;
  readonly action?: { readonly label: string; readonly onClick: () => void };
}) => (
  <div className="flex min-w-0 flex-col items-center gap-3 rounded-card border border-border bg-surface p-6 text-center">
    <p className="font-bold text-base text-text">{title}</p>
    {description === undefined ? null : <p className="text-muted text-sm">{description}</p>}
    {action === undefined ? null : (
      <div className="flex w-full">
        <Button onClick={action.onClick}>{action.label}</Button>
      </div>
    )}
  </div>
);
