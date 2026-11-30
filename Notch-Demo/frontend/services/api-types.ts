/** Student API shapes from docs/backend/openapi.yaml. */
export type Bilingual = { ar: string; en: string };
export type Role = "student" | "instructor" | "advisor";
export type Me = {
  id: string;
  role: Role;
  name: Bilingual;
  courses: { course_id: string; access_role: Role; consent: "none" | "active" | "withdrawn"; can_review?: boolean; can_publish?: boolean }[];
  preferences?: { lesson_language?: "ar" | "en" | "mixed"; presentation?: "short" | "detailed" | "steps" | "example"; ui_language?: "ar" | "en" };
};
export type Course = {
  id: string;
  code?: string;
  title: Bilingual;
  major_id?: string | null;
  prerequisites?: string[];
  open_enrollment?: boolean;
  tutor_strictness?: "hints-only" | "hints-then-answer" | "answer-allowed";
};
export type Page<T> = { items: T[]; next_cursor: string | null };
export type Major = { id: string; faculty_id?: string; name: Bilingual };
export type Faculty = { id: string; name: Bilingual; majors?: Major[] };
export type StudyMap = { major?: Major; terms?: { label: string; courses: Course[] }[] };
export type ItemKind = "choice" | "transfer" | "critique";
export type Item = {
  delivery_id: string;
  item_id?: string;
  objective_id: string;
  kind: ItemKind;
  difficulty?: "easy" | "medium" | "hard";
  prompt: Bilingual;
  options?: { id: string; text: Bilingual }[];
  steps?: { id: string; text: Bilingual }[];
  reason?: "continue" | "review_prerequisite" | "spaced_review" | "exam_focus" | "diagnostic";
};
export type PracticeRequest = { objective_id?: string; kind?: ItemKind };
export type AttemptRequest = {
  delivery_id: string;
  client_sequence: number;
  selected_option_id?: string;
  unknown?: boolean;
  context?: "practice" | "diagnostic" | "mock" | "review" | "lecture_check" | "posttest";
};
export type AttemptResult = {
  event_id: string;
  is_correct: boolean;
  duplicate: boolean;
  feedback?: Bilingual;
  correct_option_id?: string;
  mastery?: number;
  band?: "needs_support" | "developing" | "proficient" | "mastered";
  recommendation?: { next_objective_id?: string; reason_code?: "continue" | "review_prerequisite" | "spaced_review" | "exam_focus"; path?: string[] };
};
export type HintRequest = { delivery_id: string; client_sequence: number };
export type HintResult = { event_id?: string; hint?: Bilingual; hint_level?: number; duplicate?: boolean };
export type Band = NonNullable<AttemptResult["band"]>;
export type Recommendation = NonNullable<AttemptResult["recommendation"]>;
export type Path = {
  diagnostic_done?: boolean;
  next?: Recommendation;
  objectives?: { objective: { id: string; course_id?: string; title?: Bilingual }; mastery?: number; band?: Band; unlocked?: boolean }[];
};
export type TutorStrictness = NonNullable<Course["tutor_strictness"]>;
export type CourseSettings = { tutor_strictness: TutorStrictness };
export type PageStatus = "pending" | "approved" | "quarantined" | "rejected";
export type Material = {
  id: string;
  source_key?: string;
  title: string;
  role?: "instructor" | "umbrella";
  status?: string;
  page_count?: number;
  current_version?: boolean;
  upload_id?: string | null;
  error_code?: string | null;
  pages?: { id: string; page: number; status: PageStatus }[];
};
export type PageReview = { status: Exclude<PageStatus, "pending">; note?: string };
export type CaseloadStudent = { student_id: string; name: Bilingual; risk?: "none" | "watch" | "at_risk"; reason_code?: string; last_active?: string | null };
export type Caseload = { students: CaseloadStudent[]; next_cursor?: string | null };
