import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const base = "http://127.0.0.1:3066";
const storage = "notch.person2.workspace.fixture";
const evidence = new URL("../../../../.venv/workspace-evidence/", import.meta.url);
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  let releaseLoading;
  const loading = new Promise((resolve) => { releaseLoading = resolve; });
  await page.route("**/workspace-state", async (route) => {
    await loading;
    await route.continue();
  });
  await page.goto(`${base}/workspace`);
  await expect(page.getByText("Loading your learning experience…")).toBeVisible();
  releaseLoading();
  const picture = async (name) => page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, evidence)), fullPage: true });
  const active = (title) => expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function profile(id) {
    const control = page.getByLabel("Synthetic profile");
    if (!(await control.isVisible())) await page.getByText("Development controls", { exact: true }).click();
    await control.selectOption(String(id));
    await expect(control).toHaveValue(String(id));
    await expect(page.getByLabel("Learning sequence")).toBeVisible();
    await page.getByText("Development controls", { exact: true }).click();
  }
  async function next() {
    await button("Complete block").click();
    await button("Continue").click();
  }
  async function revealAll(count) {
    for (let i = 0; i < count; i++) await button("Reveal next step").click();
  }

  await active("Visual explanation");
  await picture("beginner-visual");
  const plans = new Set([await page.getByLabel("Learning sequence").innerText()]);
  await page.getByRole("combobox", { name: /^Presentation/ }).selectOption("example");
  await active("Worked example");
  await picture("temporary-worked-example");
  await revealAll(2);
  await next();
  await active("Guided exercise");
  await picture("guided-exercise");
  await button("Reveal next step").click();
  await expect(page.getByText("Locate the missed", { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Locate the missed", { exact: false })).toBeVisible();
  await button("Review worked example").click();
  await active("Review · Worked example");
  await button("Return to current step").click();
  await active("Guided exercise");
  await revealAll(1);
  await next();
  await active("Practice checkpoint");
  await picture("practice-checkpoint");
  await button("Incorrect independent attempt").click();
  await expect(page.getByText("Mock outcome · Incorrect independent attempt")).toBeVisible();
  await button("Assisted attempt").click();
  await expect(page.getByText("Mock outcome · Assisted attempt")).toBeVisible();
  await button("Correct independent attempt").click();
  await expect(page.getByRole("status").filter({ hasText: "Learning sequence complete" })).toBeVisible();

  await profile(1);
  await active("Worked example");
  plans.add(await page.getByLabel("Learning sequence").innerText());
  await revealAll(2);
  await next();
  await active("Recall simulation");
  const tp = page.getByRole("spinbutton", { name: /True positives/ });
  await tp.focus();
  await tp.press("ArrowUp");
  await expect(page.getByText("Recall · 7/11")).toBeVisible();
  await expect(tp).toBeFocused();
  await picture("interactive-recall");
  await page.getByText("Development controls", { exact: true }).click();
  await button("Record mock difficulty").click();
  await expect(page.getByText("Recall · 7/11")).toBeVisible();
  await button("Revoke source access").click();
  await expect(page.getByText("This content is currently unavailable.")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await button("Load new release").click();
  await active("Worked example");

  await profile(2);
  await active("Explanation");
  plans.add(await page.getByLabel("Learning sequence").innerText());
  await picture("advanced-concise");
  await button("Request another explanation").click();
  await expect(page.getByText(/An alternative is awaiting review/)).toBeVisible();
  await active("Explanation");
  await picture("pending-fallback");
  await profile(3);
  await active("Visual explanation");
  plans.add(await page.getByLabel("Learning sequence").innerText());
  await page.getByText("Development controls", { exact: true }).click();
  await expect(page.getByText("Saved presentation · unknown")).toBeVisible();
  await picture("cold-start");
  await profile(4);
  await active("Visual explanation");
  await next();
  await active("Guided exercise");
  await button("Reveal next step").click();
  await button("Open prerequisite review").click();
  await active("Identify actual positives");
  await picture("remediation");
  await revealAll(1);
  await next();
  await button("Correct independent attempt").click();
  await button("Mock clearance · Return to recall").click();
  await active("Calculate recall");
  await expect(page.getByText("Locate the missed", { exact: false })).toBeVisible();
  await picture("remediation-return");
  await profile(5);
  await active("Worked example");
  plans.add(await page.getByLabel("Learning sequence").innerText());
  expect(plans.size).toBeGreaterThanOrEqual(3);

  await button("Dark mode").click();
  await expect(page.locator("[data-notch-theme]")).toHaveAttribute("data-notch-theme", "dark");
  await picture("dark-mode");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Light mode").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await picture("mobile");
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ version: 99, token: "obsolete" })), storage);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("obsolete");
  await page.getByText("Development controls", { exact: true }).click();
  await button("Start new fixture").click();
  await active("Visual explanation");
  await page.evaluate((key) => localStorage.setItem(key, "{"), storage);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("invalid");
  await page.goto(base);
  await expect(page.getByRole("heading", { name: "Learning plan" })).toBeVisible();
  console.log("Workspace Chromium checks passed (desktop and mobile).");
} finally {
  await browser.close();
}
