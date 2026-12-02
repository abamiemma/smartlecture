"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";

const DISMISS_KEY = "sl-push-dismissed";

type PushStatus = "loading" | "unsupported" | "unconfigured" | "blocked" | "off" | "on";

type PushApiResponse = {
  ok?: boolean;
  signedIn?: boolean;
  publicKey?: string | null;
  deviceCount?: number;
  sent?: number;
  error?: string;
};

function keyToBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function callPush(method: "GET" | "POST" | "DELETE", body?: unknown): Promise<PushApiResponse | null> {
  try {
    const res = await fetch("/api/push", {
      method,
      headers:
        method === "GET"
          ? undefined
          : { "Content-Type": "application/json", "X-Requested-With": "SmartLecture" },
      credentials: "same-origin",
      cache: "no-store",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return (await res.json()) as PushApiResponse;
  } catch {
    return null;
  }
}

async function getReadyRegistration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  }
  return navigator.serviceWorker.ready;
}

export default function PushSettingsCard() {
  const [status, setStatus] = useState<PushStatus>("loading");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [deviceCount, setDeviceCount] = useState(0);
  const [busy, setBusy] = useState<"toggle" | "test" | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function inspect() {
      const info = await callPush("GET");
      if (cancelled) return;

      const count = info?.deviceCount ?? 0;
      setDeviceCount(count);

      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setStatus("unsupported");
        return;
      }
      if (!info?.publicKey) {
        setStatus("unconfigured");
        return;
      }
      setPublicKey(info.publicKey);

      if (Notification.permission === "denied") {
        setStatus("blocked");
        return;
      }

      try {
        const reg = await getReadyRegistration();
        const sub = await reg.pushManager.getSubscription();
        if (cancelled) return;
        if (sub) {
          const synced = await callPush("POST", sub.toJSON());
          if (!cancelled && typeof synced?.deviceCount === "number") setDeviceCount(synced.deviceCount);
          if (!cancelled) setStatus("on");
        } else {
          setStatus("off");
        }
      } catch {
        if (!cancelled) setStatus("unsupported");
      }
    }

    void inspect();
    return () => {
      cancelled = true;
    };
  }, []);

  async function turnOn() {
    if (!publicKey || busy) return;
    setBusy("toggle");
    setNotice(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        setStatus("blocked");
        setNotice({
          kind: "error",
          text: "Notifications are blocked by your browser or phone settings. Allow them for SmartLecture, then reload this page.",
        });
        return;
      }
      if (permission !== "granted") {
        setNotice({ kind: "error", text: "Notification permission was not granted." });
        return;
      }

      const reg = await getReadyRegistration();
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyToBytes(publicKey),
        }));

      const saved = await callPush("POST", sub.toJSON());
      if (!saved?.ok) {
        setNotice({ kind: "error", text: saved?.error ?? "Could not save this device. Please try again." });
        return;
      }

      localStorage.removeItem(DISMISS_KEY);
      if (typeof saved.deviceCount === "number") setDeviceCount(saved.deviceCount);
      setStatus("on");
      window.dispatchEvent(new Event("sl:push-changed"));

      const test = await callPush("POST", { test: true });
      setNotice({
        kind: "ok",
        text:
          test?.ok && (test.sent ?? 0) > 0
            ? "Notifications are on for this device. A test alert has been sent."
            : "Notifications are on for this device.",
      });
    } catch {
      setNotice({
        kind: "error",
        text: "This browser could not subscribe to push notifications. Try installing SmartLecture to your home screen first.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function turnOff() {
    if (busy) return;
    setBusy("toggle");
    setNotice(null);
    try {
      const reg = await getReadyRegistration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        const res = await callPush("DELETE", { endpoint });
        if (typeof res?.deviceCount === "number") setDeviceCount(res.deviceCount);
      }
      localStorage.setItem(DISMISS_KEY, "1");
      setStatus("off");
      window.dispatchEvent(new Event("sl:push-changed"));
      setNotice({
        kind: "ok",
        text: "Phone notifications turned off on this device. You will still see all alerts inside the app.",
      });
    } catch {
      setNotice({ kind: "error", text: "Could not turn off notifications on this device. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    if (busy) return;
    setBusy("test");
    setNotice(null);
    try {
      const res = await callPush("POST", { test: true });
      if (typeof res?.deviceCount === "number") setDeviceCount(res.deviceCount);
      if (res?.ok && (res.sent ?? 0) > 0) {
        setNotice({ kind: "ok", text: "Test alert sent. Check your phone or desktop notifications." });
      } else {
        setNotice({
          kind: "error",
          text: "No device received the test alert. Try turning notifications off and back on.",
        });
      }
    } finally {
      setBusy(null);
    }
  }

  const badge =
    status === "on"
      ? { label: "On on this device", tone: "bg-ok-soft text-ok", icon: "check" as const }
      : status === "blocked"
        ? { label: "Blocked in browser", tone: "bg-stop-soft text-stop", icon: "alert" as const }
        : status === "unsupported"
          ? { label: "Not available here", tone: "bg-idle-soft text-idle", icon: "alert" as const }
          : status === "unconfigured"
            ? { label: "Server not set up", tone: "bg-wait-soft text-wait", icon: "alert" as const }
            : status === "loading"
              ? { label: "Checking...", tone: "bg-idle-soft text-idle", icon: "clock" as const }
              : { label: "Off on this device", tone: "bg-idle-soft text-idle", icon: "bell" as const };

  return (
    <div className="card grid gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">Push notifications on this device</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Receive 30-minute lecture reminders, lecturer confirmations, cancellations and venue changes on your
            device, even when SmartLecture is closed.
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${badge.tone}`}>
          <Icon name={badge.icon} className="size-3.5" />
          {badge.label}
        </span>
      </div>

      {status === "on" && (
        <p className="text-[13px] text-muted">
          {deviceCount <= 1
            ? "1 device is currently subscribed for your account."
            : `${deviceCount} devices are currently subscribed for your account.`}
        </p>
      )}

      {status === "blocked" && (
        <p className="rounded-xl bg-stop-soft px-3 py-2.5 text-sm leading-snug text-stop">
          Notifications are currently blocked for this site. Open your browser or phone site settings for SmartLecture,
          set Notifications to <strong>Allow</strong>, then reload this page.
        </p>
      )}

      {status === "unsupported" && (
        <p className="rounded-xl bg-idle-soft px-3 py-2.5 text-sm leading-snug text-idle">
          This browser cannot receive background push alerts. On iPhone or iPad (iOS 16.4+), tap <strong>Share</strong>{" "}
          then <strong>Add to Home Screen</strong> and open SmartLecture from the Home Screen icon. On Android or
          desktop, use Chrome or Edge.
        </p>
      )}

      {status === "unconfigured" && (
        <p className="rounded-xl bg-wait-soft px-3 py-2.5 text-sm leading-snug text-wait">
          Push keys are not configured on this server yet. In-app alerts still work normally.
        </p>
      )}

      {(status === "off" || status === "on") && (
        <div className="flex flex-wrap items-center gap-2">
          {status === "off" ? (
            <button
              type="button"
              onClick={turnOn}
              disabled={busy !== null}
              aria-busy={busy === "toggle"}
              className="btn btn-primary"
            >
              <Icon name="bell" />
              {busy === "toggle" ? "Turning on..." : "Turn on notifications"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={sendTest}
                disabled={busy !== null}
                aria-busy={busy === "test"}
                className="btn btn-ghost btn-sm"
              >
                <Icon name="bell" />
                {busy === "test" ? "Sending..." : "Send test alert"}
              </button>
              <button
                type="button"
                onClick={turnOff}
                disabled={busy !== null}
                aria-busy={busy === "toggle"}
                className="btn btn-ghost btn-sm text-stop"
              >
                {busy === "toggle" ? "Turning off..." : "Turn off on this device"}
              </button>
            </>
          )}
        </div>
      )}

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${
            notice.kind === "error" ? "bg-stop-soft text-stop" : "bg-ok-soft text-ok"
          }`}
        >
          <Icon name={notice.kind === "error" ? "alert" : "check"} className="mt-0.5 size-4" />
          <span>{notice.text}</span>
        </p>
      )}
    </div>
  );
}