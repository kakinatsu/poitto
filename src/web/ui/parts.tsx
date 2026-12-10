// 画面で共通に使う小さな部品。props を受け取って描くだけ（coding-guide §2.5 ui）
import type { ReactNode } from "react";

export const Page = ({ children }: { readonly children: ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 py-6">{children}</main>
);

export const Card = ({ children }: { readonly children: ReactNode }) => (
  <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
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

type ButtonProps = {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly type?: "button" | "submit";
  readonly variant?: "primary" | "secondary";
  readonly disabled?: boolean;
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
    className={
      variant === "primary"
        ? "flex-1 whitespace-nowrap rounded-control bg-primary px-4 py-3 font-bold text-on-primary disabled:opacity-50"
        : "flex-1 whitespace-nowrap rounded-control border border-border-strong bg-surface px-4 py-3 disabled:opacity-50"
    }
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
};

export const TextField = ({
  label,
  value,
  onChange,
  placeholder,
  inputMode = "text",
  suffix,
  maxLength,
}: TextFieldProps) => (
  <label className="flex flex-col gap-1">
    <span className="text-sm">{label}</span>
    <span className="flex items-center gap-2">
      <input
        className="w-full rounded-control border border-border-strong bg-surface px-3 py-3 text-lg"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
      />
      {suffix === undefined ? null : <span>{suffix}</span>}
    </span>
  </label>
);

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
  <span className="flex flex-wrap gap-2 rounded-control bg-primary-soft p-1">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
        className={
          option.value === value
            ? "min-h-11 flex-1 rounded-control bg-primary px-3 py-1 text-on-primary text-sm"
            : "min-h-11 flex-1 rounded-control px-3 py-1 text-sm"
        }
      >
        {option.label}
      </button>
    ))}
  </span>
);
