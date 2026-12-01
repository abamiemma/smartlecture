export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse">
      <div className="h-3 w-32 rounded bg-line" />
      <div className="mt-3 h-9 w-72 max-w-full rounded-lg bg-line" />
      <div className="mt-8 h-56 rounded-3xl bg-line/70" />
      <div className="mt-8 grid gap-3">
        <div className="h-20 rounded-2xl bg-line/60" />
        <div className="h-20 rounded-2xl bg-line/60" />
        <div className="h-20 rounded-2xl bg-line/60" />
      </div>
    </div>
  );
}
