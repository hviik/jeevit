import { defineConfig, type Connect } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

function serveEvaluation({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use((req, _res, next) => {
    if (req.url?.split("?")[0] === "/evals") req.url = "/evals.txt";
    next();
  });
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwind(),
    {
      name: "evaluation-report",
      configureServer: serveEvaluation,
      configurePreviewServer: serveEvaluation,
    },
  ],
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
