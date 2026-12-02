"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void> };

export default function PwaInstall() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!installEvent || hidden) return null;

  return (
    <aside className="fixed right-3 bottom-24 z-40 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl bg-board p-4 text-chalk shadow-xl lg:bottom-5">
      <p className="font-semibold">Install SmartLecture</p>
      <p className="mt-1 text-sm text-chalk-dim">Add the timetable app to your home screen.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn btn-signal flex-1" onClick={async () => { await installEvent.prompt(); setHidden(true); }}>
          Install app
        </button>
        <button type="button" className="btn border border-board-line text-chalk" onClick={() => setHidden(true)}>
          Not now
        </button>
      </div>
    </aside>
  );
}