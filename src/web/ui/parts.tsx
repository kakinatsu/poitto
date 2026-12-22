// 画面で共通に使う小さな部品。props を受け取って描くだけ（coding-guide §2.5 ui）
import { type ReactNode, useId } from "react";

export const Page = ({ children }: { readonly children: ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pt-6 pb-safe-6">
    {children}
  </main>
);

export const Card = ({
  children,
  variant = "default",
}: {
  readonly children: ReactNode;
  readonly variant?: "default" | "subtle";
}) => (
  <section
    className={
      variant === "subtle"
        ? "flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface-subtle p-4"
        : "flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface p-4"
    }
  >
    {children}
  </section>
);

export const Heading = ({ children }: { readonly children: ReactNode }) => (
  <h1 className="font-bold text-xl">{children}</h1>
);

export const Note = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-muted text-sm">{children}</p>
);

export const ErrorText = ({ message }: { readonly message: string | null }) =>
  message === null ? null : (
    <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger text-sm">
      {message}
    </p>
  );

export const SuccessText = ({ message }: { readonly message: string | null }) =>
  message === null ? null : (
    <p role="status" className="rounded-control bg-success-soft p-3 text-sm text-success">
      {message}
    </p>
  );

type ButtonVariant = "primary" | "secondary" | "danger";

type ButtonProps = {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly type?: "button" | "submit";
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
};

const buttonVariantClass = (variant: ButtonVariant): string => {
  switch (variant) {
    case "primary":
      return "bg-primary font-bold text-on-primary";
    case "secondary":
      return "border border-border-strong bg-surface font-medium text-text";
    case "danger":
      return "bg-danger font-bold text-on-primary";
  }
};

export const Button = ({
  children,
  onClick,
  type = "button",
  variant = "primary",
  disabled = false,
}: ButtonProps) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled}
    className={`min-h-11 flex-1 whitespace-nowrap rounded-control px-4 py-2 text-sm disabled:opacity-50 ${buttonVariantClass(variant)}`}
  >
    {children}
  </button>
);

type TextFieldProps = {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  /** numeric は数字のキーボードを出す（iPhone） */
  readonly inputMode?: "numeric" | "text";
  readonly suffix?: string;
  readonly maxLength?: number;
  readonly error?: string | null;
  readonly hint?: string;
  readonly disabled?: boolean;
};

export const TextField = ({
  label,
  value,
  onChange,
  placeholder,
  inputMode = "text",
  suffix,
  maxLength,
  error = null,
  hint,
  disabled = false,
}: TextFieldProps) => {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const describedBy = [hint !== undefined ? hintId : null, error !== null ? errorId : null]
    .filter((id) => id !== null)
    .join(" ");

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={inputId} className="font-medium text-sm text-text">
        {label}
      </label>
      <span className="flex min-w-0 items-center gap-2">
        <input
          id={inputId}
          className={`min-h-11 w-full min-w-0 rounded-control border bg-surface px-3 py-2 text-base text-text disabled:bg-surface-subtle disabled:opacity-50 ${
            inputMode === "numeric" ? "tabular-nums " : ""
          }${error !== null ? "border-danger" : "border-border-strong"}`}
          value={value}
          placeholder={placeholder}
          inputMode={inputMode}
          maxLength={maxLength}
          disabled={disabled}
          aria-invalid={error !== null}
          aria-describedby={describedBy === "" ? undefined : describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
        {suffix === undefined ? null : <span className="shrink-0 text-sm">{suffix}</span>}
      </span>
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

/** 2 つのうち 1 つを選ぶ切り替え（例：デビット／Suica） */
export const Toggle = <T extends string>({
  options,
  value,
  onChange,
}: {
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}) => (
  <span className="flex shrink-0 flex-wrap gap-2 rounded-control bg-primary-soft p-1">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
        className={
          option.value === value
            ? "min-h-11 flex-1 whitespace-nowrap rounded-control bg-primary px-3 py-2 text-on-primary text-sm"
            : "min-h-11 flex-1 whitespace-nowrap rounded-control px-3 py-2 text-sm text-text"
        }
      >
        {option.label}
      </button>
    ))}
  </span>
);
