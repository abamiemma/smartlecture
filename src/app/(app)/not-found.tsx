import Link from "next/link";

/** Shown inside the signed-in shell, e.g. for a lecture that is missing or belongs to another class. */
export default function NotFound() {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      <p className="font-mono text-sm text-muted">404</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance">
        That page isn&apos;t on the timetable.
      </h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted">
        The link may be out of date, or the lecture belongs to a class you aren&apos;t part of.
      </p>
      <Link href="/dashboard" className="btn btn-primary mt-7">
        Back to today
      </Link>
    </div>
  );
}
