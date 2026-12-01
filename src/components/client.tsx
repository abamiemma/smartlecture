"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type FormEvent,
  type ReactNode,
} from "react";
import type { NavItem } from "@/lib/nav";
import type { ActionName, FormState } from "@/lib/types";
import { Icon } from "./icons";

async function callAction(name: ActionName, data?: FormData): Promise<FormState> {
  try {
    const res = await fetch(`/api/actions/${name}`, {
      method: "POST",
      body: data,
      headers: { "X-Requested-With": "SmartLecture" },
      credentials: "same-origin",
      cache: "no-store",
    });
    const text = await res.text();
    try {
      const parsed = JSON.parse(text) as FormState;
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // Non-JSON error response from a proxy or server
    }
    return { error: res.ok ? undefined : "Could not complete that request. Reload and try again." };
  } catch {
    return { error: "Could not reach the server. Check your connection and try again." };
  }
}

const Pending = createContext(false);

/**
 * Form wired to /api/actions/[name]. Keeps what the user typed when the action
 * returns an error, and shows the error or success message under the fields.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: ActionName;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<FormState>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
    setPending(true);
    try {
      const res = await callAction(action, data);
      if (res.redirect) {
        if (
          action === "register" ||
          action === "setupInstitution" ||
          res.redirect === "/" ||
          res.redirect === "/dashboard"
        ) {
          window.location.assign(res.redirect);
        } else {
          router.push(res.redirect);
          router.refresh();
        }
        return;
      }
      setState(res);
      if (!res.error) {
        if (res.ok && resetOnSuccess) form.reset();
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={className}>
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      {state.error && (
        <p role="alert" className="col-span-full flex items-start gap-2 rounded-xl bg-stop-soft px-3 py-2.5 text-sm text-stop">
          <Icon name="alert" className="mt-0.5 size-4" />
          <span>{state.error}</span>
        </p>
      )}
      {state.ok && (
        <p role="status" className="col-span-full flex items-start gap-2 rounded-xl bg-ok-soft px-3 py-2.5 text-sm text-ok">
          <Icon name="check" className="mt-0.5 size-4" />
          <span>{state.ok}</span>
        </p>
      )}
    </form>
  );
}

export function SubmitButton({
  children,
  className = "btn btn-primary",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const pending = useContext(Pending);
  return (
    <button type="submit" {...rest} className={className} disabled={pending || rest.disabled} aria-busy={pending}>
      {children}
    </button>
  );
}

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function signIn(e: string, p: string) {
    if (pending) return;
    setError(undefined);
    setPending(true);
    const data = new FormData();
    data.set("email", e);
    data.set("password", p);
    try {
      const res = await callAction("login", data);
      if (res.redirect) {
        window.location.assign(res.redirect);
        return;
      }
      if (res.error) setError(res.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        signIn(email, password);
      }}
    >
      <div>
        <label className="label" htmlFor="email">
          Institution email
        </label>
        <input
          id="email"
          className="input"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div>
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-stop-soft px-3 py-2.5 text-sm text-stop">
          <Icon name="alert" className="mt-0.5 size-4" />
          <span>{error}</span>
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

export function NavLinks({ items, variant }: { items: NavItem[]; variant: "side" | "bottom" }) {
  const pathname = usePathname();
  const isActive = (item: NavItem) =>
    [item.href, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (variant === "side") {
    return (
      <ul className="grid gap-1">
        {items.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors ${
                  active ? "bg-chalk text-board" : "text-chalk-dim hover:bg-board-2 hover:text-chalk"
                }`}
              >
                <Icon name={item.icon} className="size-[18px]" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="flex overflow-x-auto px-1">
      {items.map((item) => {
        const active = isActive(item);
        return (
          // With more than five sections the bar scrolls; a part-visible item shows there is more.
          <li key={item.href} className={items.length > 5 ? "w-[21%] shrink-0" : "flex-1"}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                active ? "text-signal" : "text-chalk-dim"
              }`}
            >
              <Icon name={item.icon} className="size-5" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const UNREAD_EVENT = "sl:unread";

export function BellLink({ count }: { count: number }) {
  const [n, setN] = useState(count);
  // Adopt a fresh server count when the page re-renders, without an effect.
  const [serverCount, setServerCount] = useState(count);
  if (serverCount !== count) {
    setServerCount(count);
    setN(count);
  }
  useEffect(() => {
    const onChange = (e: Event) => setN((e as CustomEvent<number>).detail);
    window.addEventListener(UNREAD_EVENT, onChange);
    return () => window.removeEventListener(UNREAD_EVENT, onChange);
  }, []);
  return (
    <Link
      href="/notifications"
      aria-label={n > 0 ? `Alerts, ${n} unread` : "Alerts"}
      className="relative grid size-11 place-items-center rounded-xl border border-line bg-card text-ink transition-colors hover:bg-white"
    >
      <Icon name="bell" className="size-5" />
      {n > 0 && (
        <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-stop px-1 font-mono text-[11px] font-semibold text-white">
          {n > 9 ? "9+" : n}
        </span>
      )}
    </Link>
  );
}

type Latest = { id: number; title: string; body: string; lectureId: number | null };

/**
 * Keeps the open page live: polls for new alerts, refreshes server-rendered
 * status when something changes, and raises a browser notification if the tab
 * is in the background and the user has allowed them.
 */
