import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, createApiClient } from "@/services/api-client";
import { isLiveMode } from "@/services/api-mode";

const originalMode = process.env.NEXT_PUBLIC_API_MODE;
beforeEach(() => { process.env.NEXT_PUBLIC_API_MODE = "live"; });
afterEach(() => {
  if (originalMode === undefined) delete process.env.NEXT_PUBLIC_API_MODE;
  else process.env.NEXT_PUBLIC_API_MODE = originalMode;
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test("demo is the default and never makes API calls", async () => {
  delete process.env.NEXT_PUBLIC_API_MODE;
  assert.equal(isLiveMode(), false);
  const api = createApiClient({ fetch: async () => { throw new Error("must not fetch"); } });
  await assert.rejects(api.me(), /demo/i);
});

test("login bootstraps CSRF, includes session cookies, and reads the rotated cookie for each write", async () => {
  let cookie = "other=value";
  const calls: { path: string; init?: RequestInit }[] = [];
  const api = createApiClient({
    readCookie: () => cookie,
    fetch: async (path, init) => {
      calls.push({ path: String(path), init });
      if (path === "/api/v1/auth/csrf") { cookie = "other=value; csrftoken=first%2Dtoken"; return new Response(null, { status: 204 }); }
      if (path === "/api/v1/auth/login") { cookie = "csrftoken=rotated-token"; return json({ id: "account", role: "student", name: { ar: "اسم", en: "Name" }, courses: [] }); }
      return json({ items: [], next_cursor: null });
    },
  });
  await api.login("student@example.test", "test-password");
  await api.enroll("course / 1");
  await api.me();
  assert.deepEqual(calls.map(c => c.path), ["/api/v1/auth/csrf", "/api/v1/auth/login", "/api/v1/courses/course%20%2F%201/enroll", "/api/v1/me"]);
  assert.equal(new Headers(calls[1].init?.headers).get("X-CSRFToken"), "first-token");
  assert.equal(new Headers(calls[2].init?.headers).get("X-CSRFToken"), "rotated-token");
  assert.equal(new Headers(calls[3].init?.headers).has("X-CSRFToken"), false);
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { email: "student@example.test", password: "test-password" });
  for (const c of calls) { assert.equal(c.init?.credentials, "same-origin"); assert.equal(c.init?.cache, "no-store"); }
});

test("missing CSRF after bootstrap refuses the write", async () => {
  const calls: string[] = [];
  const api = createApiClient({ readCookie: () => "", fetch: async (path) => { calls.push(String(path)); return new Response(null, { status: 204 }); } });
  await assert.rejects(api.login("student@example.test", "test-password"), /CSRF/i);
  assert.deepEqual(calls, ["/api/v1/auth/csrf"]);
});

test("courses paginate; catalog and practice use only contracted paths and payload keys", async () => {
  const calls: { path: string; body: unknown }[] = [];
  const api = createApiClient({ readCookie: () => "csrftoken=token", fetch: async (path, init) => {
    calls.push({ path: String(path), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return json({ items: [], next_cursor: null });
  } });
  await api.courses("cursor /+");
  await api.faculties();
  await api.studyMap("major /1");
  await api.next("CET351", { objective_id: "objective", kind: "critique" });
  await api.attempt("CET351", { delivery_id: "delivery", client_sequence: 12, selected_option_id: "step_a", context: "practice", answer: "private", elapsedMs: 50, email: "private" } as never);
  await api.hint("CET351", { delivery_id: "delivery", client_sequence: 13, answer: "private" } as never);
  assert.deepEqual(calls, [
    { path: "/api/v1/courses?cursor=cursor+%2F%2B", body: undefined },
    { path: "/api/v1/catalog/faculties", body: undefined },
    { path: "/api/v1/catalog/majors/major%20%2F1/study-map", body: undefined },
    { path: "/api/v1/courses/CET351/practice/next", body: { objective_id: "objective", kind: "critique" } },
    { path: "/api/v1/courses/CET351/attempts", body: { delivery_id: "delivery", client_sequence: 12, selected_option_id: "step_a", context: "practice" } },
    { path: "/api/v1/courses/CET351/hints", body: { delivery_id: "delivery", client_sequence: 13 } },
  ]);
});

test("API errors retain status/code/details without retrying unsafe requests", async () => {
  let calls = 0;
  const api = createApiClient({ readCookie: () => "csrftoken=token", fetch: async () => { calls++; return json({ error: { code: "consent_required", message: "Consent required", details: { course_id: "CET351" } } }, 409); } });
  await assert.rejects(api.next("CET351"), (e: unknown) => e instanceof ApiError && e.status === 409 && e.code === "consent_required" && e.details?.course_id === "CET351");
  assert.equal(calls, 1);
});

test("non-JSON errors and empty logout responses are handled", async () => {
  const api = createApiClient({ readCookie: () => "csrftoken=token", fetch: async (path) => path === "/api/v1/auth/logout" ? new Response(null, { status: 204 }) : new Response("upstream unavailable", { status: 503 }) });
  await assert.rejects(api.me(), (e: unknown) => e instanceof ApiError && e.status === 503);
  assert.equal(await api.logout(), undefined);
});
