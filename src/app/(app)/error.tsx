"use client";

import { useEffect } from "react";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      <h1 className="font-display text-2xl font-semibold">Something went wrong on our side</h1>
      <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-muted">
        Your last action may not have been saved. Try again; if it keeps happening, tell the timetable office
        {error.digest ? ` and quote reference ${error.digest}` : ""}.
      </p>
      <button type="button" onClick={reset} className="btn btn-primary mt-6">
        Try again
      </button>
    </div>
  );
}
