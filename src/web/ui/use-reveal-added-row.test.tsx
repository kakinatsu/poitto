import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRevealAddedRow } from "./use-reveal-added-row";

const revealed = vi.fn<(row: string | null) => void>();

beforeEach(() => {
  // jsdom には scrollIntoView がない
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    revealed(this.textContent);
  };
});

afterEach(() => {
  cleanup();
  revealed.mockClear();
});

const List = ({ rows, adding }: { readonly rows: readonly string[]; readonly adding: boolean }) => {
  const listRef = useRevealAddedRow(rows.length, adding);
  return rows.length === 0 ? null : (
    <ul ref={listRef}>
      {rows.map((row) => (
        <li key={row}>{row}</li>
      ))}
    </ul>
  );
};

describe("useRevealAddedRow（追加した行を画面内に出す）", () => {
  it("追加シートから行が増えたら、末尾の行を画面内に出す", () => {
    const { rerender } = render(<List rows={["家賃"]} adding={false} />);
    rerender(<List rows={["家賃"]} adding={true} />);
    expect(revealed).not.toHaveBeenCalled();

    rerender(<List rows={["家賃", "電気"]} adding={false} />);
    expect(revealed.mock.calls).toEqual([["電気"]]);
  });

  it("0 件からの 1 件目でも動く", () => {
    const { rerender } = render(<List rows={[]} adding={true} />);
    rerender(<List rows={["家賃"]} adding={false} />);
    expect(revealed.mock.calls).toEqual([["家賃"]]);
  });

  it("復元で行が増えたときと、追加をやめたときは動かさない", () => {
    const { rerender } = render(<List rows={["家賃"]} adding={false} />);
    rerender(<List rows={["家賃", "復元した行"]} adding={false} />);
    rerender(<List rows={["家賃", "復元した行"]} adding={true} />);
    rerender(<List rows={["家賃", "復元した行"]} adding={false} />);
    expect(revealed).not.toHaveBeenCalled();
  });
});
