import type { CapacitorConfig } from "@capacitor/cli";

/** Production WebView origin — APIs (/api/*) live on Vercel, not in the bundled dist. */
const REMOTE_SERVER_URL =
  process.env.CAPACITOR_SERVER_URL?.trim() || "https://www.synexus.pro";

/** Set CAPACITOR_USE_LOCAL=1 to load bundled `dist/` instead (local UI testing only). */
const useRemoteServer = process.env.CAPACITOR_USE_LOCAL !== "1";

const config: CapacitorConfig = {
  appId: "com.synexus.app",
  appName: "SyNexus",
  webDir: "dist",
  android: {
    backgroundColor: "#000000",
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: "#000000",
    allowsLinkPreview: false,
  },
  // FCM is not wired (no google-services.json). Including the Capacitor
  // push plugin makes PushNotifications.register() crash the process.
  includePlugins: [
    "@aparajita/capacitor-biometric-auth",
    "@capacitor/app",
    "@capacitor/browser",
    "@capacitor/preferences",
    "capacitor-secure-storage-plugin",
  ],
  server: {
    androidScheme: "https",
    ...(useRemoteServer
      ? {
          url: REMOTE_SERVER_URL,
          cleartext: false,
        }
      : {}),
  },
  plugins: {
    // Bundled native origins call production /api/* across origins.
    // Native HTTP bypasses missing Access-Control-Allow-Origin on those routes.
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
