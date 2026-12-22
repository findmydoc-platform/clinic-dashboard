# Security Policy

## Reporting

Do not open public issues for vulnerabilities or suspected data exposure. Use GitHub Private Vulnerability Reporting when available and the internal security contact otherwise.

## Current Security Posture

- The public auth and health routes are inventoried in `src/lib/security/public-routes.ts`; all other application pages require a Supabase session or approved Payload bootstrap.
- All application responses and metadata use `noindex`; `robots.txt` disallows crawling.
- Supabase session material stays in host-bound, `HttpOnly`, `SameSite=Lax` cookies. Browser code receives no access or refresh token and creates no Supabase browser client.
- Auth mutations require an exact trusted origin and signed CSRF proof. JSON requests use the CSRF header. Session recovery uses a bounded URL-encoded form and a `csrf` field. Auth and session responses are private and uncached.
- Server-only providers use scoped Website endpoints, reject redirects and validate responses. Business requests use the verified session token. Account actions use the [signed protocol](docs/authentication-and-bff.md#website-owned-invitation-and-recovery).
- The Dashboard processes private clinic data without a durable business data store, direct database access, service-role credentials or a generic Payload proxy.
- GitHub Actions use read-only permissions by default and pin third-party actions to commit SHAs.
- Vercel credentials are repository secrets and are never available to fork pull requests or Dependabot.
- Production delivery runs through the joint platform release.

## Access Boundary

Payload determines personal eligibility, clinic assignments and capabilities. An eligible person with no available clinics gets a restricted workspace. Each clinic operation requires current authorization for that target. A bootstrap `401` allows one refresh and retry. A second `401` or confirmed invalid session ends access. A `403`, a `503` or an uncertain refresh failure preserves the session and grants no clinic data.

## Pull request checks

The public repository enforces the checks and scan rules listed under [Delivery](README.md#delivery).
