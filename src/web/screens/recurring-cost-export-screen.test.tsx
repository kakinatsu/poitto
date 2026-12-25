import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TextFileSaver } from "../state/save-text-file";
import { RecurringCostExportScreen } from "./recurring-cost-export-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const markdown = "# 定期支出マスタ\n- 家賃 | 毎月 80,000円";

const renderScreen = (respond: () => Promise<Response>) => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(respond));
  const props = {
    onNavigate: vi.fn(),
    onNotSetUp: vi.fn(() => Promise.resolve()),
    writeClipboard: vi.fn((_text: string) => Promise.resolve()),
    saveFile: vi.fn<TextFileSaver>(() => Promise.resolve("downloaded")),
  };
  render(<RecurringCostExportScreen {...props} />);
  return props;
};

const failure = (type: string, status: number) => () =>
  Promise.resolve(Response.json({ error: { type } }, { status }));

describe("RecurringCostExportScreen（定期支出マスタの出力の結合確認）", () => {
  it("内容を見せ、コピーとファイルの保存ができ、戻るで定期支出マスタへ移る", async () => {
    const props = renderScreen(() => Promise.resolve(Response.json({ markdown })));
    expect((await screen.findByText(/家賃 \| 毎月 80,000円/)).tagName).toBe("PRE");

    fireEvent.click(screen.getByRole("button", { name: "テキストをコピー" }));
    expect(await screen.findByText("定期支出マスタをコピーしました。")).toBeDefined();
    expect(props.writeClipboard).toHaveBeenCalledWith(markdown);

    fireEvent.click(screen.getByRole("button", { name: "ファイルに保存" }));
    expect(await screen.findByText("「定期支出マスタ.md」をダウンロードしました。")).toBeDefined();
    expect(props.saveFile).toHaveBeenCalledWith("定期支出マスタ.md", markdown);

    fireEvent.click(screen.getByRole("button", { name: "定期支出" }));
    expect(props.onNavigate).toHaveBeenCalledWith("/settings/recurring-costs");
  });

  it("コピーや保存に失敗したら別の取り出し方を案内し、共有シートを閉じただけなら何も出さない", async () => {
    const props = renderScreen(() => Promise.resolve(Response.json({ markdown })));
    props.writeClipboard.mockRejectedValueOnce(new Error("NotAllowedError"));
    fireEvent.click(await screen.findByRole("button", { name: "テキストをコピー" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/コピーできませんでした/);

    props.saveFile.mockResolvedValueOnce("cancelled");
    fireEvent.click(screen.getByRole("button", { name: "ファイルに保存" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.queryByText(/ダウンロードしました/)).toBeNull();

    props.saveFile.mockRejectedValueOnce(new Error("NotAllowedError"));
    fireEvent.click(screen.getByRole("button", { name: "ファイルに保存" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/保存できませんでした/);
  });

  it("読み込みに失敗したら読み込み直せ、セットアップ前ならセットアップへ移る", async () => {
    const respond = vi
      .fn(() => Promise.resolve(Response.json({ markdown })))
      .mockImplementationOnce(failure("InternalError", 500));
    renderScreen(respond);
    fireEvent.click(await screen.findByRole("button", { name: "もう一度読み込む" }));
    expect(await screen.findByText(/家賃/)).toBeDefined();

    cleanup();
    const props = renderScreen(failure("NotSetUp", 409));
    await waitFor(() => expect(props.onNotSetUp).toHaveBeenCalledTimes(1));
  });
});
