# T-03 Accounts, auth, consent, permissions

Goal: `/auth/*`, `/me`, `/consent`, and DRF permission classes. See `permissions.md` and `openapi.yaml`.

Do: `nb_account` (custom user linked to `users.id`), session login with CSRF, `ConsentRecord` and `Learner`, permission classes (`IsCourseStudent`, `IsCourseInstructor` with `can_review`/`can_publish`, `IsAssignedAdvisor`), the 404-not-403 rule, and an audit helper.

Done when: a generated role × endpoint matrix test passes for every endpoint that exists so far; a withdrawn consent blocks event writes with 409; passwords are never logged.

Added after the P2 plan review (D25, effort policy):
- `AUTH_USER_MODEL` must point at the new account model **before** `apps.accounts` migrations are created. The manager sets it in `config/settings/base.py` as a shared-file commit before T-03 starts; development databases are disposable, so a reset is fine.
- Provisioning is staff-only: Django admin plus the `create_account` management command (D25). No registration, invite or email-reset endpoints.
- Login: Django password validators; throttle login attempts (429 `rate_limited`, with `Retry-After`).
- Reviewers must try: another user's course, another advisee, unauthenticated calls to every endpoint added, a withdrawn learner writing events (409), `WITHDRAWAL_POLICY` set to each of delink, delete, retain.
- Withdrawal (`POST /consent`, action withdraw): implement the three policies exactly as `event-schema.md` "Withdrawal policies" (D14a); `delink` and `retain` active, `delete` active only when T-06 registers the erase hook, otherwise a loud configuration error with a test using a fake hook. Default `delink`; unknown value fails at startup.
