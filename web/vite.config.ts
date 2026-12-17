import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

function revision() {
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "未知";
  }
}

export default defineConfig({
  define: {
    __BUILD_INFO__: JSON.stringify({
      version: process.env.CLOUDSCOPE_VERSION || "开发版",
      builtAt: new Date().toISOString(),
      commit: revision(),
    }),
  },
  plugins: [react()],
  optimizeDeps: {
    include: ["monaco-editor", "@monaco-editor/react"],
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8080",
      "/healthz": "http://localhost:8080"
    }
  }
});

