import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    license: { fileName: "licenses.md" }, // 함께 배포되는 라이브러리의 라이선스 고지
    rollupOptions: {
      input: "index.html",
    },
  },
});
