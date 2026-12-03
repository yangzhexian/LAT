import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  build: {
    license: { fileName: "third-party-licenses.md" },
    // The desktop CSP loads fonts from the app itself, including the smallest KaTeX sizes.
    assetsInlineLimit: (path) => /KaTeX_[^/\\]+\.(?:woff2?|ttf)$/i.test(path) ? false : undefined,
  },
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
});
