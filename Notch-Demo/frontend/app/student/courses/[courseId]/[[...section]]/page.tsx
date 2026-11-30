import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { StudentCourse } from "@/features/student/portal/course";
import { LivePractice } from "@/features/student/live/practice";
import { LivePath } from "@/features/student/live/path";
import { isLiveMode } from "@/services/api-mode";
import {
  courses,
  sections,
  sectionLabels,
  type Section,
} from "@/features/student/portal/data";
type Props = { params: Promise<{ courseId: string; section?: string[] }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { courseId, section } = await params;
  if (isLiveMode() && section?.length === 1 && section[0] === "path") return { title: "Learning path" };
  if (isLiveMode() && (!section?.length || section[0] === "practice")) return { title: "Practice" };
  const course = courses.find((c) => c.id === courseId);
  const tab = sections.find((s) => s === section?.[0]) ?? "progress";
  return {
    title: course
      ? `${course.title[0]} · ${sectionLabels[tab][0]}`
      : "Course not found",
  };
}
async function CourseContent({ params }: Props) {
  const { courseId, section } = await params;
  if (isLiveMode() && section?.length === 1 && section[0] === "path") return <LivePath courseId={courseId} />;
  if (isLiveMode() && (!section?.length || (section.length === 1 && section[0] === "practice"))) {
    return <LivePractice courseId={courseId} />;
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
