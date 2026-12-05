"use client";

import { useEffect, useState } from "react";
import { SectionTitle } from "@/components/ui";

function keyToBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function pushApi(method: "POST" | "DELETE", body: unknown) {
  const res = await fetch("/api/push", {
    method,
    headers: { "Content-Type": "application/json", "X-Requested-With": "SmartLecture" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  return res.ok;
}

export default function PushAccountSection() {
  const [supported, setSupported] = useState(true);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setSupported(false);
      return;
    }
    setPermission(Notification.permission);
    fetch("/api/push", { cache: "no-store" })
      .then((r) => r.json() as Promise<{ signedIn: boolean; publicKey: string | null }>)
      .then((info) => {
        setPublicKey(info.publicKey);
        if (!info.signedIn || !info.publicKey) setSupported(false);
      })
      .catch(() => setSupported(false));
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(!!sub))
      .catch(() => {});
  }, []);

  async function turnOn() {
    if (!publicKey) return;
    setBusy(true);
    setMessage(undefined);
    try {
      if (Notification.permission !== "granted") {
        const granted = await Notification.requestPermission();
        setPermission(granted);
        if (granted !== "granted") {
          setMessage("Notifications are blocked. Allow them in your browser or phone settings for this site, then press Turn on again.");
          return;
        }
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(publicKey),
      });
      if (!(await pushApi("POST", sub.toJSON()))) {
        setMessage("Could not save this device. Please try again.");
        return;
      }
      setSubscribed(true);
      setMessage("Alerts are on for this device. You'll get lecture reminders even when the app is closed.");
    } catch {
      setMessage("This browser could not turn on notifications. Try installing the app first.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setMessage(undefined);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await pushApi("DELETE", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setMessage("Alerts are off for this device. In-app Alerts still work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-10">
      <SectionTitle>Phone alerts</SectionTitle>
      <div className="card p-5">
        {!supported ? (
          <p className="text-sm leading-relaxed text-muted">
            This browser doesn&apos;t support phone notifications. Use the installed app on Android, or iOS 16.4+ on
            iPhone with the app added to your Home Screen.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{subscribed ? "Alerts on" : "Alerts off"}</p>
                <p className="mt-1 text-sm leading-snug text-muted">
                  {subscribed
                    ? "This device gets reminders, confirmations and changes, even when SmartLecture is closed."
                    : "Turn on to get lecture alerts on this phone or computer."}
                </p>
              </div>
              <button
                type="button"
                className={`btn ${subscribed ? "btn-ghost" : "btn-primary"} min-w-36`}
                onClick={subscribed ? turnOff : turnOn}
                disabled={busy || !publicKey}
                aria-busy={busy}
              >
                {busy ? "Working..." : subscribed ? "Turn off" : "Turn on"}
              </button>
            </div>
            {permission === "denied" && (
              <p className="mt-3 rounded-xl bg-wait-soft px-3 py-2.5 text-sm text-wait">
                Notifications are blocked for SmartLecture. Allow them in your browser or phone settings, then reload
                this page and press Turn on.
              </p>
            )}
            {message && <p className="mt-3 text-sm text-muted">{message}</p>}
            <p className="mt-3 text-[13px] leading-snug text-muted">
              Each device needs its own switch. Tapping a notification opens SmartLecture.
            </p>
          </>
        )}
      </div>
    </section>
  );
}