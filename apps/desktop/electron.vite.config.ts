import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";

// Workspace packages are bundled (not externalized) because they ship TypeScript source.
// supabase-js is bundled too so the installer does not depend on pnpm's node_modules layout.
const bundled = ["@sid/shared", "@sid/validation", "@sid/types", "@supabase/supabase-js"];

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin({ exclude: bundled })] },
  preload: { plugins: [externalizeDepsPlugin({ exclude: bundled })] },
  // Minified renderer: about a third of the size, so the window paints sooner (electron-vite leaves it off by default).
  renderer: { plugins: [react()], build: { minify: true } },
});
