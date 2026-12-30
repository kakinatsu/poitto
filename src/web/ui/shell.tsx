// 2 種の画面骨格（通常シェル・集中シェル）と固定クローム部品（ui-design §3.1・§3.2・§5.1）
import type { ReactNode } from "react";
import {
  CalculatorIcon,
  ChevronLeftIcon,
  HomeIcon,
  ListIcon,
  PlusIcon,
  SettingsIcon,
} from "./icons";
import { Button, Note } from "./parts";

export type NavTab = "home" | "records" | "settlements" | "settings";

/**
 * 広い画面（lg＝1024px 以上）では、バーの背景は画面の幅いっぱいに敷き、中身だけをこの幅の列にそろえる。
 * lg: の付いたクラスは 1024px 未満では効かないので、スマホの見た目は変わらない
 */
const wideColumnClass = "lg:mx-auto lg:w-full lg:max-w-2xl";

type StepInfo = {
  readonly current: number;
  readonly total: number;
  readonly onSelectStep?: ((step: number) => void) | undefined;
};

type TopBarProps = {
  readonly title: string;
  readonly leading?: { readonly label: string; readonly onClick: () => void } | undefined;
  readonly trailing?: ReactNode;
  readonly step?: StepInfo | undefined;
  readonly sticky?: boolean;
};

