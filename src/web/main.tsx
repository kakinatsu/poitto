// 入口。theme.css を読み込み、app を描画するだけ（coding-guide §2.5）
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import "./theme.css";

const root = document.getElementById("root");
if (root === null) {
  throw new Error("index.html に #root がありません");
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
