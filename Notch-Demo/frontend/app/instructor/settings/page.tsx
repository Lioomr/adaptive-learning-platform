import type { Metadata } from "next";
import { LiveSettings } from "@/features/instructor/live/screens";
import { isLiveMode } from "@/services/api-mode";
import { CourseSettingsScreen } from "@/features/instructor/p1/course-settings";

export const metadata: Metadata = { title: "Course rules & launch · IN6" };

export default function Page() {
  return isLiveMode() ? <LiveSettings /> : <CourseSettingsScreen />;
}
