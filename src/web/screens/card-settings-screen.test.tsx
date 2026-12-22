import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardSettingsScreen } from "./card-settings-screen";

const scrollIntoView = vi.fn();

beforeEach(() => {
  // jsdom には scrollIntoView がない
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  scrollIntoView.mockClear();
  cleanup();
  vi.unstubAllGlobals();
});

describe("CardSettingsScreen（カード管理画面の結合確認）", () => {
  it("CardNameDuplicated・CardsChanged のバナー表示から回復し、追加・保存できる", async () => {
    let putCount = 0;
    let currentCards = [{ id: 1, name: "楽天カード", archived: false }];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          putCount += 1;
          if (putCount === 1) {
            return Promise.resolve(
              Response.json(
                { error: { type: "CardNameDuplicated", name: "三井住友" } },
                { status: 422 },
              ),
            );
          }
          if (putCount === 2) {
            return Promise.resolve(
              Response.json({ error: { type: "CardsChanged" } }, { status: 409 }),
            );
          }
          currentCards = [
            { id: 1, name: "楽天カード", archived: false },
            { id: 2, name: "JCB", archived: false },
          ];
          return Promise.resolve(Response.json({ cards: currentCards }));
        }
        return Promise.resolve(Response.json({ cards: currentCards }));
      }),
    );

    render(<CardSettingsScreen onNavigate={vi.fn()} onNotSetUp={() => Promise.resolve()} />);

    expect(await screen.findByText("楽天カード")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "カードを追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "カード名" }), {
      target: { value: "三井住友" },
    });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(scrollIntoView).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    expect(await screen.findByText(/「三井住友」は同じ名前のカードがあります/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByText(/カードの一覧が古くなっています/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    await waitFor(() => expect(screen.queryByText(/カードの一覧が古くなっています/)).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "カードを追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "カード名" }), {
      target: { value: "JCB" },
    });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    expect(await screen.findByRole("status")).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("カードを保存しました");
    expect(screen.getByText("JCB")).toBeDefined();
  });

  it("10 枚読み込み時は追加ボタンが無効になる", async () => {
    const tenCards = Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      name: `カード${index + 1}`,
      archived: false,
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ cards: tenCards }))),
    );

    render(<CardSettingsScreen onNavigate={vi.fn()} onNotSetUp={() => Promise.resolve()} />);

    expect(await screen.findByText("カード10")).toBeDefined();
    expect(screen.getByRole("button", { name: "カードを追加" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByText(/上限（10 枚）に達しているため追加できません/)).toBeDefined();
  });
});
