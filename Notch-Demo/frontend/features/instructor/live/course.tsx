"use client";

import { useState } from "react";
import { ApiError } from "@/services/api-client";
import { courseAccess } from "@/services/live-views";
import { ApiFeedback, useLiveSession } from "@/features/student/live/workspace";

/** The instructor's taught courses and the one currently selected (rights come from /me). */
export function useTaughtCourse() {
  const { me } = useLiveSession();
  const courses = courseAccess(me, "instructor");
  const [courseId, setCourseId] = useState(courses[0]?.course_id ?? "");
  return { courses, courseId, setCourseId, access: courses.find(course => course.course_id === courseId) };
}

export function TaughtCoursePicker({ ctx }: { ctx: ReturnType<typeof useTaughtCourse> }) {
  const { t } = useLiveSession();
  if (!ctx.courses.length) return <p role="status">{t("You do not teach any course yet.", "لا تدرّس أي مقرر بعد.")}</p>;
  return <div className="space-y-2"><label htmlFor="taught-course" className="block text-sm font-medium">{t("Course", "المقرر")}</label>
    <select id="taught-course" className="min-h-11 rounded-lg border bg-card px-3" value={ctx.courseId} onChange={e => ctx.setCourseId(e.target.value)}>{ctx.courses.map(course => <option key={course.course_id} value={course.course_id}>{course.course_id}</option>)}</select></div>;
}

/** Shows an API error; a 404 or 409 not_published gets a plain "not available yet" notice. */
export function ApiProblem({ error }: { error: unknown }) {
  const { t } = useLiveSession();
  if (error instanceof ApiError && error.status === 404) return <p role="status" className="rounded-xl border bg-card p-4">{t("This feature is not available yet for your course.", "هذه الميزة غير متاحة لمقررك بعد.")}</p>;
  return <ApiFeedback error={error} t={t} />;
}
