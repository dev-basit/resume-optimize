"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { cx } from "@/components/resume/ui";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  /** Only highlight on this exact path, not on longer paths beneath it. */
  exact?: boolean;
  /** Shown only to admins (also enforced server-side on the page and APIs). */
  adminOnly?: boolean;
}

const NAV: NavItem[] = [
  {
    href: "/dashboard",
    label: "Generate",
    exact: true,
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10M4 18h7m9-4-4 4-2-2" />,
  },
  {
    href: "/job-history",
    label: "Job History",
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l2.5 2.5M3.05 11a9 9 0 1 1 .5 4m-.5 4v-4m0 0h4" />,
  },
  {
    href: "/follow-up",
    label: "Follow-Up",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 0 0-4-5.66V5a2 2 0 1 0-4 0v.34A6 6 0 0 0 6 11v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9"
      />
    ),
  },
  {
    href: "/stats",
    label: "Stats",
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M4 19V5m0 14h16M8 17v-5m4 5V9m4 8v-7" />,
  },
  {
    href: "/profiles",
    label: "Resume Profiles",
    adminOnly: true,
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 8.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM4.5 19.5a7.5 7.5 0 0 1 15 0" />,
  },
  {
    href: "/pdf-layouts",
    label: "PDF Layouts",
    adminOnly: true,
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm7 0v5h5M9 14h6M9 17.5h4" />,
  },
  {
    href: "/prompts",
    label: "Prompts",
    adminOnly: true,
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 9h8M8 13h5m-7 7 3-3h9a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2" />
    ),
  },
  {
    href: "/engineering-domains",
    label: "Engineering Domains",
    adminOnly: true,
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM14 15h6v6h-6z" />,
  },
  {
    href: "/admin",
    label: "Users",
    adminOnly: true,
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M12 3 5 6v5c0 4.4 3 7.4 7 9 4-1.6 7-4.6 7-9V6l-7-3Zm-2 8.5 1.5 1.5 3-3" />,
  },
  {
    href: "/settings",
    label: "Settings",
    adminOnly: true,
    icon: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.3 3.2a1 1 0 0 1 1-.84h1.4a1 1 0 0 1 1 .84l.22 1.4a7 7 0 0 1 1.5.86l1.32-.52a1 1 0 0 1 1.23.44l.7 1.2a1 1 0 0 1-.23 1.28l-1.1.88a7 7 0 0 1 0 1.74l1.1.88a1 1 0 0 1 .23 1.28l-.7 1.2a1 1 0 0 1-1.23.44l-1.32-.52a7 7 0 0 1-1.5.86l-.22 1.4a1 1 0 0 1-1 .84h-1.4a1 1 0 0 1-1-.84l-.22-1.4a7 7 0 0 1-1.5-.86l-1.32.52a1 1 0 0 1-1.23-.44l-.7-1.2a1 1 0 0 1 .23-1.28l1.1-.88a7 7 0 0 1 0-1.74l-1.1-.88a1 1 0 0 1-.23-1.28l.7-1.2a1 1 0 0 1 1.23-.44l1.32.52a7 7 0 0 1 1.5-.86l.22-1.4Z" />
        <circle cx="12" cy="12" r="2.6" />
      </>
    ),
  },
];

const COLLAPSED_KEY = "sidebar:collapsed";
const COLLAPSED_EVENT = "sidebar:collapsed-change";

function subscribeCollapsed(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(COLLAPSED_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(COLLAPSED_EVENT, onChange);
  };
}

/** Collapsed by default (first visit); a saved choice wins. */
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // storage unavailable: preference won't persist
  }
  window.dispatchEvent(new Event(COLLAPSED_EVENT));
}

/** While collapsed, labels are hidden and fade in when the sidebar is hovered or focused. */
const COLLAPSED_LABEL =
  "opacity-0 transition-opacity duration-150 group-hover/sidebar:opacity-100 group-has-[:focus-visible]/sidebar:opacity-100";

