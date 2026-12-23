import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { configureOwnerUnlockApi } from "./api/_routes/ownerUnlock";
import { configureAuthTurnstileApi } from "./api/_routes/auth/turnstile";
import { configureOwnerBriefApi } from "./api/_routes/owner/brief";
import { configureOwnerHeliusApi } from "./api/_routes/owner/helius";
import { configureOwnerAlchemyApi } from "./api/_routes/owner/alchemy";
import { configureAlchemyWebhookApi } from "./api/_routes/alchemy/webhook";
import { configureAlchemyWatchlistApi } from "./api/_routes/alchemy/watchlist";
import { configureAlchemyWalletApi } from "./api/_routes/alchemy/wallet";
import { configureAlchemyMemberMonitorApi } from "./api/_routes/alchemy/member-monitor";
import { configureOwnerIntegrationsApi } from "./api/_routes/owner/integrations";
import { configureOwnerIntelligenceApi } from "./api/_routes/owner/intelligence";
import { configureOwnerHeraApi } from "./api/_routes/owner/hera";
import { configureOwnerOlympusApi } from "./api/_routes/owner/olympus";
import { configureOwnerDeveloperApi } from "./api/_routes/owner/developer";
import { configureOwnerHeraJobsApi } from "./api/_routes/owner/heraJobs";
import { configureHeraDeveloperCron } from "./api/_routes/cron/hera-developer";
import { configureHeraAccuracyCron } from "./api/_routes/cron/hera-accuracy";
import { configureAnalyticsApi } from "./api/_routes/analytics";
import { configureTitanChatApi } from "./api/_routes/titan/chat";
import { configureWhaleWebhookApi } from "./api/_routes/whale/webhook";
import { configureWhalePollApi } from "./api/_routes/whale/poll";
import { configureWhaleEventsApi } from "./api/_routes/whale/events";
import { configurePushSubscribeApi } from "./api/_routes/push/subscribe";
import { configureTitanEventApi } from "./api/_routes/titan/event";
import { configureTitanDailyApi } from "./api/_routes/cron/titan-daily";
import { configureTitanDiscoveryApi } from "./api/_routes/cron/titan-discovery";
import { configureTitanLaunchWatchApi } from "./api/_routes/cron/titan-launch-watch";
import { configureWireDeskCron } from "./api/_routes/cron/wire-desk";
import { configureWireNewsApi } from "./api/_routes/wire/news";
import { configureInviteApi } from "./api/_routes/invite";
import { configureHeraSttApi } from "./api/_routes/hera/stt";
import { configureHeraTtsApi } from "./api/_routes/hera/tts";
import { configureHeraVoiceStreamApi } from "./api/_routes/hera/voice-stream";
import { configureHeraRealtimeSessionApi } from "./api/_routes/hera/realtime-session";
import { configureHeraIngestApi } from "./api/_routes/hera/ingest";
import { configureHeraIntelApi } from "./api/_routes/hera/intel";
import { configureHeraMcpApi } from "./api/_routes/hera/mcp";
import { configureHeraLiveTokenApi } from "./api/_routes/hera/live-token";
import { configureHeraLaunchWatchApi } from "./api/_routes/hera/launch-watch";
import { configureHeraMindApi } from "./api/_routes/hera/mind";
import { configureHeraAssistApi } from "./api/_routes/hera/assist";
import { configureDashboardApi } from "./api/_routes/dashboard";
import { configureMarketsPulseApi } from "./api/_routes/markets/pulse";
import { configureMarketsCoinApi } from "./api/_routes/markets/coin";
import { configureRealtimeBridge } from "./api/_routes/realtime/bridge";
import { configureCursorApi } from "./api/_routes/cursor/index";
import { configureCommunityAccessApi } from "./api/_routes/community/access";
import { configureCommunityShieldApi } from "./api/_routes/community/shield";
import { configureAlexisApi } from "./api/_routes/alexis/index";
import { configureTradingGatewayApi } from "./api/_routes/trading-gateway/index";
import { configureMembershipApi } from "./api/_routes/membership/index";
import { configureAppleMembershipWebhook } from "./api/_routes/membership/apple-webhook";
import { configureStripeMembershipApi } from "./api/_routes/membership/stripe";
import { configureAccountDeleteApi } from "./api/_routes/account/delete";
import { configureHeraSentinelsApi } from "./api/_routes/hera/sentinels";
import { configureTradeApi } from "./api/_routes/trade/quote";

