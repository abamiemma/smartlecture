import Link from "next/link";
import { Logo } from "@/components/icons";

export default function NotFound() {
  return (
    <main className="on-board grid min-h-dvh place-items-center bg-board px-5 py-10 text-chalk">
      <div className="w-full max-w-md">
        <Logo onBoard />
        <p className="mt-12 font-mono text-sm text-signal">404</p>
        <h1 className="mt-3 font-display text-4xl leading-tight font-semibold tracking-tight">
          That page isn&apos;t on the timetable.
        </h1>
        <p className="mt-4 text-[17px] leading-relaxed text-chalk-dim">
          The link may be out of date, or the lecture belongs to a class you aren&apos;t part of.
        </p>
        <Link href="/dashboard" className="btn btn-signal mt-8">
          Back to today
        </Link>
      </div>
    </main>
  );
}
