# Admin Portal

The Next.js administrator portal is available at `/admin` when the frontend is running in Live mode. It uses the existing same-origin Django session and CSRF flow; it does not read demo fixtures.

## Provision the first administrator

Do not commit a default password or place credentials in frontend environment variables. On the server connected to the intended database, run:

```bash
python manage.py create_admin_user --email admin@your-domain.example
```

The command securely prompts for a password, validates it with Django's configured password validators, and creates a Django superuser with a synthetic reference ID. It does not create a student, instructor, or advisor membership. The login username is the email address supplied to the command.

For a temporary account, use a unique password from a password manager and rotate or delete the account after the handoff. The command refuses to overwrite an existing account.

## Frontend configuration

Build and run the Next.js app with:

```bash
NEXT_PUBLIC_API_MODE=live
NOTCH_API_PROXY_TARGET=http://127.0.0.1:8000
```

The frontend and Django API must be served behind the same site/origin in production so session cookies and CSRF protection work. Open `/admin`.

## API

All endpoints are under `/api/v1`:

- `GET /auth/csrf` — obtain the CSRF cookie.
- `POST /admin/auth/login` — authenticate an active Django staff/superuser account.
- `POST /admin/auth/logout` — end the administrator session.
- `GET /admin/me` — current administrator identity.
- `GET /admin/students?offset=0&limit=50` — paginated student directory.
- `GET /admin/instructors?offset=0&limit=50` — paginated instructor directory.

Directory endpoints require an authenticated Django account with `is_staff` or `is_superuser`. They are read-only and query the tenant-scoped reference memberships, users, course access and account email mapping. Inactive memberships remain visible with an inactive status. The API never returns passwords, session tokens, or private learner activity.

## Scope

This phase implements authentication and read-only student/instructor directories only. It does not implement editing, deletion, course assignment, or changes to the existing Student, Instructor, and Advisor portal routes or role contracts.
