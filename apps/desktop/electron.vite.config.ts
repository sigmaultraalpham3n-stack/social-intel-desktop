import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";

// Workspace packages are bundled (not externalized) because they ship TypeScript source.
const bundled = ["@sid/shared", "@sid/validation", "@sid/types"];

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin({ exclude: bundled })] },
  preload: { plugins: [externalizeDepsPlugin({ exclude: bundled })] },
  renderer: { plugins: [react()] },
});
