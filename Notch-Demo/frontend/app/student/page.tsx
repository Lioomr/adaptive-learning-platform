import type { Metadata } from "next";
import { StudentHome } from "@/features/student/portal/home";
import { LiveCatalog } from "@/features/student/live/catalog";
import { isLiveMode } from "@/services/api-mode";
export const metadata: Metadata = { title: "Student Home" };
export default function Page() {
  return isLiveMode() ? <LiveCatalog /> : <StudentHome />;
}
