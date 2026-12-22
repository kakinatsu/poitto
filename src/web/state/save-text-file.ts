// 文字列をファイルとして利用者に渡す（ブラウザの共有・ダウンロード）

export type SaveTextFileResult = "shared" | "downloaded" | "cancelled";

/** ファイルの保存。テストで差し替える */
export type TextFileSaver = (fileName: string, text: string) => Promise<SaveTextFileResult>;

const MARKDOWN_TYPE = "text/markdown";
const REVOKE_DELAY_MS = 60_000;

/**
 * スマートフォンでは共有シートを開く。「ファイルに保存」も、AI のアプリへの受け渡しも選べるため。
 * パソコンと、ファイルの共有に対応していないブラウザでは、ダウンロードする
 */
export const browserTextFileSaver: TextFileSaver = async (fileName, text) => {
  const file = new File([text], fileName, { type: MARKDOWN_TYPE });
  const files = [file];
  const touchFirst = window.matchMedia("(pointer: coarse)").matches;
  if (touchFirst && "canShare" in navigator && navigator.canShare({ files })) {
    try {
      // 共有はタップの直後でないと拒まれるので、これより前に await を置かない
      await navigator.share({ files });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
      throw error;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = fileName;
  link.click();
  // すぐに破棄すると、ダウンロードが始まる前に中身を読めなくなるブラウザがある
  setTimeout(() => URL.revokeObjectURL(link.href), REVOKE_DELAY_MS);
  return "downloaded";
};
