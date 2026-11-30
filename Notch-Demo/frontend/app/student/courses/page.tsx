import type { Metadata } from "next";
import { StudentCourses } from "@/features/student/portal/courses";
import { LiveCatalog } from "@/features/student/live/catalog";
import { isLiveMode } from "@/services/api-mode";
export const metadata: Metadata = { title: "My Courses" };
export default function Page() {
  return isLiveMode() ? <LiveCatalog /> : <StudentCourses />;
}
