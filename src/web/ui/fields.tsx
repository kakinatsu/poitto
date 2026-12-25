// 金額・日付・比率の入力部品（ui-design §2.3・§5.1）
import { useId } from "react";

type QuickAction = {
  readonly label: string;
  readonly onClick: () => void;
};

type YenFieldProps = {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly hint?: string;
  readonly error?: string | null;
  readonly disabled?: boolean;
  readonly quickActions?: readonly QuickAction[];
};

export const YenField = ({
  label,
  value,
  onChange,
  placeholder,
  hint,
  error = null,
  disabled = false,
  quickActions,
}: YenFieldProps) => {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const describedBy = [hint !== undefined ? hintId : null, error !== null ? errorId : null]
    .filter((id) => id !== null)
    .join(" ");

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={inputId} className="font-medium text-sm text-text">
        {label}
      </label>
      <div className="flex min-w-0 items-center gap-2">
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={error !== null}
          aria-describedby={describedBy === "" ? undefined : describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={`min-h-11 w-full min-w-0 rounded-control border bg-surface px-3 py-2 text-lg text-text tabular-nums disabled:bg-surface-subtle disabled:opacity-50 ${
            error !== null ? "border-danger" : "border-border-strong"
          }`}
        />
        <span className="shrink-0 font-medium text-sm text-text">円</span>
      </div>
      {quickActions !== undefined && quickActions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {quickActions.map((action) => (
            <button
              key={action.label}
              type="button"
              disabled={disabled}
              onClick={action.onClick}
              className="min-h-11 max-w-full break-words rounded-pill border border-border-strong bg-surface px-3 py-2 font-medium text-primary text-xs disabled:opacity-50"
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
      {hint === undefined ? null : (
        <span id={hintId} className="text-muted text-xs">
          {hint}
        </span>
      )}
      {error === null ? null : (
        <span id={errorId} role="alert" className="text-danger text-xs">
          {error}
        </span>
      )}
    </div>
  );
};

type DateFieldProps = {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly min?: string;
  readonly max?: string;
  readonly hint?: string;
  readonly error?: string | null;
  readonly disabled?: boolean;
};

export const DateField = ({
  label,
  value,
  onChange,
  min,
  max,
  hint,
  error = null,
  disabled = false,
}: DateFieldProps) => {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const describedBy = [hint !== undefined ? hintId : null, error !== null ? errorId : null]
    .filter((id) => id !== null)
    .join(" ");

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={inputId} className="font-medium text-sm text-text">
        {label}
      </label>
      {/* iOS の Safari は標準の見た目の日付入力を content-box にし、余白の分だけ枠からはみ出させるので、見た目を外す */}
      <input
        id={inputId}
        type="date"
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        aria-invalid={error !== null}
        aria-describedby={describedBy === "" ? undefined : describedBy}
        onChange={(event) => onChange(event.target.value)}
        className={`min-h-11 appearance-none w-full min-w-0 rounded-control border bg-surface px-3 py-2 text-base text-text tabular-nums disabled:bg-surface-subtle disabled:opacity-50 ${
          error !== null ? "border-danger" : "border-border-strong"
        }`}
      />
      {hint === undefined ? null : (
        <span id={hintId} className="text-muted text-xs">
          {hint}
        </span>
      )}
      {error === null ? null : (
        <span id={errorId} role="alert" className="text-danger text-xs">
          {error}
        </span>
      )}
    </div>
  );
};

type PercentFieldProps = {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly hint?: string;
  readonly error?: string | null;
  readonly disabled?: boolean;
};

export const PercentField = ({
  label,
  value,
  onChange,
  placeholder,
  hint,
  error = null,
  disabled = false,
}: PercentFieldProps) => {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const describedBy = [hint !== undefined ? hintId : null, error !== null ? errorId : null]
    .filter((id) => id !== null)
    .join(" ");

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={inputId} className="font-medium text-sm text-text">
        {label}
      </label>
      <div className="flex min-w-0 items-center gap-2">
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={error !== null}
          aria-describedby={describedBy === "" ? undefined : describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={`min-h-11 w-full min-w-0 rounded-control border bg-surface px-3 py-2 text-lg text-text tabular-nums disabled:bg-surface-subtle disabled:opacity-50 ${
            error !== null ? "border-danger" : "border-border-strong"
          }`}
        />
        <span className="shrink-0 font-medium text-sm text-text">%</span>
      </div>
      {hint === undefined ? null : (
        <span id={hintId} className="text-muted text-xs">
          {hint}
        </span>
      )}
      {error === null ? null : (
        <span id={errorId} role="alert" className="text-danger text-xs">
          {error}
        </span>
      )}
    </div>
  );
};
