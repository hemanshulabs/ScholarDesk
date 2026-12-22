import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const authHeaders = {
  "Content-Security-Policy": "frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
};

export default defineConfig(({ mode }) => {
  const { SCHOLARDESK_API_ORIGIN } = loadEnv(mode, process.cwd(), "SCHOLARDESK_");
  const target = SCHOLARDESK_API_ORIGIN || "http://127.0.0.1:8787";
  return {
    plugins: [react()],
    server: {
      headers: authHeaders,
      proxy: {
        "/api": { target, changeOrigin: true },
      },
    },
    preview: { headers: authHeaders },
  };
});
