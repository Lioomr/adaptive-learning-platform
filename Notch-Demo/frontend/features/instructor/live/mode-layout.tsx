"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { InstructorPortalLayout } from "@/features/instructor/portal/context";
import { LiveWorkspace } from "@/features/student/live/workspace";
import { isLiveMode } from "@/services/api-mode";

const LIVE_PATHS = ["/instructor/materials", "/instructor/approvals", "/instructor/settings"];

/** Live mode serves the API-backed instructor screens; every other screen stays a demo without persistence. */
export function InstructorModeLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (!isLiveMode()) return <InstructorPortalLayout>{children}</InstructorPortalLayout>;
  if (LIVE_PATHS.includes(path)) return <LiveWorkspace requiredRole="instructor">{children}</LiveWorkspace>;
  return <InstructorPortalLayout><p className="mb-4 rounded-xl border bg-card p-4">This feature is a demo. <Link href="/instructor/materials" className="underline">Return to materials</Link></p>{children}</InstructorPortalLayout>;
}
