import { redirect } from "next/navigation";
import { isLiveMode } from "@/services/api-mode";
export default function Home(){redirect(isLiveMode() ? "/student/courses" : "/demo")}
