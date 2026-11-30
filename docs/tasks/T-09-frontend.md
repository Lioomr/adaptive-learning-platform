# T-09 Frontend cut-over

Goal: replace the localStorage store with an API client behind a flag `NEXT_PUBLIC_API_MODE=live|demo`. Keep demo mode until the Playwright suites pass in live mode. Port the reference UI pieces (`CourseConceptMap`, `SourceViewer`, `KnowledgeTree`, build review) as features that call `/api/v1`; do not copy their API routes.

Done when: the student and advisor Playwright suites pass against the Django API, CSRF is handled, and no learning data is kept in localStorage in live mode.
