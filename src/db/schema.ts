import { boolean, index, integer, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("user_role", ["student", "lecturer", "admin"]);

export const lectureStatusEnum = pgEnum("lecture_status", [
  "scheduled", // on the timetable, reminder not yet due
  "awaiting", // reminder sent, lecturer has not responded
  "confirmed",
  "cancelled",
  "rescheduled",
  "venue_changed",
]);

export const proposalStatusEnum = pgEnum("proposal_status", ["none", "pending", "approved", "declined"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const classGroups = pgTable("class_groups", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  programme: text("programme").notNull().default(""),
});

export const venues = pgTable("venues", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  location: text("location").notNull().default(""),
  capacity: integer("capacity"),
});

export const courses = pgTable("courses", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull(),
  // Students belong to one class group; lectures are scheduled for a class group.
  classGroupId: integer("class_group_id").references(() => classGroups.id),
  identifier: text("identifier"), // student or staff number
  active: boolean("active").notNull().default(true),
  isOwner: boolean("is_owner").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const lectures = pgTable(
  "lectures",
  {
    id: serial("id").primaryKey(),
    courseId: integer("course_id")
      .notNull()
      .references(() => courses.id),
    lecturerId: integer("lecturer_id")
      .notNull()
      .references(() => users.id),
    classGroupId: integer("class_group_id")
      .notNull()
      .references(() => classGroups.id),
    venueId: integer("venue_id")
      .notNull()
      .references(() => venues.id),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at").notNull(),
    status: lectureStatusEnum("status").notNull().default("scheduled"),
    statusReason: text("status_reason"),
  onlineUrl: text("online_url"),
    lecturerConfirmedAt: ts("lecturer_confirmed_at"),
    // Scheduler bookkeeping. Each column is claimed once, so a reminder is never sent twice.
    reminderSentAt: ts("reminder_sent_at"),
    followUpSentAt: ts("follow_up_sent_at"),
    escalatedAt: ts("escalated_at"),
    // Change tracking shown to students ("moved fromâ€¦", "was inâ€¦").
    originalStartsAt: ts("original_starts_at"),
    previousVenueId: integer("previous_venue_id").references(() => venues.id),
    // A lecturer who cannot attend may suggest another time for the office to approve.
    proposedStartsAt: ts("proposed_starts_at"),
    proposalStatus: proposalStatusEnum("proposal_status").notNull().default("none"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("lectures_starts_idx").on(t.startsAt),
    index("lectures_group_idx").on(t.classGroupId, t.startsAt),
    index("lectures_lecturer_idx").on(t.lecturerId, t.startsAt),
  ],
);

/** Audit trail: every reminder, response and change to a lecture. actorId is null for the scheduler. */
export const lectureEvents = pgTable(
  "lecture_events",
  {
    id: serial("id").primaryKey(),
    lectureId: integer("lecture_id")
      .notNull()
      .references(() => lectures.id, { onDelete: "cascade" }),
    actorId: integer("actor_id").references(() => users.id, { onDelete: "set null" }),
    type: text("type").notNull(),
    summary: text("summary").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("lecture_events_lecture_idx").on(t.lectureId)],
);

/** One row per recipient: this is both the in-app inbox and the delivery log. */
export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lectureId: integer("lecture_id").references(() => lectures.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    readAt: ts("read_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.id)],
);

export const announcements = pgTable("announcements", {
  id: serial("id").primaryKey(),
  authorId: integer("author_id").references(() => users.id, { onDelete: "set null" }),
  audience: text("audience").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  recipientCount: integer("recipient_count").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Single-row table (id = 1) holding the institution's configured rules. */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey(),
  institutionName: text("institution_name").notNull().default("SmartLecture"),
  departmentName: text("department_name").notNull().default(""),
  timezone: text("timezone").notNull().default("UTC"),
  reminderLeadMinutes: integer("reminder_lead_minutes").notNull().default(30),
  followUpAfterMinutes: integer("follow_up_after_minutes").notNull().default(10),
  escalateAfterMinutes: integer("escalate_after_minutes").notNull().default(20),
  studentEmailDomain: text("student_email_domain"),
});

/** One row per phone/browser that agreed to receive push notifications. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Forgotten-password requests. An administrator confirms identity and issues a one-time code. */
export const passwordResets = pgTable("password_resets", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  codeHash: text("code_hash"),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: ts("expires_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Student-run discussion groups. Anyone signed in can start one; anyone can join. */
export const studyGroups = pgTable("study_groups", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  classGroupId: integer("class_group_id").references(() => classGroups.id, { onDelete: "set null" }),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const studyGroupMembers = pgTable(
  "study_group_members",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .notNull()
      .references(() => studyGroups.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("study_group_members_pair_idx").on(t.groupId, t.userId)],
);

export const studyMessages = pgTable(
  "study_messages",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .notNull()
      .references(() => studyGroups.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("study_messages_group_idx").on(t.groupId, t.createdAt)],
);
