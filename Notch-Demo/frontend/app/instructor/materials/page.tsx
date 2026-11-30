import type { Metadata } from "next";
import { LiveMaterials } from "@/features/instructor/live/screens";
import { isLiveMode } from "@/services/api-mode";
import { MaterialsWorkspace } from "@/features/instructor/materials/materials-workspace";

export const metadata: Metadata = { title: "Upload materials · Instructor" };

/** IN2 Upload materials (simulated). */
export default function Page() {
  return isLiveMode() ? <LiveMaterials /> : <MaterialsWorkspace />;
}
