import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 画面のビルド（coding-guide §3.1）。出力先 dist は wrangler.toml.example の [assets] と一致させる
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: "dist" },
  server: {
    // npm run dev:web で画面を開くとき、/api は wrangler dev（既定のポート 8787）へ送る
    proxy: { "/api": "http://localhost:8787" },
  },
});
