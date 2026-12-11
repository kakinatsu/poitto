import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CalculatorIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  HomeIcon,
  InfoIcon,
  ListIcon,
  PlusIcon,
  SettingsIcon,
  TrashIcon,
} from "./icons";

afterEach(cleanup);

const ICONS = [
  ["HomeIcon", HomeIcon],
  ["ListIcon", ListIcon],
  ["PlusIcon", PlusIcon],
  ["CalculatorIcon", CalculatorIcon],
  ["SettingsIcon", SettingsIcon],
  ["ChevronLeftIcon", ChevronLeftIcon],
  ["ChevronRightIcon", ChevronRightIcon],
  ["ChevronDownIcon", ChevronDownIcon],
  ["ArrowUpIcon", ArrowUpIcon],
  ["ArrowDownIcon", ArrowDownIcon],
  ["CloseIcon", CloseIcon],
  ["CheckIcon", CheckIcon],
  ["AlertIcon", AlertIcon],
  ["TrashIcon", TrashIcon],
  ["CopyIcon", CopyIcon],
  ["InfoIcon", InfoIcon],
] as const;

describe("icons（ui-design §4.3）", () => {
  it.each(ICONS)('%s は 24x24 viewBox と aria-hidden="true" を持つ', (_name, Icon) => {
    const { container } = render(<Icon size="sm" />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });
});
