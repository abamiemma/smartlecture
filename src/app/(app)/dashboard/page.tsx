import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { AdminDashboard } from "./admin";
import { LecturerDashboard } from "./lecturer";
import { StudentDashboard } from "./student";

export const metadata: Metadata = { title: "Today" };

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.role === "admin") return <AdminDashboard />;
  if (user.role === "lecturer") return <LecturerDashboard user={user} />;
  return <StudentDashboard user={user} />;
}
