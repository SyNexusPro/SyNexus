import { COMMUNITY_NAV } from "../nav";
import type { CommunitySection } from "../types";
import { Icon } from "./Icon";

export function CommunityNav({
  section,
  owner,
  onNavigate,
}: {
  section: CommunitySection;
  owner: boolean;
  onNavigate: (next: CommunitySection) => void;
}) {
  return (
    <nav className="cx-nav" aria-label="Community">
      <div className="cx-nav__brand">
        <span className="cx-nav__mark" aria-hidden>
          W
        </span>{" "}
        The Wire <em>Titan</em>
        {owner ? <span className="cx-badge">Owner</span> : null}
      </div>
      {COMMUNITY_NAV.map((item) => (
        <button
          key={item.id}
          type="button"
          className={section === item.id ? "is-active" : undefined}
          aria-current={section === item.id ? "page" : undefined}
          onClick={() => onNavigate(item.id)}
        >
          <Icon>{item.icon}</Icon>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
