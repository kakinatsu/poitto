// 選択・切り替え・折りたたみ部品（ui-design §5.1）
import { type ReactNode, useId, useState } from "react";
import { ChevronDownIcon } from "./icons";

type Option<T> = {
  readonly value: T;
  readonly label: string;
};

type ChipGroupProps<T extends string | number> = {
  readonly legend: string;
  readonly options: readonly Option<T>[];
  readonly value: T | null;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
};

export const ChipGroup = <T extends string | number>({
  legend,
  options,
  value,
  onChange,
  disabled = false,
}: ChipGroupProps<T>) => (
  <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-2">
    <legend className="font-medium text-sm text-text">{legend}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={
              selected
                ? "min-h-11 max-w-full break-words rounded-pill bg-primary px-3 py-2 text-left font-medium text-on-primary text-sm disabled:opacity-50"
                : "min-h-11 max-w-full break-words rounded-pill border border-border-strong bg-surface px-3 py-2 text-left text-sm text-text disabled:opacity-50"
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  </fieldset>
);

type SegmentedToggleProps<T extends string | number> = {
  readonly label: string;
  readonly options: readonly Option<T>[];
  readonly value: T | null;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
};

export const SegmentedToggle = <T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: SegmentedToggleProps<T>) => (
  <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-1.5">
    <legend className="font-medium text-sm text-text">{label}</legend>
    <div className="flex flex-wrap gap-2 rounded-control bg-surface-subtle p-1">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={
              selected
                ? "min-h-11 min-w-0 max-w-full flex-1 break-words rounded-control bg-primary px-3 py-2 text-center font-bold text-on-primary text-sm disabled:opacity-50"
                : "min-h-11 min-w-0 max-w-full flex-1 break-words rounded-control px-3 py-2 text-center font-medium text-sm text-text disabled:opacity-50"
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  </fieldset>
);

type SwitchRowProps = {
  readonly label: string;
  readonly description?: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
};

export const SwitchRow = ({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: SwitchRowProps) => {
  const labelId = useId();
  const descId = useId();

  return (
    <div className="flex min-h-11 min-w-0 items-center justify-between gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={labelId} className="break-words font-medium text-sm text-text">
          {label}
        </span>
        {description === undefined ? null : (
          <span id={descId} className="break-words text-muted text-xs">
            {description}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description === undefined ? undefined : descId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control border px-3 py-2 font-medium text-xs disabled:opacity-50 ${
          checked
            ? "border-primary bg-primary text-on-primary"
            : "border-border-strong bg-surface text-text"
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-flex h-4 w-7 items-center rounded-pill p-0.5 ${
            checked ? "justify-end bg-surface" : "justify-start bg-border-strong"
          }`}
        >
          <span className={`size-3 rounded-pill ${checked ? "bg-primary" : "bg-surface"}`} />
        </span>
        <span>{checked ? "オン" : "オフ"}</span>
      </button>
    </div>
  );
};

type AccordionSectionProps = {
  readonly title: string;
  readonly summary?: string;
  /** 折りたたんだ状態でも見出し直下に残す補助表示（例：まとめ払い積立の今月引き落とし） */
  readonly subline?: ReactNode;
  readonly defaultOpen?: boolean;
  readonly children: ReactNode;
};

export const AccordionSection = ({
  title,
  summary,
  subline,
  defaultOpen = false,
  children,
}: AccordionSectionProps) => {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <span className="min-w-0 flex-1 break-words font-bold text-sm text-text">{title}</span>
        <span className="flex shrink-0 items-center gap-2">
          {summary === undefined ? null : (
            <span className="text-muted text-xs tabular-nums">{summary}</span>
          )}
          <span className={open ? "rotate-180 text-muted" : "text-muted"}>
            <ChevronDownIcon size="sm" />
          </span>
        </span>
      </button>
      {subline === undefined ? null : (
        <div className="border-t border-border px-4 py-2 text-xs">{subline}</div>
      )}
      {open ? (
        <div
          id={contentId}
          className="flex min-w-0 flex-col gap-3 border-t border-border bg-surface-subtle p-4"
        >
          {children}
        </div>
      ) : null}
    </section>
  );
};
