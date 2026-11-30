import { StudentPracticeSession } from "@/features/student/student-practice-session";
import { LivePractice } from "@/features/student/live/practice";
import { isLiveMode } from "@/services/api-mode";

export default async function StudentPracticePage({ searchParams }: { searchParams: Promise<{ courseId?: string; conceptId?: string }> }) {
  const params = await searchParams;
  if (isLiveMode()) return <LivePractice courseId={params.courseId} objectiveId={params.conceptId} />;
  return <StudentPracticeSession conceptId={params.conceptId ?? "PY-REC"} />;
}
