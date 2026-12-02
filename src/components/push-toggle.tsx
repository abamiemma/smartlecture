"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const DISMISS_KEY = "sl-push-dismissed";

function keyToBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function send(method: "POST" | "DELETE", body: unknown) {
  const res = await fetch("/api/push", {
    method,
    headers: { "Content-Type": "application/json", "X-Requested-With": "SmartLecture" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  return res.ok;
}

export default function PushToggle() {
  const pathname = usePathname();
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    const onChanged = () => setShow(false);
    window.addEventListener("sl:push-changed", onChanged);
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
      if (Notification.permission === "denied") return;
      const info = await fetch("/api/push", { cache: "no-store" })
        .then((r) => r.json() as Promise<{ signedIn: boolean; publicKey: string | null }>)
        .catch(() => null);
      if (!info?.signedIn || !info.publicKey || cancelled) return;
      setPublicKey(info.publicKey);
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await send("POST", existing.toJSON());
        return;
      }
      if (!cancelled && localStorage.getItem(DISMISS_KEY) !== "1") setShow(true);
    })();
    return () => {
      cancelled = true;
      window.removeEventListener("sl:push-changed", onChanged);
    };
  }, []);

  if (!show || !publicKey || pathname === "/account") return null;

  async function enable() {
    if (!publicKey) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Notifications are blocked. You can allow them later in your phone or browser settings.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
      if (!(await send("POST", sub.toJSON()))) {
        setMessage("Could not save this device. Please try again.");
        return;
      }
      await send("POST", { test: true });
      setShow(false);
    } catch {
      setMessage("This browser could not turn on notifications. Try installing the app first.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="fixed left-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-board-line bg-board p-4 text-chalk shadow-xl sm:left-5 sm:bottom-5">
      <p className="font-semibold">Turn on lecture alerts</p>
      <p className="mt-1 text-sm leading-snug text-chalk-dim">
        Get reminders, confirmations and cancellations on your phone, even when SmartLecture is closed.
      </p>
      {message && <p className="mt-2 text-sm text-signal">{message}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn btn-signal flex-1" onClick={enable} disabled={busy} aria-busy={busy}>
          {busy ? "Turning on..." : "Allow notifications"}
        </button>
        <button
          type="button"
          className="btn border border-board-line text-chalk"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, "1");
            setShow(false);
          }}
        >
          Not now
        </button>
      </div>
    </aside>
  );
}