function isActive(pathname: string, href: string, exact: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** Pushpin: solid/upright when the sidebar is pinned open, outline/tilted when not. */
function PinIcon({ pinned }: { pinned: boolean }) {
  return (
    <svg
      className={cx("size-5 transition-transform", !pinned && "rotate-45")}
      viewBox="0 0 24 24"
      fill={pinned ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 17v4M9 3h6l-.6 4.2a3 3 0 0 0 1.1 2.9l.9.7a2 2 0 0 1 .8 1.6V14H7v-1.6a2 2 0 0 1 .8-1.6l.9-.7a3 3 0 0 0 1.1-2.9L9 3Z" />
    </svg>
  );
}

function NavLinks({
  pathname,
  onNavigate,
  collapsed = false,
  isAdmin,
}: {
  pathname: string;
  onNavigate?: () => void;
  collapsed?: boolean;
  isAdmin: boolean;
}) {
  // Admin-only items appear only once the role is known to be admin.
  const items = NAV.filter((item) => !item.adminOnly || isAdmin);
  return (
    <nav aria-label="Main" className="space-y-1">
      {items.map((item) => {
        const active = isActive(pathname, item.href, Boolean(item.exact));
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition",
              active
                ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
            )}
          >
            <svg className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
              {item.icon}
            </svg>
            <span className={collapsed ? COLLAPSED_LABEL : undefined}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 whitespace-nowrap">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
        <svg className="size-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4" />
        </svg>
      </span>
      <span className={cx("text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50", collapsed && COLLAPSED_LABEL)}>
        Resume Optimizer
      </span>
    </Link>
  );
}

function Logout({ collapsed = false, username }: { collapsed?: boolean; username: string | null }) {
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Navigate to login regardless of the network result.
    }
    window.location.href = "/login";
  }
  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      title={username ? `Log out (${username})` : "Log out"}
      className="flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-60 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
    >
      <svg className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12H3m0 0 4-4m-4 4 4 4M12 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5" />
      </svg>
      <span className={collapsed ? COLLAPSED_LABEL : undefined}>
        {busy ? "Logging out…" : username ? `Log out · ${username}` : "Log out"}
      </span>
    </button>
  );
}

/** Reads the signed-in profile (username + role); redirects to /login if the session is invalid. */
function useMe(): { username: string | null; role: string | null } {
  const [me, setMe] = useState<{ username: string | null; role: string | null }>({ username: null, role: null });
  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => {
        if (response.status === 401) {
          window.location.href = "/login";
          return null;
        }
        return response.ok ? response.json() : null;
      })
      .then((data) => {
        if (active && data?.profile) setMe({ username: data.profile.username ?? null, role: data.profile.role ?? null });
      })
      .catch(() => {
        // Leave blank; data access stays protected server-side.
      });
    return () => {
      active = false;
    };
  }, []);
  return me;
}

/**
 * Large screens: a persistent sidebar that can be collapsed to icons (the choice
 * is remembered). While collapsed it expands over the page on hover or keyboard
 * focus and collapses again when the pointer leaves.
 * Small screens: a top bar with a slide-over menu.
 */
export function Sidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => true);
  const { username, role } = useMe();
  const isAdmin = role === "admin";

  return (
    <>
      {/* Reserves the sidebar's width in the layout; the panel inside can grow over the page. */}
      <aside
        data-sidebar={collapsed ? "collapsed" : "expanded"}
        className={cx(
          "sticky top-0 z-30 hidden h-screen shrink-0 transition-[width] duration-200 lg:block",
          collapsed ? "w-16" : "w-56",
        )}
      >
        <div
          className={cx(
            "group/sidebar absolute inset-y-0 left-0 flex flex-col overflow-hidden border-r border-zinc-200 bg-white px-2 py-4 transition-[width,box-shadow] duration-200 dark:border-zinc-800 dark:bg-zinc-950",
            // Expand on hover, or on keyboard focus (not mouse clicks, so it collapses when the pointer leaves).
            collapsed ? "w-16 hover:w-56 hover:shadow-xl has-[:focus-visible]:w-56 has-[:focus-visible]:shadow-xl" : "w-56",
          )}
        >
          <div className="flex items-center justify-between gap-2 px-2 pb-5">
            <Brand collapsed={collapsed} />
            {/* Pin keeps the sidebar expanded; unpinning collapses it to icons (expands on hover). */}
            <button
              type="button"
              onClick={() => writeCollapsed(!collapsed)}
              aria-label={collapsed ? "Pin sidebar open" : "Unpin sidebar"}
              aria-pressed={!collapsed}
              title={collapsed ? "Pin sidebar open" : "Unpin sidebar"}
              className={cx(
                "shrink-0 rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
                collapsed && COLLAPSED_LABEL,
              )}
            >
              <PinIcon pinned={!collapsed} />
            </button>
          </div>
          <NavLinks pathname={pathname} collapsed={collapsed} isAdmin={isAdmin} />

          <div className="mt-auto space-y-1 border-t border-zinc-200 pt-2 dark:border-zinc-800">
            <ThemeToggle collapsed={collapsed} labelClassName={COLLAPSED_LABEL} />
            <Logout collapsed={collapsed} username={username} />
          </div>
        </div>
      </aside>

      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-950/90">
        <Brand />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          aria-expanded={open}
          className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-zinc-950/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 bg-white px-3 py-4 shadow-xl dark:bg-zinc-950">
            <div className="flex items-center justify-between px-2 pb-5">
              <Brand />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <svg className="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                  <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                </svg>
              </button>
            </div>
            <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} isAdmin={isAdmin} />
            <div className="mt-4 space-y-1 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <ThemeToggle />
              <Logout username={username} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-zinc-500 dark:text-zinc-400">{description}</p> : null}
      </div>
      {actions}
    </header>
  );
}
