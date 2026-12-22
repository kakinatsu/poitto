import { afterEach, describe, expect, it, vi } from "vitest";
import { browserTextFileSaver } from "./save-text-file";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const stubBrowser = ({
  coarse,
  canShare = true,
  share = () => Promise.resolve(),
}: {
  readonly coarse: boolean;
  readonly canShare?: boolean;
  readonly share?: (data: ShareData) => Promise<void>;
}) => {
  const shareMock = vi.fn(share);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: coarse })),
  );
  vi.stubGlobal("navigator", { canShare: () => canShare, share: shareMock });
  const clicked = vi.fn<(link: HTMLAnchorElement) => void>();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked(this);
  });
  return { shareMock, clicked };
};

describe("browserTextFileSaver（ファイルの保存）", () => {
  it("スマートフォンでは、ファイルを共有シートに渡す", async () => {
    const { shareMock, clicked } = stubBrowser({ coarse: true });
    expect(await browserTextFileSaver("a.md", "# 家賃")).toBe("shared");
    const file = shareMock.mock.calls[0]?.[0].files?.[0];
    expect(file?.name).toBe("a.md");
    expect(file?.type).toBe("text/markdown");
    expect(clicked).not.toHaveBeenCalled();
  });

  it("共有シートを閉じただけなら取り消しとし、それ以外の失敗は呼び出し元へ伝える", async () => {
    stubBrowser({
      coarse: true,
      share: () => Promise.reject(new DOMException("closed", "AbortError")),
    });
    expect(await browserTextFileSaver("a.md", "x")).toBe("cancelled");

    stubBrowser({
      coarse: true,
      share: () => Promise.reject(new DOMException("denied", "NotAllowedError")),
    });
    await expect(browserTextFileSaver("a.md", "x")).rejects.toThrow("denied");
  });

  it("パソコンと、ファイルを共有できないブラウザでは、ダウンロードして、後で URL を破棄する", async () => {
    vi.useFakeTimers();
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
    for (const env of [{ coarse: false }, { coarse: true, canShare: false }]) {
      const { shareMock, clicked } = stubBrowser(env);
      expect(await browserTextFileSaver("定期支出.md", "# 家賃")).toBe("downloaded");
      expect(shareMock).not.toHaveBeenCalled();
      const link = clicked.mock.calls[0]?.[0];
      expect(link?.download).toBe("定期支出.md");
      expect(link?.href).toBe("blob:test");
      expect(createObjectURL.mock.lastCall?.[0]).toBeInstanceOf(File);

      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
      revokeObjectURL.mockClear();
    }
  });
});
