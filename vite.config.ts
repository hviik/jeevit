import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwind()],
  define: {
    "import.meta.env.VITE_BROWSER_INBOX": JSON.stringify(mode === "hosted"),
  },
  build: {
    rollupOptions: {
      output: { manualChunks: { validation: ["zod"] } },
    },
  },
  server: {
    fs: {
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/*.sqlite*"],
    },
    proxy: { "/api": "http://127.0.0.1:8787" },
    watch: { ignored: ["**/*.sqlite*", "**/output/**"] },
  },
}));
