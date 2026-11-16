import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-error";
import { readStudentSupport } from "@/lib/dashboard/student-signals";
import { requireStudent } from "@/lib/dashboard/tasks";

export const GET = withAuth(async (session) => {
  requireStudent(session);
  // Slow signals come from the student's own kept entry; alerts, tasks and the
  // next appointment are read from the database on every poll.
  return NextResponse.json(await readStudentSupport(session), { headers: { "Cache-Control": "private, no-store" } });
});
