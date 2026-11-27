import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves the site under /golf-range-league/
export default defineConfig({
  base: "/golf-range-league/",
  plugins: [react()],
  test: { include: ["tests/**/*.test.ts"] },
} as any);
