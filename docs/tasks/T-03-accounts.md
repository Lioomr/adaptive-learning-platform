# T-03 Accounts, auth, consent, permissions

Goal: `/auth/*`, `/me`, `/consent`, and DRF permission classes. See `permissions.md` and `openapi.yaml`.

Do: `nb_account` (custom user linked to `users.id`), session login with CSRF, `ConsentRecord` and `Learner`, permission classes (`IsCourseStudent`, `IsCourseInstructor` with `can_review`/`can_publish`, `IsAssignedAdvisor`), the 404-not-403 rule, and an audit helper.

Done when: a generated role × endpoint matrix test passes for every endpoint that exists so far; a withdrawn consent blocks event writes with 409; passwords are never logged.
