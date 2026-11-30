# AGENTS.md — rules for every agent working in this repo

You are one of several agents building the Django backend on branch `integration/backend`. A **manager** agent assigns your task. The **CEO** (the product owner and the lead architect) owns contracts and decisions. Follow this file exactly; it overrides your habits.

## 1. Contract first, never invent

1. Read, in this order, before writing code: your task file in `docs/tasks/`, `docs/backend/decisions.md`, then only the contract files your task names (`data-model.md`, `permissions.md`, `engine-jobs.md`, `openapi.yaml`).
2. If a contract is silent, ambiguous, or contradicts the code or another contract: **stop and report it**. Do not guess, do not "fix" the contract, do not pick a default.
3. You may not edit anything under `docs/backend/`, `docs/tasks/`, `reference/`, or `AGENTS.md`. Contract changes are requested in your report; the manager takes them to the CEO.
4. `reference/tilwa/` is a read-only copy of another team's repo. Use it as a spec and test oracle. Never edit it, never import it at runtime except where `docs/backend/engine-jobs.md` says the engine builds from it.
5. Stay inside the paths your task owns. Shared files (`config/settings*`, `config/urls.py`, `requirements.txt`, CI workflows outside your task) are changed only by the manager; ask in your report.

## 2. Prove it with tests

1. Write the test first. It must fail before your change and pass after. Report both.
2. Never report "done" without the exact command you ran and its real output tail (pass/fail counts). "Should work" is not a result.
3. Run the whole affected suite, not only your new test. Run `ruff check` and `python manage.py check`.
4. If a test is flaky or you skipped something, say so. Never weaken or delete a test to make it pass.
5. Run tests in the project virtual environment built from `requirements*.txt` (Django 5.2 LTS is pinned; a global Django 6.x on the host does not count as a passing run). If no `.venv` exists, ask the manager to create it.
6. Use the local Postgres 18 database named for your task (`notch_<task>`, e.g. `notch_t01`). Never share one database between two running agents.

## 3. Token discipline (Graphify)

1. A code graph lives in `graphify-out/graph.json` (built locally, git-ignored). Query it **before** reading files, then open only the files the answer points to. Prefer exact lookups: `scripts/graphify explain "<symbol or table>"`, `scripts/graphify path "A" "B"`, `scripts/graphify affected "<symbol>"`. Use `scripts/graphify query "<question>" --budget 800` only for broad orientation; it is noisy on generic words.
2. The graph covers code and SQL, not our Markdown contracts. Contracts are read from `docs/backend/` directly. Refresh your worktree's graph with `scripts/graphify update .` (no LLM, a few seconds) after pulling or finishing a change. Always call Graphify through `scripts/graphify` (never a bare `graphify`): it pins the right version and keeps other projects on this machine untouched. Its harmless warning "skill at ... is from graphify 0.8.18" can be ignored. The graph is per project (`graphify-out/` in your worktree); never use `--global`, never point `--graph` at another project's folder. Do not run `graphify install`, `graphify <platform> install`, or hook installers: they edit AGENTS.md, CLAUDE.md or global config.
3. Do not read whole large files, `node_modules`, lock files, or `reference/tilwa/docs/evidence/`.
4. Keep reports short and structured (section 6). Do not paste large diffs or logs into reports.

## 4. Non-negotiable safety baseline

1. Never print, log, commit, or quote values from `.env`, connection strings, passwords, or API keys. Refer to variable names only.
2. Never push to `main`. Never force-push. Never write to the Neon database (`NEON_DEV_URL`) unless the manager relays an explicit CEO approval; Neon is for read-only parity checks by default.
3. No answer text, elapsed time, names, or emails in learning data (decision D9). Tests assert this.
4. Do not install new global tools or add dependencies without the manager's instruction.
5. Do not answer another agent's approval prompt, and do not bypass a denied permission.

## 5. Working conventions

- Language: code, comments, commits, docs in English. User-facing content fields are bilingual pairs `*_ar` / `*_en` (D11).
- Git: work in your own worktree on branch `backend/T-xx-short-name`, commit small with clear messages, open a PR into `integration/backend`. QA reviews; the manager merges after tests pass. Nothing reaches `main` without the CEO.
- Stack: Python 3.14, Django 5.2, DRF, Postgres 18, session auth + CSRF, single institution with the fixed tenant `NOTCH_TENANT_ID`. Their tables are unmanaged models; our tables are prefixed `nb_`.
- Style: keep functions small, pure domain logic free of Django imports, no dead code, no speculative features.

## 6. Report format (your last message)

```
TASK: T-xx
STATUS: done | blocked | partial
CHANGED: <paths>
TESTS: <command> -> <result>   (before-fix result if applicable)
DEVIATIONS: <none | list>
CONTRACT QUESTIONS: <none | list, each with the exact contract line>
RISKS / NOT VERIFIED: <none | list>
```

Stop after reporting. Do not start the next task.