export function LivePulse({ latestId }: { latestId: number }) {
  const router = useRouter();
  const seen = useRef(latestId);
  const [toast, setToast] = useState<Latest | null>(null);

  useEffect(() => {
    let ticks = 0;
    const poll = async () => {
      ticks += 1;
      try {
        const res = await fetch("/api/notifications/poll", { cache: "no-store" });
        if (res.status === 401) {
          router.refresh();
          return;
        }
        if (!res.ok) return;
        const data: { unread: number; latest: Latest | null } = await res.json();
        window.dispatchEvent(new CustomEvent(UNREAD_EVENT, { detail: data.unread }));
        if (data.latest && data.latest.id > seen.current) {
          seen.current = data.latest.id;
          if (document.hidden) {
            try {
              if ("Notification" in window && Notification.permission === "granted") {
                new Notification(data.latest.title, { body: data.latest.body, tag: `sl-${data.latest.id}` });
              }
            } catch {
              // Some mobile browsers only allow notifications from a service worker.
            }
          } else {
            setToast(data.latest);
          }
          router.refresh();
        } else if (ticks % 3 === 0 && !document.hidden) {
          router.refresh(); // keeps countdowns and statuses current
        }
      } catch {
        // Offline or server restarting; the next poll will catch up.
      }
    };
    const timer = setInterval(poll, 20_000);
    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 9000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-40 flex justify-end lg:bottom-6">
      {toast && (
        <div className="on-board pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl bg-board p-4 text-chalk shadow-xl">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-signal text-board">
            <Icon name="bell" className="size-4" />
          </span>
          <Link
            href={toast.lectureId ? `/lectures/${toast.lectureId}` : "/notifications"}
            onClick={() => setToast(null)}
            className="min-w-0 flex-1"
          >
            <span className="block text-sm font-semibold">{toast.title}</span>
            <span className="mt-0.5 line-clamp-2 block text-[13px] text-chalk-dim">{toast.body}</span>
          </Link>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-chalk-dim hover:bg-board-2 hover:text-chalk"
          >
            <Icon name="x" className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export function LogoutButton({ variant }: { variant: "side" | "icon" }) {
  const [pending, setPending] = useState(false);

  async function onLogout() {
    if (pending) return;
    setPending(true);
    try {
      const res = await callAction("logout");
      window.location.assign(res.redirect ?? "/");
    } finally {
      setPending(false);
    }
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={onLogout}
        disabled={pending}
        aria-label="Sign out"
        className="grid size-11 cursor-pointer place-items-center rounded-xl border border-line bg-card lg:hidden"
      >
        <Icon name="logout" className="size-5" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onLogout}
      disabled={pending}
      className="mt-3 flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-chalk-dim transition-colors hover:bg-board-2 hover:text-chalk disabled:opacity-60"
    >
      <Icon name="logout" />
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}

/** Marks the inbox as read shortly after it is opened and clears the bell badge. */
export function MarkSeen() {
  useEffect(() => {
    const t = setTimeout(() => {
      callAction("markAllRead")
        .then((res) => {
          if (!res.error) window.dispatchEvent(new CustomEvent(UNREAD_EVENT, { detail: 0 }));
        })
        .catch(() => {});
    }, 1200);
    return () => clearTimeout(t);
  }, []);
  return null;
}

const subscribeNever = () => () => {};

export function EnableAlerts() {
  // Read the browser's permission after hydration; `asked` holds the answer once the user responds.
  const initial = useSyncExternalStore(
    subscribeNever,
    () => ("Notification" in window ? Notification.permission : "unsupported"),
    () => "unknown" as const,
  );
  const [asked, setState] = useState<NotificationPermission | null>(null);
  const state = asked ?? initial;

  if (state === "unknown" || state === "unsupported") return null;
  return (
    <div className="card mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-0 text-sm">
        <p className="font-semibold">Browser alerts</p>
        <p className="text-muted">
          {state === "granted"
            ? "On. You'll get a pop-up when something changes while SmartLecture is open in a background tab."
            : state === "denied"
              ? "Blocked for this site. Allow notifications in your browser's site settings to turn them on."
              : "Get a pop-up when a lecture is confirmed, cancelled or moved while SmartLecture is open in another tab."}
        </p>
      </div>
      {state === "default" && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => Notification.requestPermission().then(setState)}
        >
          Turn on
        </button>
      )}
    </div>
  );
}
