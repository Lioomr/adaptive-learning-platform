import type { Metadata } from "next";
import { AssessmentCenter } from "@/features/instructor/qbank/assessments";
import { LiveQuestionBank } from "@/features/instructor/live/question-bank";
import { isLiveMode } from "@/services/api-mode";

export const metadata: Metadata = { title: "Assessment Center" };

export default function Page() {
  return isLiveMode() ? <LiveQuestionBank /> : <AssessmentCenter />;
}
