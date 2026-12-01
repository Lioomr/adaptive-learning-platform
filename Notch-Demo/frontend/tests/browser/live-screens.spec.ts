import { expect, test, type Page } from "@playwright/test";

const name = { en: "Test person", ar: "شخص الاختبار" };
const accounts = {
  student: { id: "s", role: "student", name, courses: [{ course_id: "C1", access_role: "student", consent: "active" }] },
  reviewer: { id: "i", role: "instructor", name, courses: [{ course_id: "C1", access_role: "instructor", consent: "none", can_review: true, can_publish: true }] },
  viewer: { id: "i2", role: "instructor", name, courses: [{ course_id: "C1", access_role: "instructor", consent: "none", can_review: false, can_publish: false }] },
  advisor: { id: "a", role: "advisor", name, courses: [{ course_id: "C1", access_role: "advisor", consent: "none" }] },
};
const material = { id: "m1", title: "Lecture 1", status: "ready", page_count: 2, pages: [{ id: "p1", page: 1, status: "pending" }, { id: "p2", page: 2, status: "approved" }], source: { available: false, content_type: null, reason: "not_stored" } };
const catalog = { items: [{ id: "C1", code: "C1", title: { en: "Test course", ar: "مقرر الاختبار" } }], next_cursor: null };

async function mockApi(page: Page, account: keyof typeof accounts, extra: Record<string, unknown> = {}) {
  const writes: { method: string; path: string; body: unknown; csrf: string | undefined }[] = [];
  let strictness = "hints-only";
  let reviewed = false;
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (request.method() !== "GET") writes.push({ method: request.method(), path, body: request.postDataJSON(), csrf: request.headers()["x-csrftoken"] });
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === "/auth/csrf") return route.fulfill({ status: 204, headers: { "Set-Cookie": "csrftoken=token; Path=/; SameSite=Lax" } });
    if (path === "/me") return json(accounts[account]);
    if (path === "/courses") return json(catalog);
    if (path === "/courses/C1/announcements") return json(extra.announcements ?? { items: [], next_cursor: null });
    if (path === "/courses/C1/path") return json(extra.path ?? {});
    if (path === "/courses/C1/materials") return json({ items: [reviewed ? { ...material, pages: material.pages.map(page => ({ ...page, status: "approved" })) } : material], next_cursor: null });
    if (path === "/courses/C1/materials/m1/pages/p1/review") { reviewed = true; return json({}); }
    if (path === "/courses/C1/settings") { if (request.method() === "PUT") strictness = (request.postDataJSON() as { tutor_strictness: string }).tutor_strictness; return json({ tutor_strictness: strictness }); }
    if (path === "/advisor/caseload") return json({ students: [{ student_id: "x", name: { en: "Assigned Student", ar: "طالب مسند" }, risk: "at_risk", reason_code: "inactive", last_active: "2026-11-20T10:00:00Z" }] });
    throw new Error(`Uncontracted request: ${request.method()} ${path}`);
  });
  return writes;
}
const storedKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter(k => k !== "notch-appearance"));

test("student path lists objectives with mastery and links the recommended objective to practice", async ({ page }) => {
  await mockApi(page, "student", { announcements: { items: [{ id: "n2", title: { en: "Exam moved", ar: "تم تغيير موعد الاختبار" }, body: { en: "Now on Sunday.", ar: "أصبح يوم الأحد." }, created_at: "2026-11-29T10:00:00Z" }, { id: "n1", title: { en: "Welcome", ar: "أهلاً" }, body: { en: "Start here.", ar: "ابدأ هنا." }, created_at: "2026-11-01T10:00:00Z" }], next_cursor: null }, path: { next: { next_objective_id: "o2", reason_code: "continue" }, objectives: [
    { objective: { id: "o1", title: { en: "Variables", ar: "المتغيرات" } }, mastery: 0.8, unlocked: true },
    { objective: { id: "o2", title: { en: "Loops", ar: "الحلقات" } }, unlocked: false },
  ] } });
  await page.goto("/student/courses/C1/path");
  await expect(page.getByText("Variables", { exact: true })).toBeVisible();
  await expect(page.getByText("Mastery: 80%")).toBeVisible();
  await expect(page.getByText(/Not assessed yet/)).toBeVisible();
  await expect(page.getByText(/Locked until prerequisites/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with the recommended objective" })).toHaveAttribute("href", "/student/courses/C1/practice?objective=o2");
  await expect(page.getByRole("heading", { name: "Announcements" })).toBeVisible();
  await expect(page.getByText("Exam moved", { exact: true })).toBeVisible();
  await page.getByLabel("Language", { exact: true }).selectOption("ar");
  await expect(page.getByText("تم تغيير موعد الاختبار", { exact: true })).toBeVisible();
  await expect(page.getByText("الحلقات", { exact: true })).toBeVisible();
  expect(await storedKeys(page)).toEqual([]);
});

test("instructor reviewer decides a pending page from the queue with CSRF; the queue refreshes", async ({ page }) => {
  const writes = await mockApi(page, "reviewer");
  await page.goto("/instructor/approvals");
  await page.getByRole("button", { name: "Review Lecture 1 · page 1", exact: true }).click();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("No evidence page is waiting for review in this course.")).toBeVisible();
  expect(writes).toEqual([{ method: "POST", path: "/courses/C1/materials/m1/pages/p1/review", body: { status: "approved" }, csrf: "token" }]);
  expect(await storedKeys(page)).toEqual([]);
});

test("instructor without review rights sees materials but no decision buttons", async ({ page }) => {
  const writes = await mockApi(page, "viewer");
  await page.goto("/instructor/materials");
  const pages = page.getByRole("complementary", { name: "Pages", exact: true });
  await expect(pages.getByRole("listitem").filter({ hasText: /^Page 1\s*Pending$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
  await page.goto("/instructor/settings");
  await expect(page.getByText("Only course publishers can change this.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save tutor style", exact: true })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("instructor publisher saves tutor strictness through the settings endpoint", async ({ page }) => {
  const writes = await mockApi(page, "reviewer");
  await page.goto("/instructor/settings");
  await page.getByLabel("Answers allowed").check();
  await page.getByRole("button", { name: "Save tutor style", exact: true }).click();
  await expect(page.getByText("Tutor style saved.")).toBeVisible();
  expect(writes).toEqual([{ method: "PUT", path: "/courses/C1/settings", body: { tutor_strictness: "answer-allowed" }, csrf: "token" }]);
});

test("advisor sees the assigned caseload and no instructor navigation", async ({ page }) => {
  await mockApi(page, "advisor");
  await page.goto("/advisor/ad2");
  await expect(page.getByText("Assigned Student", { exact: true })).toBeVisible();
  await expect(page.getByText(/At risk · inactive/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Materials", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
});
