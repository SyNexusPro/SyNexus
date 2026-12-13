/**
 * Standalone Hera companion build for the Android APK assets.
 * Does not replace the main SyNexus production build.
 */
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { resolve } from "node:path";

function resolveSupabaseForClientBuild(mode: string) {
  const viteEnv = loadEnv(mode, process.cwd(), "VITE");
  const merged = { ...process.env, ...viteEnv } as Record<string, string | undefined>;
  const rawUrl = merged.VITE_SUPABASE_URL || merged.SUPABASE_URL || "";
  const candidates = [
    merged.VITE_SUPABASE_ANON_KEY,
    merged.VITE_SUPABASE_PUBLISHABLE_KEY,
    merged.SUPABASE_PUBLISHABLE_KEY,
    merged.SUPABASE_ANON_KEY,
  ];
  const rawAnon =
    candidates.find((value) => {
      const key = typeof value === "string" ? value.trim() : "";
      return key.startsWith("sb_publishable_") || key.startsWith("eyJ");
    }) || "";
  return {
    url: typeof rawUrl === "string" ? rawUrl.trim() : "",
    anon: typeof rawAnon === "string" ? rawAnon.trim() : "",
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(env)) {
    if (value != null && process.env[key] == null) process.env[key] = value;
  }
  const { url: supabaseUrl, anon: supabaseAnon } = resolveSupabaseForClientBuild(mode);

  return {
    base: "./",
    logLevel: "warn",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(supabaseUrl),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(supabaseAnon),
      global: "globalThis",
      "process.env": JSON.stringify({
        NODE_ENV: mode === "production" ? "production" : "development",
      }),
      "process.browser": "true",
      "process.version": JSON.stringify("v18.20.0"),
    },
    build: {
      outDir: "hera-android/app/src/main/assets/www",
      emptyOutDir: true,
      assetsDir: "assets",
      rollupOptions: {
        input: {
          hera: resolve(__dirname, "hera.html"),
        },
      },
    },
    plugins: [react()],
  };
});
