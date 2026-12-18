/**
 * Which server secrets are present. Values are never returned.
 */
export type IntegrationRow = {
  service: string;
  variable: string;
  configured: boolean;
  required: boolean;
};

type Env = Record<string, string | undefined>;

function present(env: Env, ...names: string[]): boolean {
  return names.some((name) => Boolean(env[name]?.trim()));
}

export function integrationPresence(env: Env): IntegrationRow[] {
  return [
    { service: "OpenAI", variable: "OPENAI_API_KEY", configured: present(env, "OPENAI_API_KEY"), required: true },
    { service: "Supabase", variable: "SUPABASE_URL", configured: present(env, "SUPABASE_URL", "VITE_SUPABASE_URL"), required: true },
    { service: "Supabase service role", variable: "SUPABASE_SERVICE_ROLE_KEY", configured: present(env, "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"), required: true },
    // Helius is disabled for now (lib/server/helius/client.ts HELIUS_DISABLED). Not required while off.
    { service: "Helius (disabled for now)", variable: "HELIUS_API_KEY", configured: false, required: false },
    { service: "Shyft Solana RPC (fallback)", variable: "SHYFT_API_KEY", configured: present(env, "SHYFT_API_KEY", "SHYFT_RPC_URL"), required: false },
    {
      service: "Alchemy",
      variable: "ALCHEMY_API_KEY",
      configured: present(env, "ALCHEMY_API_KEY", "ALCHEMY_ETH_RPC_URL"),
      required: false,
    },
    { service: "Alchemy ETH", variable: "ALCHEMY_ETH_RPC_URL", configured: present(env, "ALCHEMY_ETH_RPC_URL"), required: false },
    { service: "Alchemy Base", variable: "ALCHEMY_BASE_RPC_URL", configured: present(env, "ALCHEMY_BASE_RPC_URL"), required: false },
    {
      service: "Alchemy Solana (fallback; Helius disabled)",
      variable: "ALCHEMY_SOLANA_RPC_URL",
      configured: present(env, "ALCHEMY_SOLANA_RPC_URL"),
      required: false,
    },
    { service: "Alchemy Polygon", variable: "ALCHEMY_POLYGON_RPC_URL", configured: present(env, "ALCHEMY_POLYGON_RPC_URL"), required: false },
    { service: "Alchemy BNB", variable: "ALCHEMY_BNB_RPC_URL", configured: present(env, "ALCHEMY_BNB_RPC_URL"), required: false },
    {
      service: "Alchemy Avalanche",
      variable: "ALCHEMY_AVALANCHE_RPC_URL",
      configured: present(env, "ALCHEMY_AVALANCHE_RPC_URL"),
      required: false,
    },
    { service: "Alchemy Bitcoin", variable: "ALCHEMY_BITCOIN_RPC_URL", configured: present(env, "ALCHEMY_BITCOIN_RPC_URL"), required: false },
    {
      service: "Alchemy Bitcoin Cash",
      variable: "ALCHEMY_BITCOIN_CASH_RPC_URL",
      configured: present(env, "ALCHEMY_BITCOIN_CASH_RPC_URL"),
      required: false,
    },
    {
      service: "Alchemy Arbitrum",
      variable: "ALCHEMY_ARBITRUM_RPC_URL",
      configured: present(env, "ALCHEMY_ARBITRUM_RPC_URL"),
      required: false,
    },
    {
      service: "Alchemy ETH Sepolia (testnet)",
      variable: "ALCHEMY_ETH_SEPOLIA_RPC_URL",
      configured: present(env, "ALCHEMY_ETH_SEPOLIA_RPC_URL"),
      required: false,
    },
    {
      service: "Alchemy Base Sepolia (testnet)",
      variable: "ALCHEMY_BASE_SEPOLIA_RPC_URL",
      configured: present(env, "ALCHEMY_BASE_SEPOLIA_RPC_URL"),
      required: false,
    },
    {
      service: "Alchemy webhook signing key",
      variable: "ALCHEMY_WEBHOOK_SIGNING_KEY",
      configured: present(env, "ALCHEMY_WEBHOOK_SIGNING_KEY"),
      required: false,
    },
    {
      service: "Alchemy Notify auth token",
      variable: "ALCHEMY_NOTIFY_AUTH_TOKEN",
      configured: present(env, "ALCHEMY_NOTIFY_AUTH_TOKEN"),
      required: false,
    },
    {
      service: "Alchemy Address Activity webhook id (ETH)",
      variable: "ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET",
      configured: present(env, "ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET"),
      required: false,
    },
    {
      service: "Alchemy Address Activity webhook id (Base)",
      variable: "ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_MAINNET",
      configured: present(env, "ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_MAINNET"),
      required: false,
    },
    {
      service: "Alchemy Address Activity webhook id (Polygon)",
      variable: "ALCHEMY_ADDRESS_WEBHOOK_ID_POLYGON_MAINNET",
      configured: present(env, "ALCHEMY_ADDRESS_WEBHOOK_ID_POLYGON_MAINNET"),
      required: false,
    },
    {
      service: "Alchemy Address Activity webhook id (Arbitrum)",
      variable: "ALCHEMY_ADDRESS_WEBHOOK_ID_ARBITRUM_MAINNET",
      configured: present(env, "ALCHEMY_ADDRESS_WEBHOOK_ID_ARBITRUM_MAINNET"),
      required: false,
    },
    {
      service: "Alchemy Address Activity webhook id (Avalanche)",
      variable: "ALCHEMY_ADDRESS_WEBHOOK_ID_AVALANCHE_MAINNET",
      configured: present(env, "ALCHEMY_ADDRESS_WEBHOOK_ID_AVALANCHE_MAINNET"),
      required: false,
    },
    {
      service: "Alchemy Address Activity webhook id (BNB)",
      variable: "ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET",
      configured: present(env, "ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET"),
      required: false,
    },
    { service: "Jupiter", variable: "JUPITER_API_KEY", configured: present(env, "JUPITER_API_KEY"), required: false },
    { service: "Jupiter fee account", variable: "JUPITER_FEE_ACCOUNT", configured: present(env, "JUPITER_FEE_ACCOUNT", "VITE_JUPITER_FEE_ACCOUNT"), required: false },
    {
      service: "DEX Screener (public API base)",
      variable: "DEXSCREENER_API_URL",
      // Public API works with the built-in default; env override is optional.
      configured: true,
      required: false,
    },
    {
      service: "Birdeye",
      variable: "BIRDEYE_API_KEY",
      configured: present(env, "BIRDEYE_API_KEY", "VITE_BIRDEYE_API_KEY"),
      required: false,
    },
    {
      service: "Nansen (smart money / TGM read-only)",
      variable: "NANSEN_API_KEY",
      configured: present(env, "NANSEN_API_KEY"),
      required: false,
    },
    {
      service: "Nansen API base",
      variable: "NANSEN_API_URL",
      configured: present(env, "NANSEN_API_URL") || true,
      required: false,
    },
    {
      service: "RugCheck (Solana risk; public endpoints work without key)",
      variable: "RUGCHECK_API_KEY",
      configured: true,
      required: false,
    },
    {
      service: "RugCheck API base",
      variable: "RUGCHECK_API_URL",
      configured: present(env, "RUGCHECK_API_URL") || true,
      required: false,
    },
    {
      service: "RugCheck Shield (server-side only)",
      variable: "RUGCHECK_SHIELD_KEY",
      configured: present(env, "RUGCHECK_SHIELD_KEY"),
      required: false,
    },
    {
      service: "Raydium API v3",
      variable: "RAYDIUM_API_URL",
      configured: present(env, "RAYDIUM_API_URL") || true,
      required: false,
    },
    {
      service: "FluxRPC Solana",
      variable: "FLUX_RPC_URL",
      configured: present(env, "FLUX_RPC_URL", "FLUX_API_KEY"),
      required: false,
    },
    {
      service: "FluxRPC Shield (do not expose to Vite bundle)",
      variable: "FLUX_SHIELD_KEY",
      configured: present(env, "FLUX_SHIELD_KEY"),
      required: false,
    },
    { service: "CoinGecko", variable: "COINGECKO_API_KEY", configured: present(env, "COINGECKO_API_KEY"), required: false },
    {
      service: "DefiLlama (public TVL API base)",
      variable: "DEFILLAMA_API_URL",
      // Public API works with the built-in default; env override is optional.
      configured: true,
      required: false,
    },
    {
      service: "Pyth (DouroLabs oracle gateway)",
      variable: "PYTH_API_KEY",
      configured: present(env, "PYTH_API_KEY", "PYTH_BEARER_TOKEN"),
      required: false,
    },
    {
      service: "Pyth API base",
      variable: "PYTH_API_URL",
      configured: present(env, "PYTH_API_URL") || true,
      required: false,
    },
    {
      service: "Coinalyze (funding / open interest)",
      variable: "COINALYZE_API_KEY",
      configured: present(env, "COINALYZE_API_KEY"),
      required: false,
    },
    {
      service: "Coinalyze API base",
      variable: "COINALYZE_API_URL",
      configured: present(env, "COINALYZE_API_URL") || true,
      required: false,
    },
    {
      service: "Santiment (on-chain metrics)",
      variable: "SANTIMENT_API_KEY",
      configured: present(env, "SANTIMENT_API_KEY"),
      required: false,
    },
    {
      service: "Santiment GraphQL base",
      variable: "SANTIMENT_API_URL",
      configured: present(env, "SANTIMENT_API_URL") || true,
      required: false,
    },
    {
      service: "Arkham (entity / address labels)",
      variable: "ARKHAM_API_KEY",
      configured: present(env, "ARKHAM_API_KEY"),
      required: false,
    },
    {
      service: "Arkham API base",
      variable: "ARKHAM_API_URL",
      configured: present(env, "ARKHAM_API_URL") || true,
      required: false,
    },
    {
      service: "GoPlus",
      variable: "GOPLUS_API_KEY",
      configured: present(env, "GOPLUS_API_KEY", "GOPLUS_APP_KEY") && present(env, "GOPLUS_API_SECRET"),
      required: false,
    },
    { service: "Cron", variable: "CRON_SECRET", configured: present(env, "CRON_SECRET"), required: true },
    { service: "ElevenLabs", variable: "ELEVENLABS_API_KEY", configured: present(env, "ELEVENLABS_API_KEY"), required: false },
  ];
}
