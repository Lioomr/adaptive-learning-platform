import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { LiveLectureLearning, LiveStudentCourse, StudentCourse } from "@/features/student/portal/course";
import { LivePracticeSession } from "@/features/student/student-practice-session";
import { isLiveMode } from "@/services/api-mode";
import {
  courses,
  sections,
  sectionLabels,
  type Section,
} from "@/features/student/portal/data";
type Props = {
  params: Promise<{ courseId: string; section?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { courseId, section } = await params;
  if (isLiveMode()) {
    const tab = sections.find((s) => s === section?.[0]);
    return { title: section?.[0] === "practice" ? "Practice" : section?.[0] === "lectures" && section.length > 1 ? "Lecture" : tab && tab !== "progress" ? sectionLabels[tab][0] : "Course" };
  }
  const course = courses.find((c) => c.id === courseId);
  const tab = sections.find((s) => s === section?.[0]) ?? "progress";
  return {
    title: course
      ? `${course.title[0]} · ${sectionLabels[tab][0]}`
      : "Course not found",
  };
}
async function CourseContent({ params, searchParams }: Props) {
  const { courseId, section } = await params;
  // Live courses come from the API with the same tabs as the demo ("path" kept as an alias of progress), plus
  // practice. A lecture opens the learning page at lectures/<key>; older progress?concept= / ?objective= links
  // still open the learning page.
  if (isLiveMode()) {
    const tab = section?.[0] ?? "progress";
    if (tab === "lectures" && section?.length === 2) return <LiveLectureLearning courseId={courseId} lectureKey={section[1]} />;
    if ((section?.length ?? 0) > 1) notFound();
    if (tab === "practice") return <LivePracticeSession courseId={courseId} />;
    if (tab === "progress" || tab === "path") {
      const query = await searchParams;
      if (query.concept || query.objective) return <LiveLectureLearning courseId={courseId} />;
      return <LiveStudentCourse courseId={courseId} section="progress" />;
    }
    if (sections.includes(tab as Section)) return <LiveStudentCourse courseId={courseId} section={tab as Section} />;
    notFound();
  }
  const course = courses.find((c) => c.id === courseId);
  const tab = section?.[0] ?? "progress";
  if (
    !course ||
    (section?.length ?? 0) > 1 ||
    !sections.includes(tab as Section)
  )
    notFound();
  return (
    <StudentCourse
      key={`${course.id}:${tab}`}
      id={course.id}
      section={tab as Section}
    />
  );
}

export default function Page(props: Props) {
  return (
    <Suspense
      fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}
    >
      <CourseContent {...props} />
    </Suspense>
  );
}
