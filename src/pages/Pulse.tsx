import type { User } from "@supabase/supabase-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { synexusRiskBandLabel } from "../data/tokens";
import {
  fetchGuardianAlerts,
  fetchProfile,
  fetchTrackedTokens,
  fetchWatchlistTokens,
  getCurrentUser,
  signInWithMagicLink,
  signOut,
  signUpWithEmail,
  resendSignupVerificationEmail,
  restoreSessionFromRefreshToken,
  upsertSignupProfile,
  validateSignupPassword,
} from "../lib/supabaseData";
import { passwordStrengthLabel } from "../lib/authCredentials";
import {
  isEmailVerified,
  loadPendingVerificationEmail,
  savePendingVerificationEmail,
} from "../lib/emailVerification";
import { loadRememberedEmail, saveRememberedEmail } from "../lib/authRemember";
import { AUTH_USER_FRIENDLY_ERROR, consumeAuthRedirectError, describeAuthError } from "../lib/authErrors";
import {
  buildOracleSupremeDailyReport,
  applySentinelOperationalOverlay,
  buildSyntheticSentinels,
} from "../data/syntheticWatchers";
import { enforceStoredPlan } from "../lib/securityBot";
import { applyGooglePlayReviewAccess } from "../lib/googlePlayReviewAccess";
import { isBackgroundAuthRefresh, shouldReloadOperatorSession } from "../lib/authEvents";
import {
  beginInteractiveAuthFlow,
  endInteractiveAuthFlow,
  isInteractiveAuthFlowRunning,
} from "../lib/authFlowGuard";
import { withTimeout } from "../lib/withTimeout";
import { PasswordRecoveryPanel } from "../components/PasswordRecoveryPanel";
import { PASSWORD_RECOVERY_SUCCESS } from "../lib/passwordRecovery";
import { signInAlwaysOnAccount } from "../lib/alwaysOnSignIn";
import { attachPendingInvite, syncInviteRewardForUser } from "../lib/inviteEarn";
import {
  clearOwnerAccess,
  hasStoredOwnerGrant,
  OWNER_ACCESS_CHANGED,
  refreshOwnerAccess,
} from "../lib/ownerAccess";
import { ProTrialBanner } from "../components/ProTrialBanner";
import { InviteEarnButton } from "../components/InviteEarnButton";
import { ShouldIBuyPanel } from "../components/ShouldIBuyPanel";
import { TopMoversPanel } from "../components/TopMoversPanel";
import { SentinelAlertsHub } from "../components/SentinelAlertsHub";
import { WalletPerformanceDashboard } from "../components/WalletPerformanceDashboard";
import { OracleAdminControlCenter } from "../components/OracleAdminControlCenter";
import { UIModeToggle } from "../components/UIModeToggle";
import { HeraListenSettings } from "../components/HeraListenSettings";
import { notifySynexusPlanChanged, SYNEXUS_PLAN_CHANGED } from "../hooks/useSynexusPlan";
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import { useBiometricLogin } from "../hooks/useBiometricLogin";
import { PulseOperatorLink } from "../components/PulseOperatorLink";
import { TurnstileField } from "../components/TurnstileField";
import { assertTurnstilePassed } from "../security/assertTurnstile";
import { turnstileEnabled } from "../security/turnstileClient";
import {
  clearBiometricLogin,
  enableBiometricLogin,
  enrollBiometricAfterLogin,
  getBiometricSupport,
  isBiometricLoginEnabled,
  loadBiometricRefreshToken,
  refreshBiometricVaultToken,
} from "../lib/biometricLogin";
import {
  pulseSentinelDisplayName,
} from "../lib/pulseFormatting";
import {
  resolveOperatorName,
  resolveOperatorDisplayName,
  saveIntroOperatorName,
} from "../lib/oracleSupremeConversation";
import { hasSupabaseEnv, supabase } from "../lib/supabaseClient";
import { continueMfaAfterAuth, mfaPathForNewSignup } from "../security/mfa";
import { recordSecurityEvent } from "../security/securityEvents";
import { saveTitanBotName } from "../lib/titanBotName";
import { useTitanBotName } from "../hooks/useTitanBotName";
import {
  isProDemoActive,
  clearExpiredProDemo,
  formatProDemoRemaining,
  getProDemoRemainingMs,
  syncProTrialForUser,
} from "../lib/proDemo";
import { ensureComplimentaryNextLevel } from "../lib/membershipClient";
import { redirectToProCheckout, startProCheckout } from "../lib/proCheckout";
import { androidRequiresWebSubscription } from "../lib/androidSubscription";
import { SYNEXUS_PRO_PRICE_LABEL } from "../config/proPricing";
import { SYNEXUS_PRO_TRIAL_DAYS } from "../config/proTrial";
import {
  SIGNUP_WELCOME_ACTIVE,
  clearSignupWelcomeParam,
  consumeAwaitingSignupWelcome,
  hasSignupWelcomeParam,
  markAwaitingSignupWelcome,
  signupConfirmInboxMessage,
} from "../lib/signupWelcome";
import { getSentinelIdleMessage, getSentinelMessage } from "../lib/watcherVoice";
import type { Token } from "../data/tokens";
import { fetchMvpTokenFeed } from "../services/marketDataService";
import { useAppIsActive } from "../hooks/useAppIsActive";
import { nativePollIntervalMs } from "../lib/nativePerformance";
import { buildSentinelLiveIntel, sentinelLaneIdFromSentinel } from "../lib/sentinelIntel";
import { trackSiteEvent } from "../lib/siteAnalytics";
import { queueHeraSignupDemo } from "../lib/heraSignupDemo";

type GuardianAlertItem = {
  token_symbol?: string | null;
  severity?: string | null;
  title?: string | null;
  message?: string | null;
};

type TrackedTokenItem = {
  token_symbol?: string | null;
  token_name?: string | null;
  guardian_status?: "SAFE" | "WARNING" | "DANGER" | null;
  guardian_score?: number | null;
};

type SentinelAlertItem = {
  tokenSymbol: string;
  severity: "WARNING" | "DANGER";
  note: string;
};

type AppPlan = "FREE" | "BASIC" | "PRO";

type PaidSignal = {
  id: string;
  title: string;
  detail: string;
};

type AuthMessage = {
  tone: "info" | "success" | "error";
  text: string;
};

const PLAN_STORAGE_KEY = "synexus_paid_plan";
const DEMO_SESSION_KEY = "synexus_demo_session";
const LOCAL_REPORTS_KEY = "synexus_pending_reports";
const USER_FRIENDLY_ERROR = AUTH_USER_FRIENDLY_ERROR;