/** Client bundle reads only VITE_* from import.meta.env; Vercel often sets SUPABASE_* without the prefix. */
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
  const url = typeof rawUrl === "string" ? rawUrl.trim() : "";
  const anon = typeof rawAnon === "string" ? rawAnon.trim() : "";
  return { url, anon };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(env)) {
    if (value != null && process.env[key] == null) process.env[key] = value;
  }
  const { url: supabaseUrl, anon: supabaseAnon } = resolveSupabaseForClientBuild(mode);

  return {
    logLevel: "warn",
    server: {
      watch: {
        // Dev server only. Production builds do not use this watcher.
        ignored: [
          "**/node_modules/**",
          "**/dist/**",
          "**/.git/**",
          "**/android/**/build/**",
          "**/ios/**/build/**",
          "**/*.mp4",
          "**/*.apk",
        ],
      },
    },
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(supabaseUrl),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(supabaseAnon),
      global: "globalThis",
      /** WalletConnect / Solana deps still touch Node globals in the browser. */
      "process.env": JSON.stringify({
        NODE_ENV: mode === "production" ? "production" : "development",
      }),
      "process.browser": "true",
      "process.version": JSON.stringify("v18.20.0"),
    },
    optimizeDeps: {
      include: ["buffer", "bs58", "@solana/web3.js", "@scure/bip39", "ed25519-hd-key"],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) {
              return;
            }
            // Do not use a bare "/react/" match — it swallowed @reown/.../react into the react chunk (~1.6MB).
            if (id.includes("@reown") || id.includes("@walletconnect") || id.includes("walletconnect")) {
              return "reown";
            }
            if (id.includes("@solana") || id.includes("@scure") || id.includes("ed25519-hd-key") || id.includes("bs58")) {
              return "solana";
            }
            if (id.includes("@supabase")) {
              return "supabase";
            }
            if (id.includes("react-dom")) {
              return "react-dom";
            }
            if (id.includes("react-router")) {
              return "react-router";
            }
            if (
              /node_modules[/\\]react[/\\]/.test(id) ||
              /node_modules[/\\]scheduler[/\\]/.test(id)
            ) {
              return "react";
            }
          },
        },
      },
    },
    plugins: [
      react(),
      {
        name: "synexus-api",
        configureServer(server) {
          configureCommunityAccessApi(server, env);
          configureCommunityShieldApi(server, env);
          configureMembershipApi(server, env);
          configureAppleMembershipWebhook(server, env);
          configureStripeMembershipApi(server, env);
          configureAccountDeleteApi(server, env);
          configureHeraSentinelsApi(server, env);
          configureAlexisApi(server, env);
          configureTradingGatewayApi(server, env);
          configureTradeApi(server, env);
          configureOwnerUnlockApi(server, env);
          configureAuthTurnstileApi(server, env);
          configureOwnerBriefApi(server, env);
          configureOwnerHeliusApi(server, env);
          configureOwnerAlchemyApi(server, env);
          configureAlchemyWebhookApi(server, env);
          configureAlchemyWatchlistApi(server, env);
          configureAlchemyWalletApi(server, env);
          configureAlchemyMemberMonitorApi(server, env);
          configureOwnerIntegrationsApi(server, env);
          configureOwnerIntelligenceApi(server, env);
          configureOwnerHeraApi(server, env);
          configureOwnerOlympusApi(server, env);
          configureOwnerDeveloperApi(server, env);
          configureOwnerHeraJobsApi(server, env);
          configureHeraDeveloperCron(server, env);
          configureHeraAccuracyCron(server, env);
          configureAnalyticsApi(server);
          configureTitanChatApi(server, env);
          configureWhaleWebhookApi(server, env);
          configureWhalePollApi(server, env);
          configureWhaleEventsApi(server, env);
          configurePushSubscribeApi(server, env);
          configureTitanEventApi(server, env);
          configureTitanDailyApi(server, env);
          configureTitanDiscoveryApi(server, env);
          configureTitanLaunchWatchApi(server, env);
          configureWireDeskCron(server, env);
          configureWireNewsApi(server, env);
          configureInviteApi(server, env);
          configureHeraSttApi(server, env);
          configureHeraTtsApi(server, env);
          configureHeraVoiceStreamApi(server, env);
          configureHeraRealtimeSessionApi(server, env);
          configureHeraIntelApi(server, env);
          configureHeraIngestApi(server, env);
          configureHeraMcpApi(server, env);
          configureHeraLiveTokenApi(server);
          configureHeraLaunchWatchApi(server);
          configureHeraMindApi(server, env);
          configureHeraAssistApi(server, env);
          configureCursorApi(server, env);
          configureDashboardApi(server);
          configureMarketsPulseApi(server);
          configureMarketsCoinApi(server);
          configureRealtimeBridge(server, env);
        },
      },
    ],
  };
});
