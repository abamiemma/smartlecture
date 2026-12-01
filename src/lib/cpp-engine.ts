import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type CppTickResult = {
  engine: "cpp";
  reminders: number;
  followUps: number;
  escalations: number;
};

/** Locates the compiled C++17 SmartLecture binary if present on disk. */
export function findCppBinary(): string | null {
  const candidates = [
    path.join(process.cwd(), "cpp", "smartlecture_cpp"),
    path.join(process.cwd(), "cpp", "smartlecture_cpp.exe"),
    path.join(process.cwd(), "cpp", "build", "smartlecture_cpp"),
    path.join(process.cwd(), "cpp", "build", "smartlecture_cpp.exe"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** Runs `smartlecture_cpp --tick` against the shared PostgreSQL database. */
export async function runCppSchedulerTick(): Promise<CppTickResult | null> {
  const bin = findCppBinary();
  if (!bin) return null;
  const { stdout } = await execFileAsync(bin, ["--tick"], {
    env: process.env,
    timeout: 15_000,
  });
  const line = stdout.trim().split(/\r?\n/).pop() ?? "";
  const parsed = JSON.parse(line) as {
    reminders?: number;
    followUps?: number;
    escalations?: number;
  };
  return {
    engine: "cpp",
    reminders: Number(parsed.reminders ?? 0),
    followUps: Number(parsed.followUps ?? 0),
    escalations: Number(parsed.escalations ?? 0),
  };
}
