// The reference server modules the engine runs in place (D3, engine-jobs.md). Imported, never copied.
export { AppError } from "../../reference/tilwa/src/server/errors";
export { SourceError } from "../../reference/tilwa/src/server/sources";
export { GeminiGateway, providerError, type ModelGateway, type ModelRequest } from "../../reference/tilwa/src/server/ai";
export { db } from "../../reference/tilwa/src/server/db";
export type { AuthContext, Role } from "../../reference/tilwa/src/server/auth";
export { changeJob, drainCourse } from "../../reference/tilwa/src/server/build-jobs";
export { extractStep } from "../../reference/tilwa/src/server/prerequisites";
