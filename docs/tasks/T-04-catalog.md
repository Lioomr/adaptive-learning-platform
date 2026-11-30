# T-04 Catalog

Goal: faculty → major → course, study map, course prerequisites. Port `reference/tilwa/src/server/catalog.ts` (`catalog`, `catalogAction`, `unionTree`, `FINISHED_SHARE`).

Also: management command `import_reference_course CET351` that loads the course content already defined by the reference (`src/server/domain-seed.ts`, `pilot/`) into the shared DB. No invented data (D6).

Done when: tests derived from `reference/tilwa/tests/catalog.test.ts` pass and prerequisite cycles are rejected.
