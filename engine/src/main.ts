// Engine entry. Env: ENGINE_DATABASE_URL (role notch_engine), ENGINE_MODEL (fake|gemini),
// NOTCH_TENANT_ID (default notch, D5). Gemini settings and the key stay in the engine env only.
// `--once` processes every ready job and exits (tests, cron); otherwise it runs until stopped.
import { installDatabase } from "./database";
import { createModelClient, useEverywhere } from "./model";
import { runForever, runReady } from "./worker";

const url = process.env.ENGINE_DATABASE_URL;
if (!url) throw new Error("ENGINE_DATABASE_URL is required");
const sql = installDatabase(url);
const model = createModelClient();
useEverywhere(model);
const worker = { sql, tenantId: process.env.NOTCH_TENANT_ID || "notch", model };

if (process.argv.includes("--once")) {
  const count = await runReady(worker);
  console.log(`engine: ${count} job(s) processed`);
  await sql.end();
} else {
  await runForever(worker, url);
}
