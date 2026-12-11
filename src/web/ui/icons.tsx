// 共通インライン SVG アイコン（ui-design §4.3：24x24 viewBox、装飾用途のため aria-hidden="true"）
import type { ReactNode } from "react";

type IconSize = "sm" | "md";

type IconProps = {
  readonly size?: IconSize;
};

const sizeClass = (size: IconSize) => (size === "sm" ? "size-4 shrink-0" : "size-5 shrink-0");

const IconSvg = ({ size, children }: { readonly size: IconSize; readonly children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={sizeClass(size)}
  >
    {children}
  </svg>
);

export const HomeIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V20h14V9.5" />
    <path d="M9.5 20v-6h5v6" />
  </IconSvg>
);

export const ListIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M8 6h13" />
    <path d="M8 12h13" />
    <path d="M8 18h13" />
    <path d="M3 6h.01" />
    <path d="M3 12h.01" />
    <path d="M3 18h.01" />
  </IconSvg>
);

export const PlusIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </IconSvg>
);

export const CalculatorIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <rect x="4" y="2" width="16" height="20" rx="2" />
    <path d="M8 6h8" />
    <path d="M8 10h2" />
    <path d="M14 10h2" />
    <path d="M8 14h2" />
    <path d="M14 14h2" />
    <path d="M8 18h2" />
    <path d="M14 18h2" />
  </IconSvg>
);

export const SettingsIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </IconSvg>
);

export const ChevronLeftIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="m15 18-6-6 6-6" />
  </IconSvg>
);

export const ChevronRightIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="m9 18 6-6-6-6" />
  </IconSvg>
);

export const ChevronDownIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="m6 9 6 6 6-6" />
  </IconSvg>
);

export const ArrowUpIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M12 19V5" />
    <path d="m5 12 7-7 7 7" />
  </IconSvg>
);

export const ArrowDownIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M12 5v14" />
    <path d="m19 12-7 7-7-7" />
  </IconSvg>
);

export const CloseIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </IconSvg>
);

export const CheckIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M20 6 9 17l-5-5" />
  </IconSvg>
);

export const AlertIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="m10.29 3.86-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.71-3.14l-8-14a2 2 0 0 0-3.42 0Z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </IconSvg>
);

export const TrashIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </IconSvg>
);

export const CopyIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </IconSvg>
);

export const InfoIcon = ({ size = "md" }: IconProps) => (
  <IconSvg size={size}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4" />
    <path d="M12 8h.01" />
  </IconSvg>
);