export const TopBar = ({ title, leading, trailing, step, sticky = true }: TopBarProps) => (
  <header className={`${sticky ? "sticky top-0 z-10 " : ""}border-b border-border bg-surface px-4`}>
    <div className={`flex min-h-12 items-center justify-between gap-2 ${wideColumnClass}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {leading === undefined ? null : (
          <button
            type="button"
            onClick={leading.onClick}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control px-2 font-medium text-primary text-sm"
          >
            <ChevronLeftIcon size="sm" />
            <span>{leading.label}</span>
          </button>
        )}
        <h1 className="min-w-0 truncate font-bold text-base text-text">{title}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {step === undefined ? null : (
          <span className="font-medium text-muted text-xs tabular-nums">
            Step {step.current} / {step.total}
          </span>
        )}
        {trailing}
      </div>
    </div>
    {step === undefined ? null : (
      <div className={`flex gap-1 pb-2 ${wideColumnClass}`}>
        {Array.from({ length: step.total }, (_, index) => {
          const stepNumber = index + 1;
          const active = stepNumber <= step.current;
          const barClass = active
            ? "h-1.5 w-full rounded-pill bg-primary"
            : "h-1.5 w-full rounded-pill bg-border";
          return step.onSelectStep !== undefined ? (
            <button
              key={stepNumber}
              type="button"
              aria-label={`Step ${stepNumber}`}
              aria-current={stepNumber === step.current ? "step" : undefined}
              onClick={() => step.onSelectStep?.(stepNumber)}
              className="flex min-h-11 flex-1 items-center"
            >
              <span className={barClass} />
            </button>
          ) : (
            <span key={stepNumber} className="flex flex-1 items-center py-1">
              <span className={barClass} />
            </span>
          );
        })}
      </div>
    )}
  </header>
);

type BottomNavProps = {
  readonly activeTab: NavTab;
  readonly onNavigate: (tab: NavTab) => void;
  readonly onQuickRecord: () => void;
  readonly settlementNotice?: boolean;
};

const navButtonClass = (active: boolean): string =>
  active
    ? "relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-control px-1 py-1 font-bold text-primary text-xs lg:flex-row lg:justify-start lg:gap-3 lg:bg-primary-soft lg:px-3 lg:text-sm"
    : "relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-control px-1 py-1 font-medium text-muted text-xs lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-sm";

/** スマホでは下端のバー、広い画面では左端に固定したサイドバーになる。サイドバーの幅の分は AppShell が空ける */
export const BottomNav = ({
  activeTab,
  onNavigate,
  onQuickRecord,
  settlementNotice = false,
}: BottomNavProps) => (
  <nav
    aria-label="メインナビゲーション"
    className="sticky bottom-0 z-10 border-t border-border bg-surface px-2 pt-2.5 pb-safe-2.5 lg:fixed lg:inset-y-0 lg:left-0 lg:w-56 lg:border-t-0 lg:border-r lg:px-3 lg:pt-4"
  >
    <div className="mx-auto grid max-w-md grid-cols-5 items-center gap-2 lg:grid-cols-1">
      <button
        type="button"
        aria-current={activeTab === "home" ? "page" : undefined}
        onClick={() => onNavigate("home")}
        className={navButtonClass(activeTab === "home")}
      >
        <HomeIcon size="sm" />
        <span>ホーム</span>
      </button>
      <button
        type="button"
        aria-current={activeTab === "records" ? "page" : undefined}
        onClick={() => onNavigate("records")}
        className={navButtonClass(activeTab === "records")}
      >
        <ListIcon size="sm" />
        <span>明細</span>
      </button>
      <button
        type="button"
        onClick={onQuickRecord}
        className="flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-pill bg-primary px-1 py-1 font-bold text-on-primary text-xs whitespace-nowrap lg:order-first lg:mb-2 lg:flex-row lg:gap-2 lg:text-sm"
      >
        <PlusIcon size="sm" />
        <span>記録</span>
      </button>
      <button
        type="button"
        aria-current={activeTab === "settlements" ? "page" : undefined}
        onClick={() => onNavigate("settlements")}
        className={navButtonClass(activeTab === "settlements")}
      >
        <span className="relative inline-flex">
          <CalculatorIcon size="sm" />
          {settlementNotice ? (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-1.5 size-2 rounded-pill bg-danger"
            />
          ) : null}
        </span>
        <span>精算</span>
        {settlementNotice ? <span className="sr-only">（確認が必要）</span> : null}
      </button>
      <button
        type="button"
        aria-current={activeTab === "settings" ? "page" : undefined}
        onClick={() => onNavigate("settings")}
        className={navButtonClass(activeTab === "settings")}
      >
        <SettingsIcon size="sm" />
        <span>設定</span>
      </button>
    </div>
  </nav>
);

type AddAction = {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled: boolean;
  /** 追加できない理由。押せないボタンのすぐ上に出す */
  readonly note?: string | undefined;
};

type StickyActionBarProps = {
  /** 一覧に行を足すボタン。副ボタンがなければ主ボタンの左に、あれば上の段に置く */
  readonly addAction?: AddAction;
  readonly primaryLabel: string;
  readonly onPrimary: () => void;
  readonly primaryDisabled?: boolean;
  readonly primaryVariant?: "primary" | "danger";
  readonly primaryType?: "button" | "submit";
  readonly secondaryLabel?: string;
  readonly onSecondary?: () => void;
  readonly secondaryDisabled?: boolean;
};

const AddButton = ({ label, onClick, disabled }: AddAction) => (
  <Button variant="secondary" onClick={onClick} disabled={disabled}>
    <span className="inline-flex items-center justify-center gap-1.5">
      <PlusIcon size="sm" />
      <span>{label}</span>
    </span>
  </Button>
);

export const StickyActionBar = ({
  addAction,
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  primaryVariant = "primary",
  primaryType = "button",
  secondaryLabel,
  onSecondary,
  secondaryDisabled = false,
}: StickyActionBarProps) => {
  const hasSecondary = secondaryLabel !== undefined && onSecondary !== undefined;

  return (
    <div className="sticky bottom-0 z-10 border-t border-border bg-surface px-4 pt-3 pb-safe-3">
      <div className="mx-auto flex max-w-md flex-col gap-2 lg:max-w-2xl">
        {addAction?.note === undefined ? null : <Note>{addAction.note}</Note>}
        {addAction !== undefined && hasSecondary ? (
          <div className="flex">
            <AddButton {...addAction} />
          </div>
        ) : null}
        <div className="flex gap-2">
          {addAction !== undefined && !hasSecondary ? <AddButton {...addAction} /> : null}
          {hasSecondary ? (
            <Button variant="secondary" onClick={onSecondary} disabled={secondaryDisabled}>
              {secondaryLabel}
            </Button>
          ) : null}
          <Button
            type={primaryType}
            variant={primaryVariant}
            onClick={onPrimary}
            disabled={primaryDisabled}
          >
            {primaryLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};

type AppShellProps = {
  readonly title: string;
  readonly topTrailing?: ReactNode;
  readonly activeTab: NavTab;
  readonly onNavigate: (tab: NavTab) => void;
  readonly onQuickRecord: () => void;
  readonly settlementNotice?: boolean;
  readonly children: ReactNode;
};

export const AppShell = ({
  title,
  topTrailing,
  activeTab,
  onNavigate,
  onQuickRecord,
  settlementNotice = false,
  children,
}: AppShellProps) => (
  <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-background lg:max-w-none lg:pl-56">
    <TopBar title={title} trailing={topTrailing} />
    <main
      className={`flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 lg:px-0 ${wideColumnClass}`}
    >
      {children}
    </main>
    <BottomNav
      activeTab={activeTab}
      onNavigate={onNavigate}
      onQuickRecord={onQuickRecord}
      settlementNotice={settlementNotice}
    />
  </div>
);

type FocusShellProps = {
  readonly title: string;
  readonly onBack?: () => void;
  readonly backLabel?: string;
  readonly topTrailing?: ReactNode;
  readonly step?: StepInfo;
  /** TopBar の直下に一体で上端固定する帯（main の外に置くことで overflow-y-auto の影響を避ける） */
  readonly pinnedHeader?: ReactNode;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
};

export const FocusShell = ({
  title,
  onBack,
  backLabel = "戻る",
  topTrailing,
  step,
  pinnedHeader,
  footer,
  children,
}: FocusShellProps) => (
  <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-background lg:max-w-none">
    {pinnedHeader === undefined ? (
      <TopBar
        title={title}
        leading={onBack === undefined ? undefined : { label: backLabel, onClick: onBack }}
        trailing={topTrailing}
        step={step}
      />
    ) : (
      <div className="sticky top-0 z-10">
        <TopBar
          title={title}
          leading={onBack === undefined ? undefined : { label: backLabel, onClick: onBack }}
          trailing={topTrailing}
          step={step}
          sticky={false}
        />
        {pinnedHeader}
      </div>
    )}
    <main
      className={`flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 lg:px-0 ${wideColumnClass}`}
    >
      {children}
    </main>
    {footer}
  </div>
);
