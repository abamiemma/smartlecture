export type Role = "student" | "lecturer" | "admin";

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: Role;
  classGroupId: number | null;
  identifier: string | null;
  isOwner?: boolean;
};

/** Returned by every form action. */
export type FormState = { error?: string; ok?: string; redirect?: string };

export type ActionName =
  | "setupInstitution"
  | "login"
  | "logout"
  | "register"
  | "confirmAvailability"
  | "reportUnavailable"
  | "markAllRead"
  | "createLectures"
  | "importLectures"
  | "updateLecture"
  | "cancelByOffice"
  | "reinstate"
  | "confirmOnBehalf"
  | "resolveProposal"
  | "saveUser"
  | "setUserActive"
  | "saveCourse"
  | "saveGroup"
  | "saveVenue"
  | "sendAnnouncement"
  | "saveSettings"
  | "runSchedulerNow"
  | "changePassword"
  | "requestPasswordReset"
  | "resolvePasswordReset"
  | "resetPassword"
  | "createStudyGroup"
  | "joinStudyGroup"
  | "leaveStudyGroup"
  | "postStudyMessage"
  | "deleteStudyGroup"
  | "deleteCourse"
  | "deleteVenue"
  | "deleteGroup";

export const ROLE_LABEL: Record<Role, string> = {
  student: "Student",
  lecturer: "Lecturer",
  admin: "Timetable office",
};
