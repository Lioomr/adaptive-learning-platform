import { expect, test, type Page } from "@playwright/test";

/**
 * T-13 instructor knowledge graph (IN4, live mode) against a mocked contract API:
 * GET /courses/{id}/knowledge/proposal, POST /knowledge/edges/review, GET /courses/{id}/graph.
 * Fixture data only; nothing here reaches a backend.
 */
const name = { en: "Test instructor", ar: "مدرس الاختبار" };
const me = { id: "i", role: "instructor", name, courses: [{ course_id: "C1", access_role: "instructor", consent: "none", can_review: true, can_publish: true }] };
const course = { id: "C1", code: "C1", title: { en: "Machine Learning", ar: "تعلم الآلة" }, major_id: "m", prerequisites: [], open_enrollment: false };
const c = (id: string, en: string, ar: string) => ({ id, label: { en, ar }, evidence_ids: [`ev-${id}`] });
const smallProposal = {
  proposal_id: "p1",
  build_job_id: "b1",
  concepts: [c("vec", "Vectors", "المتجهات"), c("mat", "Matrices", "المصفوفات"), c("gd", "Gradient descent", "الانحدار التدريجي"), c("loss", "Loss functions", "دوال الخسارة")],
  edges: [
    { id: "vec->mat", from_concept: "vec", to_concept: "mat", kind: "prerequisite", status: "proposed", evidence_ids: ["ev-1"] },
    { id: "mat->gd", from_concept: "mat", to_concept: "gd", kind: "prerequisite", status: "proposed", evidence_ids: [] },
    { id: "loss->gd", from_concept: "loss", to_concept: "gd", kind: "prerequisite", status: "kept", evidence_ids: [] },
  ],
};
const graph = {
  release_id: "rel-12345678",
  published_at: "2026-11-30T16:06:37Z",
  concepts: [c("vec", "Vectors", "المتجهات"), c("mat", "Matrices", "المصفوفات"), c("dot", "Dot product", "الضرب النقطي")],
  edges: [{ from: "vec", to: "mat", type: "prerequisite", evidence_ids: ["ev-1"] }, { from: "dot", to: "vec", type: "part_of", evidence_ids: [] }],
};
function bigProposal(n = 225, links = 259) {
  const concepts = Array.from({ length: n }, (_, i) => c(`k${i}`, `Concept ${i}`, `مفهوم ${i}`));
  const edges: { id: string; from_concept: string; to_concept: string; kind: string; status: string; evidence_ids: string[] }[] = [];
  const seen = new Set<string>();
  for (let i = 1; edges.length < links; i++) {
    const from = `k${(i * 7) % Math.max(1, Math.floor((i % n) / 2) || 1)}`;
    const to = `k${i % n}`;
    if (from === to || seen.has(`${from}->${to}`)) continue;
    seen.add(`${from}->${to}`);
    edges.push({ id: `${from}->${to}`, from_concept: from, to_concept: to, kind: "prerequisite", status: "proposed", evidence_ids: [] });
  }
  return { proposal_id: "big", build_job_id: null, concepts, edges };
}

async function mockApi(page: Page, options: { proposal?: unknown; reviewStatus?: number } = {}) {
  const writes: { path: string; body: unknown; csrf?: string }[] = [];
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (request.method() !== "GET") writes.push({ path, body: request.postDataJSON(), csrf: request.headers()["x-csrftoken"] });
    if (path === "/auth/csrf") return route.fulfill({ status: 204, headers: { "Set-Cookie": "csrftoken=token; Path=/; SameSite=Lax" } });
    if (path === "/me") return json(me);
    if (path === "/courses") return json({ items: [course], next_cursor: null });
    if (path === "/courses/C1/knowledge/proposal") return json(options.proposal ?? smallProposal);
    if (path === "/courses/C1/knowledge/edges/review") {
      return options.reviewStatus ? json({ error: { code: "conflict", message: "This proposal is already published." } }, options.reviewStatus) : json({ proposal_id: "p1", status: "approved" });
    }
    if (path === "/courses/C1/graph") return json(graph);
    if (path === "/courses/C1/knowledge/builds") return json({ items: [] });
    if (request.method() === "GET") return json({ items: [], next_cursor: null });
    throw new Error(`Uncontracted request: ${request.method()} ${path}`);
  });
  return writes;
}

