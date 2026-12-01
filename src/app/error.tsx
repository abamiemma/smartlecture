"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "@/components/icons";

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="on-board grid min-h-dvh place-items-center bg-board px-5 py-10 text-chalk">
      <div className="w-full max-w-md">
        <Logo onBoard />
        <h1 className="mt-10 font-display text-3xl leading-tight font-semibold tracking-tight">
          Something went wrong on our side
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-chalk-dim">
          Please try again. If this keeps happening, reload the page or tell the timetable office
          {error.digest ? ` (ref ${error.digest})` : ""}.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <button type="button" onClick={reset} className="btn btn-signal">
            Try again
          </button>
          <Link
            href="/"
            className="btn border border-board-line bg-board-2 text-chalk hover:bg-board"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
