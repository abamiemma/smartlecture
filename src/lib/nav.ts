import type { IconName } from "@/components/icons";
import type { Role } from "./types";

export type NavItem = { href: string; label: string; icon: IconName; also?: string[] };

const timetable: NavItem = {
  href: "/timetable",
  label: "Timetable",
  icon: "calendar",
  also: ["/lectures", "/admin/lectures"],
};

const account: NavItem = { href: "/account", label: "Account", icon: "user" };

export const NAV: Record<Role, NavItem[]> = {
  student: [
    { href: "/dashboard", label: "Today", icon: "home" },
    timetable,
    { href: "/notifications", label: "Alerts", icon: "bell" },
    { href: "/history", label: "Changes", icon: "history" },
    account,
  ],
  lecturer: [
    { href: "/dashboard", label: "My lectures", icon: "home" },
    timetable,
    { href: "/notifications", label: "Alerts", icon: "bell" },
    { href: "/history", label: "History", icon: "history" },
    account,
  ],
  admin: [
    { href: "/dashboard", label: "Overview", icon: "home" },
    timetable,
    { href: "/admin/people", label: "People", icon: "users" },
    { href: "/admin/catalogue", label: "Catalogue", icon: "book" },
    { href: "/admin/announcements", label: "Announce", icon: "megaphone" },
    { href: "/admin/reports", label: "Reports", icon: "chart" },
    { href: "/history", label: "Change log", icon: "history" },
    { href: "/admin/settings", label: "Settings", icon: "sliders" },
    account,
  ],
};