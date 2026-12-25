import { NavLink, useNavigate } from "react-router-dom";
import { COMMUNITY_PATH, isCommunityEnabled } from "../config/community";
import { CONNECT_WALLET_PATH } from "../config/connectWallet";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { isTradingEnabled } from "../config/trading";
import { useOpenTitanGate } from "../hooks/useOpenTitanGate";
import { useTitanShell } from "../context/TitanShellContext";
import { openTitanChat } from "../lib/openOracleLogin";

const itemClass = ({ isActive }: { isActive: boolean }) =>
  `syn-nav-item${isActive ? " is-active" : ""}`;

/** Desktop left rail — maps existing routes only. Hidden under 1025px via CSS. */
export function SynCommandNav() {
  const { closeSheet } = useTitanShell();
  const openLogin = useOpenTitanGate();
  const navigate = useNavigate();
  const trading = isTradingEnabled();
  const community = isCommunityEnabled();

  return (
    <aside className="syn-navigation syn-command-nav" aria-label="Command navigation">
      <div className="syn-command-nav__brand">
        <img className="syn-command-nav__logo" src="/synexus-brand-mark.png" alt="SyNexus" />
        <p className="syn-brand-subtitle" style={{ margin: "10px 0 0" }}>
          Powered by Titan AI
        </p>
      </div>
      <ul className="syn-command-nav__list">
        <li>
          <NavLink to="/" end className={itemClass} onClick={closeSheet}>
            Dashboard
          </NavLink>
        </li>
        <li>
          <button
            type="button"
            className="syn-nav-item"
            onClick={() => {
              closeSheet();
              openTitanChat();
            }}
          >
            Hera
          </button>
        </li>
        <li>
          <NavLink to="/academy" className={itemClass} onClick={closeSheet}>
            CrYpt Academy
          </NavLink>
        </li>
        <li>
          <NavLink to="/news" className={itemClass} onClick={closeSheet}>
            The Wire
          </NavLink>
        </li>
        {community ? (
          <li>
            <NavLink to={COMMUNITY_PATH} className={itemClass} onClick={closeSheet}>
              The Wire
            </NavLink>
          </li>
        ) : null}
        {community ? (
          <li>
            <NavLink to={`${COMMUNITY_PATH}?section=forge`} className={itemClass} onClick={closeSheet}>
              The Forge
            </NavLink>
          </li>
        ) : null}
        <li>
          <NavLink to="/markets" className={itemClass} onClick={closeSheet}>
            Markets
          </NavLink>
        </li>
        <li>
          <NavLink to={CONNECT_WALLET_PATH} className={itemClass} onClick={closeSheet}>
            Wallet
          </NavLink>
        </li>
        {trading ? (
          <li>
            <NavLink to="/trade" className={itemClass} onClick={closeSheet}>
              Trade
            </NavLink>
          </li>
        ) : null}
        <li>
          <NavLink to="/alexis" className={itemClass} onClick={closeSheet}>
            Alexis
          </NavLink>
        </li>
        <li>
          <NavLink to="/alexis/setup" className={itemClass} onClick={closeSheet}>
            Alexis Setup
          </NavLink>
        </li>
        <li>
          <NavLink to="/trading-gateway" className={itemClass} onClick={closeSheet}>
            Gateway
          </NavLink>
        </li>
        <li>
          <NavLink to="/hub" className={itemClass} onClick={closeSheet}>
            Hub
          </NavLink>
        </li>
        <li>
          <NavLink
            to={SYNEXUS_PRICING_PATH}
            className={({ isActive }) => `syn-nav-item syn-nav-item--premium${isActive ? " is-active" : ""}`}
            onClick={closeSheet}
          >
            Pantheon
          </NavLink>
        </li>
        <li>
          <button
            type="button"
            className="syn-nav-item"
            onClick={() => {
              closeSheet();
              openLogin();
            }}
          >
            Account
          </button>
        </li>
        <li>
          <NavLink to="/security" className={itemClass} onClick={closeSheet}>
            Settings
          </NavLink>
        </li>
      </ul>
      <button
        type="button"
        className="syn-command-nav__badge"
        onClick={() => {
          closeSheet();
          navigate(SYNEXUS_PRICING_PATH);
        }}
      >
        Pantheon Member
      </button>
    </aside>
  );
}