function normalizeStoredPlan(plan: string | null | undefined): AppPlan {
  if (plan === "PRO") return "PRO";
  if (plan === "BASIC") return "BASIC";
  return "FREE";
}

function formatPlanName(plan: AppPlan) {
  if (plan === "PRO" && isProDemoActive()) {
    return `Complimentary grant · ${formatProDemoRemaining(getProDemoRemainingMs())}`;
  }
  if (plan === "PRO") return "Pantheon";
  if (plan === "BASIC") return "Next Level";
  return "Free";
}

export function Pulse() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scanQuery = searchParams.get("scan")?.trim() ?? "";
  const godModeEntry = searchParams.get("god") === "1" || searchParams.get("mode") === "god";
  const [email, setEmail] = useState(() => loadRememberedEmail());
  const [password, setPassword] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("auth") === "recovery",
  );
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(() =>
    loadPendingVerificationEmail(),
  );
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [operatorName, setOperatorName] = useState("there");
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<GuardianAlertItem[]>([]);
  const [tracked, setTracked] = useState<TrackedTokenItem[]>([]);
  const [sentinelAlerts, setSentinelAlerts] = useState<SentinelAlertItem[]>([]);
  const [operationalSentinelLanes, setOperationalSentinelLanes] = useState<
    Array<{ id: string; status: "LIVE" | "DEGRADED" | "UNAVAILABLE" | "IDLE"; detail?: string }>
  >([]);
  const [marketTokens, setMarketTokens] = useState<Token[]>([]);
  const [plan, setPlan] = useState<AppPlan>(() =>
    normalizeStoredPlan(localStorage.getItem(PLAN_STORAGE_KEY)),
  );
  const [ownerUnlocked, setOwnerUnlocked] = useState(() => hasStoredOwnerGrant());
  const [paidSignals, setPaidSignals] = useState<PaidSignal[]>([]);
  const [sentinelIdle, setSentinelIdle] = useState(getSentinelIdleMessage(Date.now()));
  const [authBusy, setAuthBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [authLoadPhrase, setAuthLoadPhrase] = useState<"synexus" | "sentinel">("synexus");
  const appActive = useAppIsActive();
  const [authMessage, setAuthMessage] = useState<AuthMessage>(() => {
    const oauthError = consumeAuthRedirectError();
    if (oauthError) return { tone: "error", text: oauthError };
    return {
      tone: "info",
      text: hasSupabaseEnv
        ? "Secure operator channel ready — link below to save your SyNexus data."
        : "Demo mode active — link below for a local session.",
    };
  });
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [oracleSupremeReportStamp, setOracleSupremeReportStamp] = useState(() => Date.now());
  const { isSimple, isAdvanced } = useSynexusUIMode();
  const { name: titanBotName } = useTitanBotName();
  const biometric = useBiometricLogin();
  const pendingAuthMethod = useRef<"password" | "signup" | "biometric" | null>(null);
  const signupSubmitting = useRef(false);

  const signupPasswordHint = useMemo(() => {
    if (!password) return null;
    const check = validateSignupPassword(password);
    if (!check.ok && check.message) return check.message;
    if (check.ok) return `Strength: ${passwordStrengthLabel(check.score)}`;
    return null;
  }, [password]);

  const emailVerificationPending = Boolean(pendingVerificationEmail);

  function markEmailVerificationPending(address: string) {
    setPendingVerificationEmail(address);
    savePendingVerificationEmail(address);
  }

  function clearEmailVerificationPending() {
    setPendingVerificationEmail(null);
    savePendingVerificationEmail(null);
  }

  async function rejectUnverifiedSession(user: User, message: string) {
    const client = supabase;
    if (client) {
      window.setTimeout(() => {
        void client.auth.signOut();
      }, 0);
    }
    setUserId(null);
    setUserEmail(null);
    markEmailVerificationPending(user.email ?? email);
    setAuthMessage({ tone: "info", text: message });
  }

  useEffect(() => {
    void refreshOwnerAccess().then((active) => {
      setOwnerUnlocked(active);
      if (active) setPlan("PRO");
    });
    const syncOwner = () => setOwnerUnlocked(hasStoredOwnerGrant());
    window.addEventListener(OWNER_ACCESS_CHANGED, syncOwner);
    return () => window.removeEventListener(OWNER_ACCESS_CHANGED, syncOwner);
  }, []);

  useEffect(() => {
    const syncPlan = () => {
      clearExpiredProDemo();
      setPlan(normalizeStoredPlan(localStorage.getItem(PLAN_STORAGE_KEY)));
    };
    window.addEventListener(SYNEXUS_PLAN_CHANGED, syncPlan);
    window.addEventListener("synexus-pro-demo-changed", syncPlan);
    return () => {
      window.removeEventListener(SYNEXUS_PLAN_CHANGED, syncPlan);
      window.removeEventListener("synexus-pro-demo-changed", syncPlan);
    };
  }, []);

  useEffect(() => {
    if (!authBusy) return;
    setAuthLoadPhrase("synexus");
    const id = window.setInterval(() => {
      setAuthLoadPhrase((p) => (p === "synexus" ? "sentinel" : "synexus"));
    }, 1400);
    return () => window.clearInterval(id);
  }, [authBusy]);

  async function refreshMarketSignals() {
    const marketFeed = await fetchMvpTokenFeed();
    setMarketTokens(marketFeed.all);
    const nextSentinelAlerts: SentinelAlertItem[] = marketFeed.all
      .filter(
        (token) =>
          token.guardianRisk !== "SAFE" ||
          (token.change24hPct != null && Math.abs(token.change24hPct) >= 12) ||
          (token.liquidityUsd != null && token.liquidityUsd <= 50_000),
      )
      .slice(0, 6)
      .map((token) => ({
        tokenSymbol: token.symbol,
        severity: token.guardianRisk === "DANGER" ? "DANGER" : "WARNING",
        note: getSentinelMessage(token.guardianRisk.toLowerCase()),
      }));
    setSentinelAlerts(nextSentinelAlerts);

    const generatedSignals: PaidSignal[] = marketFeed.trending.flatMap((token, idx) => [
      {
        id: `${token.id}-entry-${idx}`,
        title: `Entry timing signal: ${token.symbol}`,
        detail: `Momentum ${Number.isFinite(token.change24hPct) ? `${token.change24hPct.toFixed(2)}%` : "unavailable"} with volume confirmation from DexScreener.`,
      },
      {
        id: `${token.id}-risk-${idx}`,
        title: `Liquidity stability model: ${token.symbol}`,
        detail: `Sentinel confidence ${token.confidence ?? 70}% with liquidity tracking and risk posture.`,
      },
    ]);
    setPaidSignals(generatedSignals.slice(0, 6));
  }

  async function loadData(sessionHint?: User) {
    try {
      try {
        await refreshMarketSignals();
      } catch {
        /* Market feed optional */
      }

      let user: User | null = sessionHint ?? null;
      if (!user) {
        try {
          user = await getCurrentUser();
        } catch {
          user = null;
        }
      }
      const demoSession = localStorage.getItem(DEMO_SESSION_KEY);

      if (user) {
        setUserId(user.id);
        setUserEmail(user.email ?? null);
      } else if (demoSession) {
        setUserId(demoSession);
        setUserEmail(null);
        setOperatorName("there");
      } else {
        setUserId(null);
        setUserEmail(null);
        setOperatorName("there");
      }

      if (!user) return;

      if (!isEmailVerified(user)) {
        await rejectUnverifiedSession(
          user,
          "Verify your email before accessing Operator Link. Check your inbox for the confirmation link.",
        );
        return;
      }

      clearEmailVerificationPending();
      syncProTrialForUser(user.id);
      void attachPendingInvite();
      const inviteReward = await syncInviteRewardForUser();

      const playReviewPro = await applyGooglePlayReviewAccess(user.id, user.email);
      const profile = await fetchProfile(user.id);
      if (profile?.titan_bot_name) {
        saveTitanBotName(profile.titan_bot_name);
      }
      setOperatorName(resolveOperatorDisplayName(profile, user.email));
      saveIntroOperatorName(resolveOperatorName(profile));
      const hasPaidProfile = profile?.paid_plan === "PRO" || playReviewPro || inviteReward;
      const hasBasicProfile = profile?.paid_plan === "BASIC" || isProDemoActive();
      const rawPlan = hasPaidProfile
        ? "PRO"
        : hasBasicProfile
          ? "BASIC"
          : (profile?.paid_plan ?? localStorage.getItem(PLAN_STORAGE_KEY) ?? "FREE");
      if (hasStoredOwnerGrant() || playReviewPro || inviteReward) {
        setPlan("PRO");
      } else {
        const normalizedPlan = enforceStoredPlan(rawPlan, hasPaidProfile);
        setPlan(normalizedPlan);
      }
      notifySynexusPlanChanged();

      const watchlistRows = await fetchWatchlistTokens(user.id);
      setWatchlist(watchlistRows.map((r) => `${r.name}: ${r.token_symbol}`));

      const alertRows = await fetchGuardianAlerts();
      setAlerts(alertRows);

      const trackedRows = await fetchTrackedTokens();
      setTracked(trackedRows);
    } catch {
      /* hydration must never invalidate a successful auth */
    }
  }

  useEffect(() => {
    if (!godModeEntry) return;
    requestAnimationFrame(() => {
      document.getElementById("pulse-operator-link")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [godModeEntry]);

  useEffect(() => {
    const demoSession = localStorage.getItem(DEMO_SESSION_KEY);
    if (demoSession) {
      setUserId(demoSession);
      setUserEmail(null);
    }
    setSentinelIdle(getSentinelIdleMessage(Date.now()));
    void refreshMarketSignals().catch(() => {
      /* keep empty until next poll */
    });
    if (!hasSupabaseEnv || !supabase) return;

    void loadData();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (isBackgroundAuthRefresh(event)) return;

      // Sign-up and password recovery own the screen while they run. A SIGNED_IN
      // from verifying a recovery code must not close that screen or enroll biometrics.
      if (isInteractiveAuthFlowRunning()) {
        if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
        if (event === "SIGNED_OUT") {
          setUserId(null);
          setUserEmail(null);
          setPassword("");
        }
        return;
      }

      if (event === "PASSWORD_RECOVERY") {
        setRecoveryMode(true);
        setAuthMessage({ tone: "info", text: "Enter your recovery code and choose a new password." });
        return;
      }

      const signedInUser = session?.user ?? null;
      if (!signedInUser) {
        if (event === "SIGNED_OUT") {
          setUserId(null);
          setUserEmail(null);
          setPassword("");
        }
        return;
      }

      if (!isEmailVerified(signedInUser)) {
        if (event !== "SIGNED_OUT") {
          window.setTimeout(() => {
            void signOut().catch(() => {
              /* session may already be cleared */
            });
          }, 0);
        }
        markEmailVerificationPending(signedInUser.email ?? email);
        setUserId(null);
        setUserEmail(null);
        if (event === "SIGNED_IN") {
          setAuthMessage({
            tone: "info",
            text: "Confirm your email before signing in. Check your inbox for the verification link.",
          });
        }
        pendingAuthMethod.current = null;
        return;
      }

      clearEmailVerificationPending();
      localStorage.removeItem(DEMO_SESSION_KEY);
      setUserId(signedInUser.id);
      setUserEmail(signedInUser.email ?? null);
      if (signedInUser.email) saveRememberedEmail(signedInUser.email);

      let signedInMethod: "password" | "signup" | "biometric" | null = null;
      if (event === "SIGNED_IN") {
        setPassword("");
        setRecoveryMode(false);
        const showWelcome = hasSignupWelcomeParam() || consumeAwaitingSignupWelcome();
        clearSignupWelcomeParam();
        const method = pendingAuthMethod.current;
        signedInMethod = method;
        pendingAuthMethod.current = null;
        if (method === "signup" || showWelcome) {
          void ensureComplimentaryNextLevel(signedInUser.id).then((result) => {
            if (result === "started" || result === "restored") {
              setPlan("BASIC");
              notifySynexusPlanChanged();
            }
          });
          queueHeraSignupDemo();
        } else {
          syncProTrialForUser(signedInUser.id);
        }
        const verifiedMessage = showWelcome
          ? SIGNUP_WELCOME_ACTIVE
          : signedInUser.email
            ? `Welcome back — ${signedInUser.email}.`
            : "Synchronized with The SyNexus.";
        setAuthMessage({
          tone: "success",
          text: verifiedMessage,
        });
        if (method === "signup") {
          trackSiteEvent("sign_up", { userId: signedInUser.id, path: "/pulse" });
        } else if (method === "biometric") {
          trackSiteEvent("biometric_sign_in", { userId: signedInUser.id, path: "/pulse" });
        } else {
          trackSiteEvent("sign_in", { userId: signedInUser.id, path: "/pulse" });
        }
        if (session?.refresh_token && signedInUser.email) {
          void enrollBiometricAfterLogin(signedInUser.email, session.refresh_token).then(() => {
            void biometric.refresh();
          });
        }
        void recordSecurityEvent({ eventType: "login_success", success: true });
        // A submit handler in flight (sign-up, password recovery) navigates on its own.
        if (method !== "signup" && !isInteractiveAuthFlowRunning()) {
          void continueMfaAfterAuth().then((path) => {
            if (path) navigate(path, { replace: true });
          });
        }
      }

      if (shouldReloadOperatorSession(event) && signedInMethod !== "signup") {
        void loadData(signedInUser);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!appActive || authBusy) return;
    const pollMs = nativePollIntervalMs(plan === "PRO" ? 8_000 : 12_000);
    const id = window.setInterval(() => {
      void refreshMarketSignals().catch(() => {
        /* keep last good read */
      });
    }, pollMs);
    return () => window.clearInterval(id);
  }, [appActive, authBusy, plan]);

  useEffect(() => {
    if (!userId || userId.startsWith("demo-")) return;
    const fromLink = hasSignupWelcomeParam();
    const fromSignup = consumeAwaitingSignupWelcome();
    if (!fromLink && !fromSignup) return;
    queueHeraSignupDemo();
    void ensureComplimentaryNextLevel(userId).then((result) => {
      if (result === "started" || result === "restored") {
        setPlan("BASIC");
        notifySynexusPlanChanged();
      }
    });
    setAuthMessage({ tone: "success", text: SIGNUP_WELCOME_ACTIVE });
    clearSignupWelcomeParam();
  }, [userId]);

  async function completeAuthWithBiometricOffer(
    session: { refresh_token?: string | null } | null | undefined,
    authEmail: string,
    baseMessage: string,
  ) {
    if (!session?.refresh_token || !authEmail) {
      setAuthMessage({ tone: "success", text: baseMessage });
      return;
    }

    if (await isBiometricLoginEnabled()) {
      void refreshBiometricVaultToken(authEmail, session.refresh_token);
      void biometric.refresh();
      setAuthMessage({ tone: "success", text: baseMessage });
      return;
    }

    const support = await getBiometricSupport();
    if (!support.available) {
      setAuthMessage({ tone: "success", text: baseMessage });
      return;
    }

    setAuthMessage({
      tone: "info",
      text: `${baseMessage} Set up ${support.label} for faster sign-in next time…`,
    });

    const enrollResult = await enrollBiometricAfterLogin(authEmail, session.refresh_token);
    void biometric.refresh();

    if (enrollResult === "enrolled") {
      setAuthMessage({
        tone: "success",
        text: `${baseMessage} ${support.label} is ready — use it next time you return.`,
      });
      return;
    }

    if (enrollResult === "cancelled") {
      setAuthMessage({
        tone: "success",
        text: `${baseMessage} Enable ${support.label} anytime from Operator link.`,
      });
      return;
    }

    setAuthMessage({ tone: "success", text: baseMessage });
  }

  async function handleSignUp() {
    if (authBusy || signupSubmitting.current) return;
    const signupEmailInput = email.trim().toLowerCase();
    if (!signupEmailInput || !password) {
      setAuthMessage({ tone: "error", text: "Enter an email and password before signing up." });
      return;
    }
    signupSubmitting.current = true;
    beginInteractiveAuthFlow();
    setAuthBusy(true);
    try {
      setAuthMessage({ tone: "info", text: "Connecting to SyNexus..." });
      if (!hasSupabaseEnv) {
        const demoId = `demo-${Date.now()}`;
        localStorage.setItem(DEMO_SESSION_KEY, demoId);
        setUserId(demoId);
        setUserEmail(null);
        const message =
          "Demo session started. Add Supabase keys on the server to create a real account.";
        setAuthMessage({ tone: "success", text: message });
        return;
      }
      pendingAuthMethod.current = "signup";
      const captchaToken = await assertTurnstilePassed(turnstileToken);
      const result = await withTimeout(signUpWithEmail(signupEmailInput, password, undefined, captchaToken));
      localStorage.removeItem(DEMO_SESSION_KEY);
      const signupUser = result.session?.user ?? result.user ?? null;
      const signupEmail = signupUser?.email ?? signupEmailInput;
      setPassword("");
      const needsVerification = !signupUser || !isEmailVerified(signupUser);
      if (needsVerification) {
        const client = supabase;
        if (result.session && signupUser && client) {
          window.setTimeout(() => {
            void client.auth.signOut();
          }, 0);
        }
        setUserId(null);
        setUserEmail(null);
        markEmailVerificationPending(signupEmail);
        markAwaitingSignupWelcome();
        saveRememberedEmail(signupEmail);
        setAuthMessage({
          tone: "success",
          text: signupConfirmInboxMessage(signupEmail),
        });
        pendingAuthMethod.current = null;
        trackSiteEvent("sign_up", { path: "/pulse", meta: { pending_confirmation: true } });
        void refreshMarketSignals();
        return;
      }
      setUserId(signupUser!.id);
      setUserEmail(signupEmail);
      saveRememberedEmail(signupEmail);
      if (result.session && signupUser) {
        void upsertSignupProfile(signupUser.id, signupEmail, "").catch(() => {
          /* signup succeeded; profile can be completed after authentication */
        });
      }
      const message = SIGNUP_WELCOME_ACTIVE;
      if (result.session && signupUser) {
        void attachPendingInvite();
        void syncInviteRewardForUser();
        void ensureComplimentaryNextLevel(signupUser.id).then((grant) => {
          if (grant === "started" || grant === "restored") {
            setPlan("BASIC");
            notifySynexusPlanChanged();
          }
        });
        queueHeraSignupDemo();
        setAuthMessage({
          tone: "success",
          text: message,
        });
        pendingAuthMethod.current = null;
        trackSiteEvent("sign_up", { path: "/pulse" });
        const mfaPath = mfaPathForNewSignup(signupUser);
        if (mfaPath) navigate(mfaPath, { replace: true });
        return;
      } else {
        setAuthMessage({ tone: "success", text: message });
        pendingAuthMethod.current = null;
        trackSiteEvent("sign_up", { path: "/pulse" });
      }
    } catch (err) {
      console.error("SIGNUP ERROR:", err);
      pendingAuthMethod.current = null;
      setTurnstileToken("");
      setTurnstileReset((n) => n + 1);
      const friendlyMessage =
        (err as Error).message?.toLowerCase().includes("rate")
          ? "Too many sign-up attempts. Please wait a minute before trying again."
          : describeAuthError(err);
      setAuthMessage({ tone: "error", text: friendlyMessage });
    } finally {
      signupSubmitting.current = false;
      endInteractiveAuthFlow();
      setAuthBusy(false);
    }
  }

  async function handleSignIn() {
    if (authBusy) return;
    const signInEmail = email.trim().toLowerCase();
    if (!signInEmail || !password) {
      setAuthMessage({ tone: "error", text: "Enter an email and password before signing in." });
      return;
    }
    beginInteractiveAuthFlow();
    try {
      setAuthBusy(true);
      setAuthMessage({ tone: "info", text: "Connecting to SyNexus..." });
      if (!hasSupabaseEnv) {
        const demoId = localStorage.getItem(DEMO_SESSION_KEY) ?? `demo-${Date.now()}`;
        localStorage.setItem(DEMO_SESSION_KEY, demoId);
        setUserId(demoId);
        setUserEmail(null);
        const message =
          "Demo session active. Add Supabase keys to sign in with email and password.";
        setAuthMessage({ tone: "success", text: message });
        return;
      }
      pendingAuthMethod.current = "password";
      const captchaToken = await assertTurnstilePassed(turnstileToken);
      const alwaysOn = await withTimeout(signInAlwaysOnAccount(signInEmail, password, captchaToken));
      if (!alwaysOn.ok) {
        pendingAuthMethod.current = null;
        setAuthMessage({ tone: "error", text: alwaysOn.message });
        return;
      }
      localStorage.removeItem(DEMO_SESSION_KEY);
      const signedIn = alwaysOn.user;
      if (alwaysOn.godMode && !signedIn) {
        setOwnerUnlocked(true);
        setPassword("");
        setAuthMessage({ tone: "success", text: alwaysOn.message });
        return;
      }
      if (!signedIn) {
        pendingAuthMethod.current = null;
        setAuthMessage({
          tone: "error",
          text: "Sign-in did not finish. Confirm your email or reset your password.",
        });
        return;
      }
      if (!isEmailVerified(signedIn) && !alwaysOn.playReviewer && !alwaysOn.godMode) {
        pendingAuthMethod.current = null;
        await rejectUnverifiedSession(
          signedIn,
          "Confirm your email before signing in. Check your inbox for the verification link.",
        );
        return;
      }
      clearEmailVerificationPending();
      setUserId(signedIn.id);
      setUserEmail(signedIn.email ?? signInEmail);
      saveRememberedEmail(signedIn.email ?? signInEmail);
      setPassword("");
      if (alwaysOn.godMode) setOwnerUnlocked(true);
      const message = alwaysOn.godMode
        ? alwaysOn.message
        : alwaysOn.playReviewer
          ? "Google Play reviewer synchronized."
          : signedIn.email
            ? `Synchronized as ${signedIn.email}.`
            : "Synchronized with The SyNexus.";
      void loadData(signedIn);
      await completeAuthWithBiometricOffer(alwaysOn.session, signedIn.email ?? signInEmail, message);
      void recordSecurityEvent({ eventType: "login_success", success: true });
      const mfaPath =
        alwaysOn.godMode || alwaysOn.playReviewer ? null : await continueMfaAfterAuth(signedIn);
      if (mfaPath) navigate(mfaPath, { replace: true });
    } catch (err) {
      pendingAuthMethod.current = null;
      setTurnstileToken("");
      setTurnstileReset((n) => n + 1);
      const message = describeAuthError(err);
      setAuthMessage({ tone: "error", text: message });
    } finally {
      endInteractiveAuthFlow();
      setAuthBusy(false);
    }
  }

  async function handleBiometricSignIn() {
    if (authBusy) return;
    try {
      setAuthBusy(true);
      setAuthMessage({ tone: "info", text: "Verifying biometrics…" });
      const vault = await loadBiometricRefreshToken();
      if (!vault?.refreshToken) {
        setAuthMessage({
          tone: "error",
          text: "No saved login found. Sign in with email once, then enable biometric sign-in.",
        });
        return;
      }
      pendingAuthMethod.current = "biometric";
      const { session, user } = await restoreSessionFromRefreshToken(vault.refreshToken);
      const signedIn = user ?? session?.user ?? null;
      if (!signedIn) {
        pendingAuthMethod.current = null;
        await clearBiometricLogin();
        void biometric.refresh();
        setAuthMessage({
          tone: "error",
          text: "Saved login expired. Sign in with email again, then re-enable biometrics.",
        });
        return;
      }
      if (!isEmailVerified(signedIn)) {
        pendingAuthMethod.current = null;
        await rejectUnverifiedSession(
          signedIn,
          "Confirm your email before using biometric sign-in. Check your inbox for the verification link.",
        );
        return;
      }
      clearEmailVerificationPending();
      localStorage.removeItem(DEMO_SESSION_KEY);
      setUserId(signedIn.id);
      setUserEmail(signedIn.email ?? vault.email);
      setEmail(vault.email);
      setAuthMessage({
        tone: "success",
        text: signedIn.email
          ? `Welcome back — ${signedIn.email}.`
          : "Welcome back to The SyNexus.",
      });
      if (session?.refresh_token) {
        void refreshBiometricVaultToken(signedIn.email ?? vault.email, session.refresh_token);
      }
      void loadData(signedIn);
      void biometric.refresh();
    } catch (err) {
      pendingAuthMethod.current = null;
      const message =
        err instanceof Error ? err.message : "Biometric sign-in failed. Try email instead.";
      setAuthMessage({ tone: "error", text: message });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleEnableBiometric() {
    if (authBusy || !userId || userId.startsWith("demo-")) return;
    try {
      setAuthBusy(true);
      setAuthMessage({ tone: "info", text: "Setting up biometric sign-in…" });
      const emailForVault = userEmail ?? (await getCurrentUser())?.email ?? email;
      if (!emailForVault) {
        setAuthMessage({ tone: "error", text: "Sign in with email before enabling biometrics." });
        return;
      }
      const session = supabase ? (await supabase.auth.getSession()).data.session : null;
      if (!session?.refresh_token) {
        setAuthMessage({ tone: "error", text: "Active session missing. Sign in again first." });
        return;
      }
      await enableBiometricLogin(emailForVault, session.refresh_token);
      void biometric.refresh();
      setAuthMessage({
        tone: "success",
        text: `${biometric.support?.label ?? "Biometric"} sign-in enabled for this device.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not enable biometric sign-in.";
      setAuthMessage({ tone: "error", text: message });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDisableBiometric() {
    if (authBusy) return;
    await clearBiometricLogin();
    void biometric.refresh();
    setAuthMessage({
      tone: "success",
      text: `${biometric.support?.label ?? "Biometric"} sign-in removed from this device.`,
    });
  }

  async function handleMagicLink() {
    if (authBusy) return;
    if (!email.trim()) {
      setAuthMessage({ tone: "error", text: "Enter your email to receive a sign-in link." });
      return;
    }
    try {
      setAuthBusy(true);
      setAuthMessage({ tone: "info", text: "Sending secure sign-in link…" });
      if (!hasSupabaseEnv) {
        setAuthMessage({
          tone: "error",
          text: "Email links require Supabase on the server. Use demo mode or add your keys.",
        });
        return;
      }
      const captchaToken = await assertTurnstilePassed(turnstileToken);
      await signInWithMagicLink(email, captchaToken);
      saveRememberedEmail(email);
      setPassword("");
      setTurnstileToken("");
      setTurnstileReset((n) => n + 1);
      trackSiteEvent("magic_link_sent", { path: "/pulse" });
      setAuthMessage({
        tone: "success",
        text: "Check your email for a one-time sign-in link. It expires quickly for your security.",
      });
    } catch (err) {
      setTurnstileToken("");
      setTurnstileReset((n) => n + 1);
      setAuthMessage({ tone: "error", text: describeAuthError(err) });
    } finally {
      setAuthBusy(false);
    }
  }

  /** Opens the in-app recovery-code screen; nothing is emailed until the operator confirms there. */
  function handleForgotPassword() {
    if (authBusy) return;
    if (!hasSupabaseEnv) {
      setAuthMessage({ tone: "error", text: "Password recovery requires Supabase sign-in." });
      return;
    }
    setPassword("");
    trackSiteEvent("password_reset_requested", { path: "/pulse" });
    setRecoveryMode(true);
  }

  function handleRecoveryClosed(recoveredEmail?: string) {
    setRecoveryMode(false);
    if (recoveredEmail) {
      setEmail(recoveredEmail);
      saveRememberedEmail(recoveredEmail);
    }
    if (typeof window !== "undefined" && window.location.search.includes("auth=recovery")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("auth");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
    if (recoveredEmail !== undefined) {
      setAuthMessage({ tone: "success", text: PASSWORD_RECOVERY_SUCCESS });
    } else {
      setAuthMessage({
        tone: "info",
        text: "Secure operator channel ready — link below to save your SyNexus data.",
      });
    }
  }

  async function handleResendVerification() {
    if (authBusy) return;
    const target = pendingVerificationEmail ?? email.trim();
    if (!target) {
      setAuthMessage({ tone: "error", text: "Enter the email you used to sign up." });
      return;
    }
    try {
      setAuthBusy(true);
      setAuthMessage({ tone: "info", text: "Sending verification email…" });
      await resendSignupVerificationEmail(target);
      markEmailVerificationPending(target);
      setAuthMessage({
        tone: "success",
        text: "Verification email sent. Check your inbox and spam folder.",
      });
      trackSiteEvent("verification_email_resent", { path: "/pulse" });
    } catch (err) {
      setAuthMessage({ tone: "error", text: describeAuthError(err) });
    } finally {
      setAuthBusy(false);
    }
  }

  function handleContinueToSignIn() {
    clearEmailVerificationPending();
    setAuthMessage({
      tone: "info",
      text: "Sign in after you click the verification link in your email.",
    });
  }

  async function handleSignOut() {
    if (!userId && !hasStoredOwnerGrant()) {
      setAuthMessage({ tone: "error", text: "No active session to sign out." });
      return;
    }
    if (hasStoredOwnerGrant()) {
      clearOwnerAccess();
      setPlan(normalizeStoredPlan(localStorage.getItem(PLAN_STORAGE_KEY)));
    }
    if (!userId) {
      setAuthMessage({ tone: "success", text: "God mode closed on this device." });
      return;
    }
    const signingOutId = userId.startsWith("demo-") ? null : userId;
    if (!hasSupabaseEnv || userId.startsWith("demo-")) {
      localStorage.removeItem(DEMO_SESSION_KEY);
      setUserId(null);
      setUserEmail(null);
      setPassword("");
      setWatchlist([]);
      setAlerts([]);
      setTracked([]);
      void biometric.refresh();
      trackSiteEvent("sign_out", { userId: signingOutId, path: "/pulse" });
      setAuthMessage({ tone: "success", text: "Operator link disconnected." });
      return;
    }
    try {
      await signOut();
      void biometric.refresh();
      localStorage.removeItem(DEMO_SESSION_KEY);
      setUserId(null);
      setUserEmail(null);
      setPassword("");
      setWatchlist([]);
      setAlerts([]);
      setTracked([]);
      setOperatorName("there");
      trackSiteEvent("sign_out", { userId: signingOutId, path: "/pulse" });
      setAuthMessage({ tone: "success", text: "Operator link disconnected." });
    } catch {
      setAuthMessage({ tone: "error", text: USER_FRIENDLY_ERROR });
    }
  }

  async function handleUpgradeTrigger() {
    if (checkoutBusy) return;
    try {
      setCheckoutBusy(true);
      setAuthMessage({
        tone: "info",
        text: androidRequiresWebSubscription()
          ? "Opening synexus.pro in your browser…"
          : "Opening secure checkout…",
      });
      const checkout = await startProCheckout({ userId: userId ?? undefined, email: userEmail ?? undefined });
      if (!checkout.ok) {
        setAuthMessage({ tone: "error", text: checkout.error });
        return;
      }
      if (checkout.openedExternally) {
        setAuthMessage({ tone: "info", text: "Complete subscription in your browser at synexus.pro." });
        return;
      }
      if (checkout.openedOverlay) {
        setAuthMessage({ tone: "info", text: "Complete checkout in the payment window." });
        return;
      }
      redirectToProCheckout(checkout.url);
    } finally {
      setCheckoutBusy(false);
    }
  }

  function handleOracleSupremeReport() {
    setOracleSupremeReportStamp(Date.now());
  }

  const warningCalls = tracked.filter((token) => token.guardian_status === "WARNING");
  const safeCalls = tracked.filter((token) => token.guardian_status === "SAFE");
  const dangerAlerts = alerts.filter((alert) => alert.severity?.toUpperCase() === "DANGER");
  const visibleSignals = paidSignals.map((signal) => ({
    ...signal,
    isLocked: plan !== "PRO",
  }));

  const sentinelSignals = useMemo(() => {
    let reportCount = 0;
    try {
      const localReports = localStorage.getItem(LOCAL_REPORTS_KEY);
      reportCount = localReports ? (JSON.parse(localReports) as unknown[]).length : 0;
    } catch {
      reportCount = 0;
    }

    return {
      watchlistCount: watchlist.length,
      alertCount: alerts.length + sentinelAlerts.length,
      trackedCount: tracked.length,
      reportCount,
      plan,
    };
  }, [alerts.length, plan, tracked.length, sentinelAlerts.length, watchlist.length]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/hera/sentinels", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body?.lanes) return;
        setOperationalSentinelLanes(
          body.lanes.map((lane: { id: string; status: string; detail?: string }) => ({
            id: lane.id,
            status: lane.status,
            detail: lane.detail,
          })),
        );
      })
      .catch(() => {
        /* keep cosmetics */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const syntheticSentinels = useMemo(
    () =>
      applySentinelOperationalOverlay(
        buildSyntheticSentinels(sentinelSignals, titanBotName),
        operationalSentinelLanes,
      ),
    [sentinelSignals, titanBotName, operationalSentinelLanes],
  );

  const sentinelLiveIntel = useMemo(
    () =>
      buildSentinelLiveIntel({
        sentinels: syntheticSentinels,
        tokens: marketTokens,
        sentinelAlerts,
        plan,
      }),
    [marketTokens, plan, sentinelAlerts, syntheticSentinels],
  );
  const oracleSupremeDailyReport = useMemo(
    () => buildOracleSupremeDailyReport(syntheticSentinels, sentinelSignals, titanBotName),
    [oracleSupremeReportStamp, syntheticSentinels, sentinelSignals, titanBotName],
  );

  const authBusyLabel =
    authLoadPhrase === "synexus" ? "Connecting to SyNexus..." : "Synchronizing Sentinels...";

  const operatorLinked = Boolean(userId && !userId.startsWith("demo-"));

  return (
    <div className={`page${isSimple ? " page--easy" : ""}`}>
      <section className="page__intro">
        <h1 className="page__headline">{isSimple ? "Ask Hera" : "Sentinels"}</h1>
        <p className="page__lede">
          {isSimple
            ? `Talk to ${titanBotName} from Listen in the bottom nav. Sign in to save your scans and unlock more.`
            : `Sentinel grid, alerts, and operator tools — sign in via Login in the nav.`}
        </p>
      </section>

      <HeraListenSettings />

      <ProTrialBanner />

      {isAdvanced ? (
        <SentinelAlertsHub
          tokens={marketTokens}
          extraAlerts={sentinelAlerts.map((alert) => ({
            symbol: alert.tokenSymbol,
            severity: alert.severity,
            note: alert.note,
          }))}
        />
      ) : null}

      <ShouldIBuyPanel poolTokens={marketTokens} initialScan={scanQuery} />
      <TopMoversPanel />
      <WalletPerformanceDashboard />
      <OracleAdminControlCenter
        plan={plan}
        dailyReport={oracleSupremeDailyReport}
        syntheticSentinels={syntheticSentinels}
        sentinelLiveIntel={sentinelLiveIntel}
        marketTokenCount={marketTokens.length}
        alertCount={alerts.length + sentinelAlerts.length}
        checkoutBusy={checkoutBusy}
        loggedIn={operatorLinked}
        onRefreshReport={handleOracleSupremeReport}
        onUpgrade={() => void handleUpgradeTrigger()}
        compact={isSimple}
      />

      {isSimple ? (
        <div className="ui-mode-hint ui-mode-hint--easy">
          <p>
            You&apos;re in <strong>Easy</strong> mode — we show only what you need to start. Flip to{" "}
            <strong>Advanced</strong> for live alerts, watchlists, and pro tools.
          </p>
          <UIModeToggle compact />
        </div>
      ) : null}

      {isAdvanced ? (
        <>
      <section className="sentinel-grid-panel">
        <div className="token-section__head">
          <h2 className="token-section__title">Sentinels</h2>
          <p className="token-section__lede">
            {titanBotName} commands each lane — live orders and reports every {plan === "PRO" ? "8" : "12"}s across{" "}
            {marketTokens.length || "all"} tracked pairs.
          </p>
        </div>
        <div className="synthetic-sentinels">
          {syntheticSentinels
            .filter((s) => !s.isCommander && !s.isOracleSupreme)
            .map((sentinel) => {
              const laneId = sentinelLaneIdFromSentinel(sentinel.id);
              const intel = laneId ? sentinelLiveIntel[laneId] : null;
              const progress =
                sentinel.level >= 5
                  ? 100
                  : Math.min(100, Math.round((sentinel.xp / sentinel.nextLevelXp) * 100));
              return (
                <article
                  className={`synthetic-sentinel synthetic-sentinel--${sentinel.accent}${intel?.hits ? " synthetic-sentinel--active" : ""}`}
                  key={sentinel.id}
                >
                  <div className="synthetic-sentinel__top">
                    <div>
                      <p className="synthetic-sentinel__name">
                        <span className="synthetic-sentinel__live-dot" aria-hidden />
                        {pulseSentinelDisplayName(sentinel.name)}
                      </p>
                      <p className="synthetic-sentinel__desc">{sentinel.role}</p>
                    </div>
                    <span className="synthetic-sentinel__level">
                      Lv {sentinel.level} {sentinel.levelName}
                    </span>
                  </div>
                  {intel ? (
                    <div className="synthetic-sentinel__stats" aria-label="Sentinel performance">
                      <span>{intel.responseMs}ms response</span>
                      <span>{intel.precision}% precise</span>
                      <span>{intel.scansPerMin}/min scans</span>
                    </div>
                  ) : null}
                  <div className="synthetic-sentinel__meter">
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <p className="synthetic-sentinel__status">{intel?.liveStatus ?? sentinel.status}</p>
                  {intel?.oracleDirective ? (
                    <p className="synthetic-sentinel__directive">
                      <span>Oracle order</span> {intel.oracleDirective}
                    </p>
                  ) : null}
                  {intel?.sentinelReport ? (
                    <p className="synthetic-sentinel__report">
                      <span>Report to Oracle</span> {intel.sentinelReport}
                      {intel.reportMs ? ` · ${intel.reportMs}ms` : ""}
                    </p>
                  ) : null}
                  {intel?.focusSymbol ? (
                    <p className="synthetic-sentinel__focus">Focus: {intel.focusSymbol}</p>
                  ) : null}
                  <p className="synthetic-sentinel__lesson">{sentinel.lesson}</p>
                  <p className="synthetic-sentinel__confidence">
                    {intel?.hits ?? 0} live hit{intel?.hits === 1 ? "" : "s"} · Level {progress}%
                  </p>
                </article>
              );
            })}
        </div>
      </section>

      <div id="pulse-operator-link">
        {recoveryMode && hasSupabaseEnv ? (
          <PasswordRecoveryPanel
            initialEmail={email}
            onFinished={(recoveredEmail) => handleRecoveryClosed(recoveredEmail)}
            onCancel={() => handleRecoveryClosed()}
          />
        ) : (
        <PulseOperatorLink
        userId={userId}
        operatorName={operatorName}
        userEmail={userEmail}
        plan={plan}
        email={email}
        password={password}
        authBusy={authBusy}
        authBusyLabel={authBusyLabel}
        authMessage={authMessage}
        hasSupabaseEnv={hasSupabaseEnv}
        biometricSupport={biometric.support}
        biometricEnrolled={biometric.enrolled}
        biometricEmailHint={biometric.emailHint}
        emailVerificationPending={emailVerificationPending}
        pendingVerificationEmail={pendingVerificationEmail}
        signupPasswordHint={signupPasswordHint}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onSignUp={() => void handleSignUp()}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onBiometricSignIn={() => void handleBiometricSignIn()}
        onEnableBiometric={() => void handleEnableBiometric()}
        onDisableBiometric={() => void handleDisableBiometric()}
        onMagicLink={() => void handleMagicLink()}
        onForgotPassword={handleForgotPassword}
        onResendVerification={() => void handleResendVerification()}
        onContinueToSignIn={handleContinueToSignIn}
        onOauthError={(text) => setAuthMessage({ tone: "error", text })}
        ownerUnlocked={ownerUnlocked}
        turnstileSlot={
          turnstileEnabled() ? (
            <TurnstileField
              disabled={authBusy}
              resetKey={turnstileReset}
              onToken={setTurnstileToken}
              onExpire={() => setTurnstileToken("")}
            />
          ) : null
        }
        />
        )}
      </div>

      <div className="pulse-card">
        <p className="pulse-card__title">Saved watchlist tokens</p>
        <p className="pulse-card__body">{watchlist.length ? watchlist.join(" · ") : "None yet."}</p>
      </div>

      <div className="pulse-card">
        <p className="pulse-card__title">Warnings</p>
        {warningCalls.length ? (
          <ul className="pulse-list">
            {warningCalls.map((token) => (
              <li key={`warning-${token.token_symbol}`}>
                <span>{token.token_symbol ?? "UNKNOWN"}</span>
                <strong>The SyNexus · {synexusRiskBandLabel("WARNING")}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pulse-card__body">{sentinelIdle}</p>
        )}
      </div>

      <div className="pulse-card">
        <p className="pulse-card__title">Safe calls</p>
        {safeCalls.length ? (
          <ul className="pulse-list">
            {safeCalls.map((token) => (
              <li key={`safe-${token.token_symbol}`}>
                <span>{token.token_symbol ?? "UNKNOWN"}</span>
                <strong>
                  The SyNexus · {synexusRiskBandLabel(token.guardian_status ?? "SAFE")}
                  {typeof token.guardian_score === "number"
                    ? ` (${token.guardian_score}/100)`
                    : ""}
                </strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pulse-card__body">{getSentinelMessage("safe")}</p>
        )}
      </div>

      <div className="pulse-card">
        <p className="pulse-card__title">Sentinel alerts (live feed)</p>
        {sentinelAlerts.length ? (
          <ul className="pulse-list">
            {sentinelAlerts.map((alert) => (
              <li key={`sentinel-alert-${alert.tokenSymbol}-${alert.severity}`}>
                <span>
                  {alert.tokenSymbol} - {alert.note}
                </span>
                <strong>{alert.severity}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pulse-card__body">{getSentinelMessage("safe")}</p>
        )}
      </div>

      <div className="pulse-card">
        <p className="pulse-card__title">Live alerts</p>
        {alerts.length ? (
          <ul className="pulse-list">
            {alerts.map((alert, index) => (
              <li key={`alert-${alert.token_symbol ?? "token"}-${index}`}>
                <span>
                  {alert.token_symbol ?? "Unknown token"} - {alert.title ?? "Untitled alert"}
                </span>
                <strong>{alert.severity ?? "UNKNOWN"}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pulse-card__body">No active alerts. Sentinels are scanning.</p>
        )}
        {dangerAlerts.length ? (
          <p className="pulse-card__body pulse-card__body--danger">
            {dangerAlerts.length} high-risk alert{dangerAlerts.length > 1 ? "s are" : " is"} active.
          </p>
        ) : null}
      </div>

      <div className="pulse-card pulse-synexus-pro-wrap" id="synexus-pro">
        <div className="pulse-synexus-pro-promo">
          <div className="pulse-synexus-pro-promo__honeycomb" aria-hidden />
          <p className="pulse-synexus-pro-promo__label">Membership</p>
          <p className="pulse-synexus-pro-promo__price">Next Level {SYNEXUS_PRO_PRICE_LABEL}</p>
          <p className="pulse-synexus-pro-promo__headline">
            Want The Wire? Pantheon is $20/mo — community access plus $0 SyNexus fees.
          </p>
          <p className="pulse-synexus-pro-promo__body">
            New here? Eligible accounts can try Next Level free for {SYNEXUS_PRO_TRIAL_DAYS} days (no card). That trial
            does not unlock social. When you&apos;re ready, pick Next Level or Pantheon on Pricing.
          </p>
          <ul className="pulse-synexus-pro-promo__bullets">
            <li>Next Level: Hera, market tools, small swap fee</li>
            <li>Pantheon: everything in Next Level + members-only social</li>
            <li>Pantheon: $0 SyNexus trading fee (network fees still apply)</li>
            <li>Owner tools stay separate from paid plans</li>
          </ul>
          <div className="pulse-synexus-pro-promo__cta-wrap">
            {plan === "FREE" ? (
              <>
                <button
                  type="button"
                  className="pulse-button--pro pulse-synexus-pro-promo__cta"
                  onClick={() => navigate("/pricing")}
                >
                  View Next Level and Pantheon
                </button>
              </>
            ) : plan === "BASIC" ? (
              <>
                <p className="pulse-synexus-pro-promo__active">Next Level is active on your account.</p>
                <button
                  type="button"
                  className="pulse-button--pro pulse-synexus-pro-promo__cta"
                  onClick={() => navigate("/pricing")}
                >
                  Upgrade to Pantheon
                </button>
              </>
            ) : (
              <p className="pulse-synexus-pro-promo__active">Pantheon is active on your account.</p>
            )}
            <InviteEarnButton className="pulse-demo-button invite-earn-btn" />
          </div>
          <p className="pulse-synexus-pro-promo__disclaimer">
            Cancel anytime. No financial advice. Trade at your own risk.
          </p>
        </div>
        <p className="pulse-card__body pulse-synexus-pro-wrap__plan">Current plan: {formatPlanName(plan)}</p>
        {visibleSignals.length ? (
          <ul className="pulse-list">
            {visibleSignals.map((signal) => (
              <li key={signal.id}>
                <span>
                  {signal.title} — {signal.detail}
                </span>
                {signal.isLocked ? (
                  <strong>Included with membership</strong>
                ) : (
                  <strong>Unlocked</strong>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="pulse-card__body">Sentinels are scanning for membership signal candidates.</p>
        )}
      </div>
        </>
      ) : null}
    </div>
  );
}
