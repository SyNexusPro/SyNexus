import type { ReactNode } from "react";
import { THE_WIRE_NAME } from "../config/community";
import type { CommunitySection } from "./types";

export const COMMUNITY_NAV: { id: CommunitySection; label: string; icon: ReactNode }[] = [
  { id: "home", label: THE_WIRE_NAME, icon: <path d="M3 11l9-7 9 7v9h-6v-6H9v6H3v-9z" /> },
  { id: "explore", label: "Explore", icon: <path d="M11 4a7 7 0 100 14 7 7 0 000-14zm9 16l-4-4" /> },
  {
    id: "following",
    label: "Following",
    icon: <path d="M16 11a3 3 0 100-6 3 3 0 000 6zM8 11a3 3 0 100-6 3 3 0 000 6zm0 2c-3 0-6 1.5-6 4.5V19h8v-1.5C10 14.5 9 13 8 13zm8 0c-.4 0-.8 0-1.2.1 1.6.9 2.7 2.4 2.7 4.4V19h5v-1.5c0-3-3-4.5-6.5-4.5z" />,
  },
  {
    id: "communities",
    label: "Communities",
    icon: (
      <path d="M9 11a3 3 0 100-6 3 3 0 000 6zm7 0a2.5 2.5 0 100-5M3 19c0-3 3-5 6-5s6 2 6 5m1-5c2.5 0 5 1.5 5 4.5" />
    ),
  },
  {
    id: "notifications",
    label: "Notifications",
    icon: <path d="M12 3a6 6 0 016 6v3.5l1.5 2.5H4.5L6 12.5V9a6 6 0 016-6zm-2 15a2 2 0 004 0" />,
  },
  { id: "messages", label: "Messages", icon: <path d="M4 5h16v11H9l-5 4V5z" /> },
  { id: "bookmarks", label: "Bookmarks", icon: <path d="M6 3h12v18l-6-4-6 4V3z" /> },
  { id: "markets", label: "Market Insights", icon: <path d="M4 19V9m6 10V5m6 14v-7m4 7H2" /> },
  {
    id: "forge",
    label: "The Forge",
    icon: <path d="M12 3l3 6h6l-4.5 4 1.5 7L12 16l-6 4 1.5-7L3 9h6l3-6z" />,
  },
  {
    id: "lens",
    label: "Titan Lens",
    icon: <path d="M4 8h4l2-3h4l2 3h4v11H4V8zm8 3a4 4 0 100 8 4 4 0 000-8z" />,
  },
  {
    id: "learn",
    label: "Learning Hub",
    icon: <path d="M2 9l10-5 10 5-10 5L2 9zm4 2.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5" />,
  },
  {
    id: "profile",
    label: "Profile",
    icon: <path d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9c0-4 3-6 7-6s7 2 7 6" />,
  },
];
