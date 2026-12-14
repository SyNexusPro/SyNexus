import { Link } from "react-router-dom";
import { AppScreenshotGallery } from "../components/AppScreenshotGallery";
import { TitanAiBrandSignature } from "../components/TitanAiBrandSignature";
import { HOW_SYNEXUS_WORKS, SYN_COIN_ROADMAP } from "../config/site";
import { SYN_MINT, SYN_PUMPFUN_URL, SYN_SYMBOL } from "../config/synToken";

export function About() {
  return (
    <div className="page about-page">
      <section className="about-page__hero marketing-panel">
        <p className="about-page__eyebrow">About SyNexus</p>
        <h1 className="about-page__title">Safer Solana trading starts with intelligence, not hype.</h1>
        <p className="about-page__lede">
          SyNexus is an AI-powered command center for Solana traders — built to surface scams, whale moves, and
          momentum shifts before you connect a wallet. We are non-custodial: you keep your keys; we deliver the
          read.
        </p>
      </section>

      <section className="about-page__section marketing-panel">
        <h2>Our mission</h2>
        <p>
          Retail traders on Solana move faster than most tools can warn them. Rugs, thin liquidity, and whale
          exits often hit before a chart update. SyNexus exists to close that gap: combine Sentinel automation,
          community reports, and Titan AI into one feed so you can scan first and execute when you are
          ready — always on your own terms.
        </p>
        <p>
          We are not a broker, exchange, or custodian. SyNexus organizes data, risk heuristics, and third-party
          swap shortcuts. Nothing we show is a recommendation to buy or sell any asset.
        </p>
      </section>

      <section className="about-page__section marketing-panel">
        <h2>How SyNexus works</h2>
        <ol className="about-page__steps">
          {HOW_SYNEXUS_WORKS.map((step) => (
            <li key={step.step}>
              <span className="about-page__step-num">{step.step}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <Link className="about-page__link" to="/trust">
          Security, privacy, and supported wallets →
        </Link>
      </section>

      <section className="about-page__section marketing-panel">
        <TitanAiBrandSignature size="panel" className="about-page__titan-brand" />
        <h2>Titan AI</h2>
        <p>
          Titan AI powers SyNexus with the brand promise Intelligence Beyond Limits. Hera is the member-facing
          intelligence; Titan is her reasoning path. You can personalize Hera&apos;s display name; the five
          Sentinels keep their fixed names. Together they synthesize Sentinel intel, token metadata, and market
          context into briefings you can read or hear. Ask about a coin, request a risk summary, or get a
          plain-language explanation of why a token flagged Warning or Danger.
        </p>
        <p>
          Titan AI briefings are informational only. They can be incomplete, delayed, or wrong. Always verify
          mint addresses and on-chain data before trading.
        </p>
      </section>

      <section className="about-page__section marketing-panel">
        <h2>The SyNexus Sentinels</h2>
        <p>
          Five Sentinel lanes — <strong>Aegis</strong>, <strong>Pulse</strong>, <strong>Leviathan</strong>,{" "}
          <strong>Cipher</strong>, and <strong>Helix</strong> — run parallel scans on every tracked token:
        </p>
        <ul className="about-page__bullets">
          <li>
            <strong>Aegis</strong> — security &amp; privacy: scams, rugs, contracts, liquidity integrity, and
            operator-safe accounts (no custody, verified sign-in)
          </li>
          <li>
            <strong>Pulse</strong> — volume, momentum, and volatility spikes
          </li>
          <li>
            <strong>Leviathan</strong> — whale concentration and large-wallet flows
          </li>
          <li>
            <strong>Cipher</strong> — pattern matching, naming traps, and swarm reports
          </li>
          <li>
            <strong>Helix</strong> — wallet &amp; key security: phishing/claim bait in names, scan-before-sign,
            never paste a seed
          </li>
        </ul>
        <p>
          Sentinels feed the risk score, alert cards on Pulse, and Titan directives. SyNexusPro
          subscribers get faster refresh and deeper precision on these surfaces.
        </p>
      </section>

      <section id="syn-roadmap" className="about-page__section marketing-panel about-page__section--roadmap">
        <h2>Syn coin roadmap</h2>
        <p className="about-page__roadmap-note">
          ${SYN_SYMBOL} is live on pump.fun. Tokenomics, treasury routing, and legal availability for other
          jurisdictions will be updated as the ecosystem matures. Nothing here is an offer of securities.
          Mint:{" "}
          <a href={SYN_PUMPFUN_URL} target="_blank" rel="noopener noreferrer">
            <code>{SYN_MINT}</code>
          </a>
        </p>
        <div className="about-page__roadmap">
          {SYN_COIN_ROADMAP.map((phase) => (
            <article key={phase.phase} className="about-page__roadmap-card">
              <header>
                <h3>{phase.phase}</h3>
                <span className="about-page__roadmap-status">{phase.status}</span>
              </header>
              <ul>
                {phase.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <Link className="about-page__link" to="/liquidity-treasury">
          SyNexus Coin Liquidity Treasury →
        </Link>
      </section>

      <section className="about-page__section marketing-panel">
        <h2>See it in action</h2>
        <p>Core surfaces traders use every session — token scanner, whale tracker, risk score, alerts, and AI.</p>
        <AppScreenshotGallery showPlayHint />
      </section>

      <p className="about-page__back">
        <Link to="/">← Back to feed</Link>
        {" · "}
        <Link to="/contact">Contact &amp; FAQ</Link>
      </p>
    </div>
  );
}
