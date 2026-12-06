import {
  cancelByOffice,
  confirmOnBehalf,
  createLectures,
  importLectures,
  reinstate,
  resolveProposal,
  runSchedulerNow,
  saveCourse,
  saveGroup,
  saveSettings,
  saveUser,
  saveVenue,
  sendAnnouncement,
  setUserActive,
  updateLecture,
  deleteCourse,
  deleteVenue,
  deleteGroup,
} from "@/app/actions/admin";
import { login, logout, register, setupInstitution } from "@/app/actions/auth";
import { changePassword, requestPasswordReset, resetPassword, resolvePasswordReset } from "@/app/actions/account";
import { confirmAvailability, markAllRead, reportUnavailable } from "@/app/actions/lecture";
import { createStudyGroup, deleteStudyGroup, joinStudyGroup, leaveStudyGroup, postStudyMessage } from "@/app/actions/study";
import type { ActionName, FormState } from "@/lib/types";

export const dynamic = "force-dynamic";

type Handler = (prev: FormState, data: FormData) => Promise<FormState>;

const HANDLERS: Record<ActionName, Handler> = {
  setupInstitution,
  login,
  logout: () => logout(),
  register,
  confirmAvailability,
  reportUnavailable,
  markAllRead: () => markAllRead(),
  createLectures,
  importLectures,
  updateLecture,
  cancelByOffice,
  reinstate,
  confirmOnBehalf,
  resolveProposal,
  saveUser,
  setUserActive,
  saveCourse,
  saveGroup,
  saveVenue,
  sendAnnouncement,
  saveSettings,
  runSchedulerNow,
  changePassword,
  requestPasswordReset,
  resolvePasswordReset,
  resetPassword,
  createStudyGroup,
  joinStudyGroup,
  leaveStudyGroup,
  postStudyMessage,
  deleteStudyGroup,
  deleteCourse,
  deleteVenue,
  deleteGroup,
};

/** Extracts the destination from a Next.js redirect() thrown by requireUser/requireRole. */
function redirectTarget(err: unknown): string | null {
  if (typeof err !== "object" || err === null || !("digest" in err)) return null;
  const digest = (err as { digest?: unknown }).digest;
  if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT;")) return null;
  const parts = digest.split(";");
  return parts.slice(2, -2).join(";") || "/";
}

export async function POST(request: Request, context: { params: Promise<{ name: string }> }) {
  if (request.headers.get("x-requested-with") !== "SmartLecture") {
    return Response.json({ error: "Invalid request." }, { status: 403 });
  }

  const { name } = await context.params;
  const handler = Object.prototype.hasOwnProperty.call(HANDLERS, name)
    ? HANDLERS[name as ActionName]
    : undefined;
  if (!handler) {
    return Response.json({ error: "Unknown action." }, { status: 404 });
  }

  let data = new FormData();
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded")) {
    try {
      data = await request.formData();
    } catch {
      return Response.json({ error: "Could not read form data." }, { status: 400 });
    }
  }

  try {
    const result = (await handler({}, data)) ?? {};
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const dest = redirectTarget(err);
    if (dest) {
      return Response.json({ redirect: dest }, { headers: { "Cache-Control": "no-store" } });
    }
    console.error(`[action:${name}] failed`, err);
    return Response.json(
      { error: "Something went wrong on our side. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
