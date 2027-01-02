# Repository and Deployment Setup

Use this runbook to configure GitHub Actions, Vercel, and Supabase Auth for the Clinic Dashboard.

## GitHub

The repository is public and uses `main` as its default branch.

Available and configured:

- GitHub Actions checks for CI, PR gates, workflow security, deep quality, and Vercel preview deployment
- Dependency Review for pull requests, failing on high-severity dependency changes
- GitHub secret scanning and push protection
- An active production ruleset for `main` that requires pull requests, blocks deletion and non-fast-forward updates, and
  enforces the configured code-scanning and code-quality thresholds
- Read-only default `GITHUB_TOKEN` permissions
- Squash merges only
- Automatic deletion of merged branches
- Repository-level Actions secrets and variables
- Dependabot version and security updates with separate patch and minor groups; major updates remain individual pull requests
- Native squash auto-merge may be enabled for verified patch-only Dependabot pull requests under the [Review Gate exception](../.codex/skills/review-gate/SKILL.md#dependabot-patch-exception). Future pull requests are not enrolled automatically.

Available but advisory:

- The production ruleset does not require an approving review; the team can merge after the required automated checks
  pass.

## Repository Actions Configuration

Repository secrets:

- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`
- `VERCEL_TOKEN`

Repository variables:

- `VERCEL_DEPLOYMENTS_ENABLED=true`
- `VERCEL_PRODUCTION_DEPLOYMENTS_ENABLED=true`
- `DEPENDENCY_REVIEW_ENABLED=true`
- `CODEQL_ADVANCED_ENABLED=true` only after the [controlled CodeQL cutover](engineering/ci-path-routing.md#codeql-cutover)

The pull-request Preview workflow accepts only non-draft, same-repository, non-Dependabot pull requests and publishes
only the generated temporary deployment URL. Both PR and Main Preview deploy only for deploy-relevant changes;
documentation and test-only changes skip deployment. A manual Main Preview run forces a deployment.

### Joint Production release

The [Dashboard workflow](../.github/workflows/platform-release-deploy.yml) requires the platform release GitHub App
as both dispatcher and rerun actor. It passes the frozen `target_sha`, shared `platform_version`, `plan_digest`
and `stage_protocol` unchanged to the
[pinned reusable workflow](https://github.com/findmydoc-platform/platform-release/blob/befb36ef661fbbfb84269bad90a441574af4bd24/.github/workflows/reusable-deploy-dashboard.yml).
Both applications must pin the same release automation commit on `main` and at their frozen revisions.

With `stage-v1`, the reusable workflow requires a successful CI run for the frozen Dashboard commit on `main`.
It stages the Production deployment without moving the domain and uploads a receipt for that attempt. Protect
generated deployment URLs and other access paths before staging. The authorized operator must verify both
receipts and all release prerequisites before promoting the Website and Dashboard together.

Before promotion, test the pair currently serving the [required Production domains](../src/lib/env.ts)
with the intended protection in place. From the Dashboard server at `clinics.findmydoc.eu`, verify that the
Website API at `findmydoc.eu` accepts an authorized clinic-scoped read and denies the same read without
authorization. Record both deployment IDs and versions for each request. Confirm both outcomes at the
Website API. A browser check, a protection page or a local Dashboard error cannot prove either outcome.

Keep the current pair active until both checks pass. The
[deployment access helper](../src/lib/website-deployment-access.ts) adds credentials only for Website Preview.
Never reuse Preview credentials in Production.

After promotion, keep protection in place. Verify both domains against the new deployment IDs in the receipts.
Repeat both API checks through the same domains and record both new IDs and versions for each request before
confirming routing. Follow the
[joint release procedure](https://github.com/findmydoc-platform/platform-release/blob/befb36ef661fbbfb84269bad90a441574af4bd24/README.md#stage-both-production-deployments)
to confirm routing or resume an interrupted release.

## Vercel

- Team: `findmydoc`
- Project: `clinic-dashboard`
- Framework: Next.js
- Node.js: 24.x
- Automatic Git deployments: disabled
- Vercel Deployment Protection: disabled; the application uses its own server-side Supabase authentication boundary
- Pull-request Preview deployments: enabled through GitHub Actions with generated temporary URLs
- Main Preview deployments: enabled through GitHub Actions with the stable `clinics.preview.findmydoc.eu` alias
- Production deployments: enabled only through the central platform release

Creating, linking, or deploying to another Vercel project requires explicit user approval.

The application requires `SUPABASE_URL`, `EXPECTED_SUPABASE_PROJECT_REF`, `SUPABASE_PUBLISHABLE_KEY`,
`PAYLOAD_API_URL`, `DASHBOARD_ORIGIN`, and `CSRF_SIGNING_SECRET` in Vercel preview and production. Preview uses Staging
Supabase, `https://preview.findmydoc.eu`, and the stable Clinic Dashboard origin
`https://clinics.preview.findmydoc.eu`; production uses Production Supabase plus
`https://findmydoc.eu` and `https://clinics.findmydoc.eu`. `SUPABASE_URL` must match the expected project reference
exactly. The environment validator fails closed for missing, insecure, or cross-environment values. Vercel Deployment
Protection remains an optional additional layer.

Website Preview access requires the Website project's Trusted Sources rule to allow the `clinic-dashboard` caller's
Preview runtime. Enable OIDC Federation for that caller and verify its effective issuer mode. Server transports use
the current Function invocation identity, not `VERCEL_OIDC_TOKEN` saved from a build. The only protected target is the
exact `https://preview.findmydoc.eu` origin, regardless of whether the Dashboard is reached through its stable alias
or a generated Preview URL.

If runtime OIDC is unavailable, optional server-only `WEBSITE_PREVIEW_PROTECTION_BYPASS` must contain an independently
revocable automation bypass issued by the Website target project. Set it through the approved environment workflow,
never through a public variable or repository file. OIDC takes precedence when available. Revoke the fallback at its
Website owner and remove the Dashboard copy when it is no longer needed.

Release this transport before enabling Website Deployment Protection. A protected Website response must still satisfy
the existing application bearer or auth-action HMAC contract. Verify protected reachability once from the real Preview
Dashboard runtime, including bootstrap, an ordinary clinic-scoped provider request, an auth action and private media.
Source code and isolated transport tests do not establish that the target trust rule or deployed access works.

Server-side exception capture uses `POSTHOG_PROJECT_API_KEY` and `POSTHOG_HOST` as protected deployment configuration;
neither is a `NEXT_PUBLIC_*` variable. The workflow supplies `DEPLOYMENT_ENVIRONMENT` and a full
`DEPLOYMENT_COMMIT_SHA` to the build and deployment runtime. Central Production additionally supplies the shared
`RELEASE_VERSION` in `vX.Y.Z` form; Preview does not set a release version. These values are deployment-scoped, rather
than durable Vercel project variables.

Server exceptions use `application=dashboard` and `server:dashboard` as their fixed server identity. Development and
tests do not create a PostHog client or send telemetry; they emit the sanitized exception context as
`telemetry.posthog.exception_local`. The context excludes headers, cookies, credentials, and URL query parameters.

Next.js requires asynchronous work in `onRequestError` to be awaited. Exception capture therefore has a fixed 1.5-second
budget, catches every telemetry failure, and never changes the original error status or body. A slow telemetry provider can
delay completion of an already failing request only until that budget expires.

Server exception capture is a documented temporary exception to the usual telemetry privacy boundary. The original
exception object, message, and stack are intentionally preserved in PostHog and local server logs, even though the
project has not yet defined sensitive exception content or a redaction contract. This can transmit confidential data.
Developers must therefore not add secrets, access credentials, patient data, medical free text, or raw request data to
exception messages. The exception applies only to diagnosis output, not to business-event properties. Treat any real
exposure as a telemetry privacy defect and use it to define and enforce the capture boundary.

Vercel provides server-only `VERCEL_URL` for the current deployment. Preview requests may use that origin only when the
hostname matches `clinic-dashboard-*-findmydoc.vercel.app`, and the browser `Origin` must equal the request URL origin.
The exact stable Main Preview origin is `https://clinics.preview.findmydoc.eu`. Do not add a manual `NEXT_PUBLIC_*`
deployment URL.

The Main Preview workflow deploys only `refs/heads/main`, verifies that Vercel created a Preview target, assigns the
stable alias, and verifies that the alias resolves to the deployment created by the same workflow run. GoDaddy owns
the external DNS record. Until that record points to Vercel, the generated deployment URL remains the verification
surface.

## Supabase Auth consumer origins

The Dashboard uses Staging Auth in Preview. The Preview redirect allowlist includes:

- `https://clinic-dashboard-*-findmydoc.vercel.app/**`
- `https://clinics.preview.findmydoc.eu/**`

The Production Dashboard uses `https://clinics.findmydoc.eu` and exact Auth callback redirects. Ops owns hosted Auth
routing and native mail suppression. Use the [Ops Supabase Auth runbook](https://github.com/findmydoc-platform/ops/blob/9991351/docs/supabase-auth-config.md)
for configuration and reconciliation (private repository, GitHub access required). The Website and Lettermint own
transactional email delivery.

The dedicated team-scoped Vercel token is handed to GitHub through the clipboard or standard input. Never paste it into issues, pull requests, shell arguments, files, or logs.

## Production Domain

The Production origin is `https://clinics.findmydoc.eu`. Verify that the external DNS record resolves to the assigned Production deployment when configuring the domain. Use the central release records to identify the deployed revision.

## Acceptance

Before handoff:

1. Follow the [repository validation policy](../README.md#validation).
2. Confirm all six required pull-request checks have valid results, including skips, and code-scanning rules are satisfied.
3. Confirm the Preview URL reaches the Dashboard login and requires a verified session for staff pages.
4. Confirm pull requests retain generated temporary Preview URLs.
5. Confirm the Main Preview workflow deploys only `main` and moves `clinics.preview.findmydoc.eu` to that exact Preview.
6. Confirm that only the central platform release can stage the frozen Dashboard commit with the shared version.
   Keep both domains on the current deployments until the [preflight checks](#joint-production-release) pass
   and the operator has approval to promote both applications. Verify both new domain targets and repeat the
   API checks before confirming routing.
