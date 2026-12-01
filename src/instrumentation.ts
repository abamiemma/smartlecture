/**
 * Server start-up hook. Prepares the database on first run and starts the
 * reminder scheduler inside the long-lived Node.js server process.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { bootstrap } = await import("./lib/bootstrap");
  await bootstrap();
}
