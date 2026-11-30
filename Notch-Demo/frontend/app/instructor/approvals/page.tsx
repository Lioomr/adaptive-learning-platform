import { Suspense } from "react";
import type { Metadata } from "next";
import { LiveReviewQueue } from "@/features/instructor/live/screens";
import { isLiveMode } from "@/services/api-mode";
import { PendingApprovals } from "@/features/instructor/dashboard/approvals";

export const metadata: Metadata = { title: "Pending Approvals" };

export default function Page() {
  if (isLiveMode()) return <LiveReviewQueue />;
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>
      <PendingApprovals />
    </Suspense>
  );
}