test("proposal graph draws directed edges with arrowhead markers and a legend", async ({ page }) => {
  await mockApi(page);
  await page.goto("/instructor/graph");
  await expect(page.getByTestId("graph-node")).toHaveCount(4);
  const paths = page.locator(".react-flow__edge-path");
  await expect(paths).toHaveCount(3);
  for (const p of await paths.all()) expect(await p.getAttribute("marker-end")).toMatch(/^url\(['"]?#/);
  expect(await page.locator(".react-flow__marker marker, svg marker").count()).toBeGreaterThan(0);
  await expect(page.getByRole("list", { name: "Legend" })).toContainText("Needs review");
  await expect(page.locator("body")).not.toContainText(" ? ");
});

test("accept and reject update the complete keep set; reject concept sends reject_concepts", async ({ page }) => {
  const writes = await mockApi(page);
  await page.goto("/instructor/graph");
  await page.getByRole("button", { name: "List", exact: true }).click();
  const row = (id: string) => page.locator(`tr[data-edge-id="${id}"]`);
  await row("vec->mat").getByRole("button", { name: "Accept" }).click();
  await row("mat->gd").getByRole("button", { name: "Reject" }).click();
  await expect(page.getByTestId("unsaved-count")).toHaveText("2 unsaved changes");
  // Both views share state: the graph shows the same decisions.
  await page.getByRole("button", { name: "Graph", exact: true }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(row("vec->mat").locator("[data-decision]")).toHaveAttribute("data-decision", "accepted");
  await page.getByRole("button", { name: "Submit review" }).click();
  await expect(page.getByText("Review saved.")).toBeVisible();
  const review = writes.find(w => w.path.endsWith("/knowledge/edges/review"));
  expect(review?.csrf).toBe("token");
  expect(review?.body).toEqual({ proposal_id: "p1", accept: [{ from: "vec", to: "mat", type: "prerequisite" }, { from: "loss", to: "gd", type: "prerequisite" }] });

  // Reject a whole concept from the side panel.
  await page.getByRole("searchbox", { name: "Find a concept" }).fill("loss");
  await page.getByRole("button", { name: "Loss functions", exact: true }).click();
  await page.getByRole("button", { name: "Reject concept" }).click();
  await expect(row("loss->gd").locator("[data-decision]")).toHaveAttribute("data-decision", "rejected");
  await row("vec->mat").getByRole("button", { name: "Accept" }).click();
  await row("mat->gd").getByRole("button", { name: "Accept" }).click();
  await page.getByRole("button", { name: "Submit review" }).click();
  const second = writes.filter(w => w.path.endsWith("/knowledge/edges/review"))[1];
  expect(second?.body).toEqual({ proposal_id: "p1", accept: [{ from: "vec", to: "mat", type: "prerequisite" }, { from: "mat", to: "gd", type: "prerequisite" }], reject_concepts: ["loss"] });
});

test("keyboard users reach the list view with the same links, arrows drawn as icons", async ({ page }) => {
  await mockApi(page);
  await page.goto("/instructor/graph");
  await expect(page.getByTestId("graph-node")).toHaveCount(4);
  const listButton = page.getByRole("button", { name: "List", exact: true });
  await listButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("edge-table").locator("tbody tr")).toHaveCount(3);
  await expect(page.getByTestId("link-arrow")).toHaveCount(3);
  await expect(page.getByTestId("edge-table")).toContainText("Vectors");
  await expect(page.getByTestId("edge-table")).toContainText("is a prerequisite for");
  await page.getByRole("button", { name: /Vectors.*Matrices/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("detail-panel")).toContainText("ev-1");
});

test("server error messages are shown in the unsaved-changes bar", async ({ page }) => {
  await mockApi(page, { reviewStatus: 409 });
  await page.goto("/instructor/graph");
  await page.getByRole("button", { name: "List", exact: true }).click();
  for (const id of ["vec->mat", "mat->gd"]) await page.locator(`tr[data-edge-id="${id}"]`).getByRole("button", { name: "Accept" }).click();
  await page.getByRole("button", { name: "Submit review" }).click();
  await expect(page.getByRole("region", { name: "Submit review" }).getByRole("alert")).toContainText("This proposal is already published.");
  await expect(page.getByTestId("unsaved-count")).toHaveText("2 unsaved changes");
});

test("empty and offline states", async ({ page, context }) => {
  await mockApi(page, { proposal: { proposal_id: null, build_job_id: null, concepts: [], edges: [] } });
  await page.goto("/instructor/graph");
  await expect(page.getByText("No proposal to review yet")).toBeVisible();
  await expect(page.getByText(/Reference files never produce proposals/)).toBeVisible();
  await page.unroute("**/api/v1/**");
  await mockApi(page);
  await page.reload();
  await expect(page.getByTestId("graph-node")).toHaveCount(4);
  await context.setOffline(true);
  await expect(page.getByText(/You are offline/)).toBeVisible();
  await context.setOffline(false);
});

test("published graph shows part_of differently, search focuses a node, and Arabic renders RTL", async ({ page }) => {
  await mockApi(page);
  await page.goto("/instructor/graph");
  await page.getByRole("button", { name: "Published graph" }).click();
  await expect(page.getByTestId("graph-node")).toHaveCount(3);
  const prereq = page.locator('.react-flow__edge[data-id="vec->mat:prerequisite"] .react-flow__edge-path');
  const partOf = page.locator('.react-flow__edge[data-id="dot->vec:part_of"] .react-flow__edge-path');
  await expect(prereq).toHaveCount(1);
  expect(await partOf.evaluate(el => getComputedStyle(el).strokeDasharray)).not.toBe(await prereq.evaluate(el => getComputedStyle(el).strokeDasharray));
  expect(await partOf.getAttribute("marker-end")).not.toBe(await prereq.getAttribute("marker-end"));
  await page.getByRole("searchbox", { name: "Find a concept" }).fill("dot");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("detail-panel")).toContainText("Dot product");
  await expect(page.locator('[data-testid="graph-node"][data-state="selected"]')).toHaveText("Dot product");

  await page.getByRole("button", { name: "Switch to Arabic" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "مراجعة خريطة المعرفة" })).toBeVisible();
  await expect(page.getByTestId("graph-node").filter({ hasText: "المتجهات" })).toHaveCount(1);
  await page.getByRole("button", { name: "Switch to English" }).click();
});

test("a 225-concept, 259-link proposal renders within the time budget", async ({ page }) => {
  await mockApi(page, { proposal: bigProposal() });
  await page.goto("/instructor/graph");
  await expect(page.getByText("Graph review").first()).toBeVisible();
  const started = Date.now();
  await page.reload();
  await expect(page.getByTestId("graph-node")).toHaveCount(225, { timeout: 15000 });
  await expect(page.locator(".react-flow__edge-path")).toHaveCount(259);
  const elapsed = Date.now() - started;
  console.log(`225-node render after reload: ${elapsed} ms`);
  expect(elapsed).toBeLessThan(8000);
  await expect(page.locator(".react-flow__minimap")).toHaveCount(0);
  // Interaction stays responsive: selecting a node and focusing its neighbourhood.
  const clickStarted = Date.now();
  await page.getByTestId("graph-node").filter({ hasText: /^Concept 0$/ }).click();
  await expect(page.getByTestId("detail-panel")).toContainText("Concept 0");
  expect(Date.now() - clickStarted).toBeLessThan(2000);
  await page.getByLabel("Show only the selected concept and its links").check();
  expect(await page.getByTestId("graph-node").count()).toBeLessThan(225);
});
