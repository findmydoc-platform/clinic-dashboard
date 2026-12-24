# Clinic Dashboard Authentication and BFF Architecture

> **Canonical decision:**
> [Platform ADR 026](https://github.com/findmydoc-platform/platform-architecture/blob/main/decisions/026-adr-standalone-clinic-dashboard-bff-architecture.md)
>
> **Paired website architecture:**
> [Clinic Dashboard application and API architecture](https://github.com/findmydoc-platform/website/blob/main/docs/integrations/clinic-dashboard-api.md)
>
> **Dashboard live-domain composition:**
> [ADR 0003: Domain Data Provider Composition](adr/0003-domain-data-provider-composition.md)
>
> **Repository responsibility:** This repository owns the Dashboard BFF, session cookies, password login, explicitly confirmed TokenHash callbacks,
> refresh and logout, server-only Payload client, capability-specific Route Handlers, environment validation, and
> user-facing auth and upstream-error states. The website repository owns Payload authentication, authorization,
> business endpoints, and DTO contracts.
>
> **Synchronization rule:** Shared routes, DTOs, error semantics, environment assumptions, and security controls must
> be updated in both architecture documents within the same implementation change. Neither repository may infer a new
> cross-repository contract from runtime code alone.

## Runtime Status and Scope

Normal mode selects Payload domain providers in the [server composition](../src/features/clinic-dashboard/data-provider-composition.ts).
The [workspace loader](../src/features/clinic-dashboard/server.ts) combines source-backed results with presentation
fixtures. [Environment validation](../src/lib/env.ts) restricts Controlled providers to local and test use. The
[local inquiry acceptance lane](testing/inquiry-communication-adoption.md) uses a loopback Payload adapter with
controlled authentication.

Use the deployment record to identify the running revision, then verify the capability against the authorized runtime
in that environment. Source wiring, successful builds, fixtures, and Preview results cannot establish a Production
capability. [Dashboard PR #243](https://github.com/findmydoc-platform/clinic-dashboard/pull/243) and
[Website PR #2186](https://github.com/findmydoc-platform/website/pull/2186) record the paired source rollout. The
[pinned October 2026 verification record](https://github.com/findmydoc-platform/clinic-dashboard/blob/39d0e06ab100fbac472bf7aad2e837e8620ea1da/docs/authentication-and-bff.md#runtime-status-and-scope)
lists the tested capabilities and their evidence limits.

- Notifications acceptance: [Preview #210](https://github.com/findmydoc-platform/clinic-dashboard/issues/210) and
  [Production #211](https://github.com/findmydoc-platform/clinic-dashboard/issues/211).
- Group access acceptance: [Preview #239](https://github.com/findmydoc-platform/clinic-dashboard/issues/239) and
  [Production #240](https://github.com/findmydoc-platform/clinic-dashboard/issues/240).
- Reporting verification and cleanup: [#305](https://github.com/findmydoc-platform/clinic-dashboard/issues/305).
  See the [reporting frontend contract](engineering/reporting-frontend-contract.md) for Dashboard behavior.

## Target Request Shape

```text
Dashboard Browser
  -> React Server Component or same-origin Route Handler
  -> root server composition with current Supabase access token
  -> domain-specific server-only provider
  -> exact Payload request sequence
  -> Payload REST or focused custom endpoint
  -> current clinicStaff authorization and purpose-specific DTO
```

React Server Components call the server-only data layer directly. They never call the application's Route Handlers over
HTTP. Client Components call only capability-specific same-origin routes. A browser request cannot select an arbitrary
Payload path, collection, query, actor, clinic, or authorization scope.

## Module Boundaries

The architecture keeps these responsibilities separate:

| Module                       | Responsibility                                                                                                                 | Prohibited responsibility                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Environment contract         | Validate Dashboard origin, exact Supabase project URL, publishable key, Payload API URL, and environment pairing at startup.   | Deriving trust from an unchecked request `Host` header.                                  |
| Server Supabase factory      | Create one cookie-aware client per request and expose login, callback, refresh, logout, and current-session operations.        | Global clients, browser clients, service-role operations, or shared user state.          |
| Session cookie adapter       | Read request cookies and apply session changes and private cache headers to the final response.                                | Exposing access or refresh tokens to Client Components.                                  |
| Domain provider composition  | Bind a verified token request-locally and select each approved domain's Controlled or Payload provider in one place.           | Dynamic registration, route logic, automatic fallback, or Controlled data when deployed. |
| Domain provider contract     | Expose meaningful typed reads and changes with closed sanitized results for one live domain.                                   | Transport sequences, UI state, raw upstream documents, or broad repository operations.   |
| Server-only provider adapter | Send the current access token to exact Payload resources, validate responses, minimize DTOs, and map upstream failures.        | Direct database access or accepting browser-provided Payload paths.                      |
| Dashboard server composition | Combine the demo workspace with authorized domain results for React Server Components.                                         | Persistent caching or internal HTTP calls to Route Handlers.                             |
| Route Handlers               | Compose one shared mutation guard for session, input, exact origin, session-bound HMAC-CSRF, and capability-specific commands. | Reimplementing Payload tenant or permission decisions or duplicating provider logic.     |

Server-only modules must use the framework's server-only boundary and must never be imported by Client Components or
Storybook.

## Session and Cookie Contract

- Supabase owns the access and refresh session.
- The Dashboard stores session material only in host-bound cookies with `HttpOnly`, `Path=/`, and no `Domain`
  attribute. Deployed environments require `Secure`; `SameSite=Lax` supports top-level email callbacks.
- The cookie adapter keeps successful rotations together, including cleanup of obsolete chunks. During a temporary
  outage it discards a standalone session deletion from the provider. Cache headers still apply.
- Any response that reads, refreshes, establishes, or clears a session uses `Cache-Control: private, no-store`, with
  compatible `Pragma` and `Expires` headers where required.
- Supabase and request-specific state are created per request. No module-level user client or session cache exists.
- Browser application code receives neither access nor refresh token and creates no Supabase browser client.
- A Payload `401` allows one refresh and retry. A second `401`, a confirmed invalid session or a successful check
  with no session leads to login. A Payload `403` or `503` preserves the session.

## Authentication Routes

### Initial page recovery and writable requests

The Proxy verifies the Supabase session before a protected page renders. Supabase may renew an expired session during
that verification; this is separate from the explicit recovery triggered by a Payload bootstrap `401`.

If verification fails temporarily with a session cookie present, the Proxy keeps the cookie and redirects protected
page requests to `/access?state=temporarily-unavailable`. The access page rechecks the session independently. A
continuing outage shows the retry action without loading clinic data or redirecting again. A cookie alone never
grants access. An absent session or a confirmed invalid token, including Supabase's `invalid_jwt`, leads to login.

For API `POST`, `PUT`, `PATCH`, and `DELETE`, the Proxy preserves the incoming auth cookies. The owning Route Handler
checks submitted origin and session-bound CSRF before verifying or refreshing the current session and authorizing
the command. A session refresh therefore cannot invalidate that same request's already submitted CSRF proof.

The initial React Server Component reads Payload directly through the server-only data layer. A missing verified session
goes to login. A valid clinic session rejected by Payload returns the internal `recovery-required` state and redirects to
the protected `/auth/session/recover` page. Server rendering neither writes cookies nor calls Dashboard Route Handlers
over HTTP.

The recovery page submits one same-origin form POST to `/api/auth/session/recover`. With JavaScript disabled, the user
selects Continue. The central mutation guard validates the exact origin and the session-bound HMAC-CSRF cookie against
the submitted `csrf` field. Only `attempt`, `csrf`, `mode` (`refresh` or `clear`) and `next` are accepted.
The [return target parser](../src/features/clinic-dashboard/auth/model/auth.ts) permits the root, a validated inquiry link,
a clinic and section, or an exact clinic inquiry or review link. Duplicate fields and bodies over 8 KiB are rejected.
Both routes require authentication. The Proxy forwards new CSRF cookies to the server render and the browser.

In `refresh` mode, the handler verifies the clinic session, explicitly refreshes once, and retries the bootstrap once
with the new token. Approval returns a private `303` to the destination with a signed `sessionRecovery` marker. Its HMAC
binds the verified principal, renewed access token, canonical destination, and a five-minute expiry. It grants no access.
If the following initial read receives another Payload `401`, the page passes this marker as `attempt` in `clear` mode.
Only a valid marker authorizes terminal cookie cleanup and login, without another refresh or bootstrap request. An absent,
forged, expired, or mismatched marker uses the normal refresh flow; URL parameters alone cannot authorize logout.
Login return destinations discard the
parameter. After the approved workspace mounts, it removes the marker from browser history without another server read,
so a later page reload can recover a new session failure. Without JavaScript the marker remains in the returned URL.
This prevents automatic recovery loops. A confirmed `403` or Payload outage preserves the session and opens
the existing access or temporary-service state.

Writable bootstrap and capability Route Handlers also retry once. A timeout, an unexpected provider error or a failed
verification during recovery blocks access and allows another attempt. The recovery form redirects to
`/access?state=temporarily-unavailable`. The bootstrap API returns `503`. Neither signs the user out. For a confirmed
invalid session, recovery expires every incoming Dashboard auth-cookie chunk even if local sign-out fails.

The Dashboard owns these same-origin contracts:

| Route                                                | Method                   | Contract                                                                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/auth/login`                                    | `POST`                   | Validate email, password, CSRF, exact origin, and the fixed internal destination; call `signInWithPassword` server-side and return a controlled redirect.                                                                                     |
| `/auth/callback`                                     | `GET`                    | Validate the bounded flow and Website action reference through `validateAction`, without consuming the Supabase token; store the signed ten-minute pending context and redirect to the fixed confirmation page.                               |
| `/api/auth/callback`                                 | `POST`                   | Validate same-origin CSRF, perform `verifyOtp`, retain the verified session, and call Website `confirmAction`. Signed subject-and-flow state resumes Website failures without consuming the token again.                                      |
| `/api/auth/password/reset`                           | `POST`                   | Forward only the email and Vercel-controlled original IP through Website `requestRecovery`; always return the neutral `202` acceptance for syntactically valid requests.                                                                      |
| Invite/reset completion                              | `POST`                   | Require the verified session and matching confirmed grant, forward the password to Website `completeAction`, and clear state/sign out only after Website completion succeeds. Exact uncertain retries preserve the original request envelope. |
| `/api/auth/reauthenticate`                           | `POST`                   | Verify the current clinic session, inquiry read capability and password before disclosing protected contact details. The renewed identity must match.                                                                                         |
| `/api/auth/logout`                                   | `POST`                   | Validate origin and CSRF, revoke the Supabase session as supported, clear local session cookies, and return a controlled login destination.                                                                                                   |
| `/auth/session/recover`                              | `GET`                    | Render the protected recovery form with one automatic submission or a Continue action without JavaScript.                                                                                                                                     |
| `/api/auth/session/recover`                          | `POST`                   | Validate the bounded form, origin and session-bound CSRF; refresh and retry once or verify and clear without refresh; propagate cookies through a private `303`.                                                                              |
| `/api/dashboard/bootstrap`                           | `GET`                    | Return the person-scoped `clinic-scope-v1` DTO for client-side refreshes. React Server Components call the same server data function directly instead.                                                                                        |
| `/api/dashboard/clinics/:clinicId/clinic-treatments` | `GET` / `POST` / `PATCH` | Read clinic offers, add an inactive offer, or change its details, EUR estimate and availability. The server verifies the clinic.                                                                                                              |
| `/api/dashboard/clinics/:clinicId/gallery`           | `GET` / `PUT`            | Read or atomically save the assigned clinic's ordered public gallery against its current revision.                                                                                                                                            |
| `/api/dashboard/clinics/:clinicId/gallery/media`     | `POST`                   | Upload one private clinic-owned draft image through a verified multipart request.                                                                                                                                                             |
| `/api/dashboard/clinics/:clinicId/gallery/discard`   | `POST`                   | Schedule deletion of selected clinic-owned drafts that were not saved.                                                                                                                                                                        |
| `/api/dashboard/clinics/:clinicId/gallery/image`     | `GET`                    | Stream an authorized clinic-media file through the same-origin private BFF without exposing Payload credentials or draft URLs to the browser.                                                                                                 |
| `/api/dashboard/clinics/{clinicId}/inquiries/appeal` | `POST`                   | Submit only `{ caseId, text }` through the current clinic session, shared mutation guard, and `clinic-inquiries:view` capability. No browser-supplied actor, clinic, revision, or replay key is accepted.                                     |

Refresh is primarily a server-session utility used before authenticated Payload calls. A separate public refresh route
is unnecessary unless a later UI flow demonstrates the need. Callback and login failures return sanitized error codes;
they never return Supabase response bodies, token hashes, or provider details to application UI.

The Vercel project applies fixed-window, IP-keyed WAF limits before the application: 20 login requests per minute and
five password-reset requests per hour. Route handlers additionally reject authentication request bodies larger than
8 KiB before JSON parsing. The WAF limits are project configuration, not an application-memory counter.

### Website-owned invitation and recovery

The Dashboard consumes the [Website auth-action protocol v1](https://github.com/findmydoc-platform/website/blob/8f5ccae84c3c0ce15b8d81d68377eec83f97557d/docs/integrations/auth-action-protocol.md).
That merged contract owns action references, current principal eligibility, lifecycle transitions, original-IP recovery
admission, recipients, the catalog, Outbox, Lettermint and the templates package version. Dashboard
owns no mail sender, action store, delivery retry system or service-role credential.

The server-only client signs exact JSON request bytes with an environment-specific service HMAC. It rejects redirects,
bounds response bodies to 2 KiB, uses a ten-second request deadline and accepts only the versioned closed result for
the requested operation. Dashboard receives no reference signing key. A browser-supplied action ID or destination
cannot replace the opaque `actionRef`. The existing Website invitation URL omits `next`; Dashboard derives the fixed
invitation completion route from `type`. Recovery URLs may carry the matching fixed `next`. The legacy `authActionId`
query field is ignored and never grants authority. Duplicate or unrelated query parameters are rejected.

An operator-renewed local initial invitation can carry `type=invite&token_type=recovery`: Supabase cannot invite an
already confirmed identity again. `token_type` is an untrusted transport hint, never business authority. Callback GET
sends it to Website `validateAction`, which checks the persisted action's transport and signed invitation reference.
Only a valid response authorizes the signed pending context. POST verifies the fresh recovery OTP but retains the
invitation business flow and fixed initial-password route. Altered transport is rejected before OTP consumption;
confirmed renewal links can resume only when Website also checks their persisted transport and current same subject.
Existing links omit `token_type` and keep
their wire contract. Deploy the additive Website support first, then this Dashboard support, before executing renewal.

Callback GET calls `validateAction` and neither consumes a Supabase token nor advances action state. An unavailable
validation redirects to login with instructions to reopen the original invitation or recovery email link later.
A valid result
creates the host-only `HttpOnly` pending context and redirects to `/auth/confirm` with only the flow. POST uses the
same-origin CSRF guard, consumes the token through `verifyOtp`, and confirms the action with the verified user's
access token. A temporary Website failure retains a signed `confirming` grant for that subject, flow and action.
The next POST uses the retained session and calls `confirmAction` without another `verifyOtp`. A thrown session-check
error during this continuation returns unavailable and preserves the grant and session; a missing or mismatched
verified session still fails closed. Once Website confirms,
the grant becomes `confirmed`. Signatures bind purpose, environment and configured origin. Pending and completion
contexts expire server-side ten minutes after the original GET; retries do not extend that deadline.
A still-valid, already confirmed invitation can be resumed by reopening its original email link in the same
verified clinic session. Callback GET uses the existing private `confirmAction` with
`resumeConfirmedInvitation: true`; Website requires the invitation to be already confirmed and rechecks its
expiry, current subject and eligible principal without advancing state. The new signed pending context binds that
subject. The CSRF-protected confirmation POST checks the same authority again, does not replay the consumed OTP,
and only then creates a fresh ten-minute completion grant. Recovery and unconfirmed invitations keep their
existing flow. A different or missing session, completed action, or expired invitation cannot resume this way.
Existing durable password-execution claims and uncertain-outcome fences still apply. An already expired initial
invitation requires a separate supported operational renewal; password recovery does not fabricate initial
completion evidence. A callback that
fails structurally or receives the Website's closed rejection shows the same invalid-or-expired public state.

The approved update-before-lifecycle-completion requirement uses the Website's existing password-completion boundary.
Dashboard forwards `{ actionRef, flow, accessToken, password }` to `completeAction`. Website performs and observes one
ordinary authenticated Supabase user password PUT before committing the lifecycle completion. Dashboard performs no
second `updateUser` call and sends no password-success boolean or AMR proof. The Website atomically completes the action
and revokes competing eligible Clinic invitation/recovery actions before releasing its subject password claim.
Dashboard signs out Recovery globally, with the existing local fallback, only after Website returns `completed`.
Invitation completion signs out locally. Both flows clear local completion state and return to the existing fixed
`/login?status=invite-complete` or `/login?status=recovery-complete` destination.

A temporary or ambiguous completion result preserves the session and signed grant. The grant carries the original
request ID, timestamp, key version and a purpose-specific HMAC binding of the exact body, including the submitted
password and current access token. It stores neither value. A retry must reconstruct the same body and envelope.
A changed password, changed session token, unavailable original service key or expired five-minute protocol envelope
cannot create a replacement attempt. The UI asks the user to keep the page open, retry with the same password and
contact support if uncertainty persists. Only Website's durable observed-success proof can resume lifecycle work;
an unknown provider outcome never authorizes another password writer. Website's process-crash and reconciliation
limits remain authoritative. A lost Dashboard response can also prevent receipt of its new signed retry state.
These limits require operational verification before hosted activation.

Temporary callback/completion responses apply all Supabase cookie mutations and return CSRF bound to the resulting
cookies. The user can retry from the current page after the token establishes a session. All auth responses remain
private and `no-store`; action references, token hashes, credentials and provider details stay outside UI responses
and logs. Callback redirects and auth JSON responses use `no-referrer`.

`AUTH_ACTION_PROTOCOL_SERVICE_KEYS_JSON` is optional startup configuration so unavailable auth-action integration does
not break existing login or business reads. Auth-action calls fail closed when it is absent or malformed. Its strict
server-only object contains `environment` and a nonempty `service` array of unique versions and secrets of at least
32 characters, current key first. Reference rings and extra properties are rejected. Preview and Production must
match `VERCEL_ENV` and their already validated exact Payload origins; local and unit runtimes use `local` and `test`.
Keep prior service keys through the five-minute exact retry window. Recovery transport additionally requires
`VERCEL=1`, a deployed environment and one valid IP from `x-vercel-forwarded-for`. Other forwarding headers, local
addresses and caller-supplied IP fields never provide a fallback. This follows the [Vercel request-header contract](https://vercel.com/docs/headers/request-headers).
Missing original-IP authority, ineligible accounts and upstream failures all retain the neutral recovery response.

Offline route and wire-contract tests cover HMAC authentication, closed response validation, GET/POST separation,
subject/flow binding, CSRF renewal, fixed routes, confirmation retry and immutable completion retry. Controlled
Storybook/browser evidence covers invitation, recovery, password completion and safe failures without real provider
effects. This establishes source behavior only. No hosted credentials, callback binding, live database execution,
mail delivery, Preview acceptance or Production activation is established by this change.

### Personal group invitation and activation

An authorized Website back-office operator opens an existing Clinic Group and uses **Invite a personal group
manager**. The control sends `POST /api/clinicGroups/:id/personal-invitation` with only `email`, `firstName`, and
`lastName`. The persisted admin/support role authorizes the operation. This native Admin command is not a Dashboard
browser API and does not confer Payload Admin access.

Website reserves one pending personal principal and immutable operator/group origin before any provider effect.
Repeated preparation reconciles that same onboarding identity; an unknown provider result remains unconfirmed and
retryable. Existing local staff, reassignment, reactivation, revocation, and offboarding use their separate workflows.
An approved synchronized group assignment grants no Dashboard access before trusted personal activation.

Delivery uses the existing Website-owned `clinic-invitation` Auth action, signed cross-app protocol, replay handling,
password-completion claim, and environment activation registry. Preparation does not activate delivery. An inactive
environment returns an explicit inactive-delivery result to the operator; no direct provider invitation bypass exists.
The existing Dashboard confirmation/password journey clears its completion grant and returns to login. A subsequent
login obtains a fresh `clinic-scope-v1` bootstrap. Current eligible group clinics open through that response; an empty
set stays on the restricted workspace. Neither the invitation nor a bootstrap snapshot supplies a later grant.

The client-handled login, reset-request, and password-completion forms declare native POST submission so inputs do
not enter navigation URLs before hydration. Hydrated requests retain the established JSON, origin, CSRF, session,
and signed Auth protocol behavior.

Website records `group-initial-password` evidence only after the completed identity-bound action and a fresh
server-verified password event. The immutable proof binds principal, subject, original group, and Auth action; it
contains no clinic-origin claim. The same protected update establishes `identity-v1` readiness. Current approval,
identity synchronization, original invitation binding, and assignment are checked again before persistence. Existing
clinic-origin completion evidence and its guards retain their established semantics.

## CSRF and Origin Contract

All state-changing routes use the central mutation guard. The submitted `Origin` must match the request origin
and a trusted origin for this environment. The guard rejects missing, malformed and cross-host origins.
It compares the signed CSRF cookie in constant time with the request header or, for session recovery, the form's
`csrf` field. The HMAC binds a nonce to the session. Deployed cookies have `Secure`, `Path=/` and no `Domain`.

Handlers check content type and validate the command before forwarding it. Identity and capability checks may require
an upstream read before full input validation. The server derives the actor and checks the requested clinic against
Payload authorization.

Local development and Production each trust only their configured exact origin. Preview additionally trusts the
validated current Vercel deployment URL and exact `https://clinics.preview.findmydoc.eu`. Preview deployment
metadata must match `clinic-dashboard-*-findmydoc.vercel.app`; the application does not accept a generic Vercel
wildcard. Host-only cookies intentionally prevent sessions and completion state from moving between preview hosts.

The CSRF token contains no access token, refresh token, Supabase identifier, or clinic data. Its session binding is
derived server-side and is not emitted as cleartext. The CSRF cookie is intentionally readable by same-origin browser
code so the value can be sent in the header; session cookies remain `HttpOnly`. The server-only
`CSRF_SIGNING_SECRET` signs tokens and must contain at least 32 cryptographically random bytes. A public page receives
an anonymous pre-session token before login, reset, or email-link confirmation. After a session is established, the
token is reissued against the session cookie fingerprint. Login, callback confirmation, logout, password completion,
and every later authenticated capability mutation use the shared guard.
When a Route Handler returns renewed auth cookies, its cookie adapter also returns CSRF bound to the resulting
browser cookie state, unless that response explicitly sets or clears CSRF. It leaves the incoming request unchanged;
the next request still requires the normal origin, CSRF, session and capability checks.

A contract test inventories state-changing Route Handlers and fails when an authenticated mutation is not wrapped by
the central guard. Fetch Metadata headers may provide defense in depth but do not replace explicit origin and CSRF
validation. Payload receives only the authorized business request and requires no CSRF-specific implementation.

## Payload Client and DTO Contract

Payload provider adapters receive an access token only from the current server session. They use REST resources and
focused custom endpoints from the paired website architecture. The first custom contract is the self-and-capability
bootstrap.

For each environment, the client accepts one exact HTTPS Payload origin and configures authenticated fetches to reject
redirects. An origin mismatch, non-HTTPS target, or cross-environment URL fails before the first token-bearing request.
A redirect response fails without sending the Bearer token to the redirect target.

Domain-provider, bootstrap, auth-action, and media transports can also pass Website Deployment Protection. For the
exact `https://preview.findmydoc.eu` origin, the server reads the current Function's `x-vercel-oidc-token` from its
invocation headers and sends it as `x-vercel-trusted-oidc-idp-token`. It never forwards an incoming caller's trusted-source
identity or reads a build-time OIDC token. Each outgoing request reads the current invocation again.

When no runtime identity is available, optional server-only `WEBSITE_PREVIEW_PROTECTION_BYPASS` supplies a separately
revocable automation bypass issued by the Website project. Neither credential is attached to Production or another
origin. Credential-bearing requests reject redirects. Application bearer tokens, auth-action HMAC bytes, clinic-scoped
media-source validation, request timeouts, and response validation remain independent requirements. Credentials never
reach browser responses or logs.

The person-scoped bootstrap negotiates `clinic-scope-v1` using `X-Findmydoc-Clinic-Scope-Contract`. See the
[Website provider contract](https://github.com/findmydoc-platform/website/blob/main/docs/integrations/clinic-dashboard-api.md)
for the DTO and [the Dashboard parser](../src/features/clinic-dashboard/auth/model/auth.ts)
for the consumer validation. Website orders eligible clinics by display name and stable ID and can return an empty
eligible list. Reporting, doctors, and reviews use their source operation authorization without additional bootstrap
capabilities. Sessions identify a person. Each source request rechecks current authorization.

The initial page reads the fresh bootstrap and validates the host-only `fmd-clinic-preference` cookie against the current
principal and authorized list. The cookie stores only a principal ID and clinic ID; it contains no session or draft data,
and never grants access. Hosts separate Preview and Production preferences. A missing preference selects the first
clinic. An unavailable previous clinic selects the first entry with an explanation; an explicit unauthorized path stays
restricted. Zero clinics restrict the workspace. One clinic has no active switching control.

Authorized pages use `/clinics/{clinicId}?section={section}`. A manual change passes through the existing shared editor
departure guard and retains the current section. Committing the new context remounts clinic-scoped state and clears old
requests and editor work. Reporting uses `/api/dashboard/clinics/{clinicId}/reporting?periodDays=...` and
`/api/clinic-dashboard/clinics/{clinicId}/reporting?periodDays=...` upstream. Both reads recheck the target; the old targetless
reporting route denies access. Confirmed clinic-access loss immediately removes clinic content and actions. The same valid
personal session requests fresh choices from the existing private bootstrap BFF. Recovery never selects an alternative
automatically during active use, including when exactly one alternative exists. No alternatives keep the workspace
restricted. A temporary choices outage permits retry without restoring denied content or ending the session. Unverified
or malformed authentication failures count as unavailable; a verified session loss uses the existing session recovery.
Live CSV exports remain unavailable.

The parent Workspace retains the shared editor departure guard while inaccessible child editors unmount. Its `access-loss`
intent captures actual unfinished values and owned attachment references in opaque, editor-owned memory capsules. These
capsules never enter the recovery view model, URLs, browser storage, telemetry, logs or responses. Declining discard keeps
the old work privately protected and leaves the user restricted. Confirming discard invokes each captured original clinic
controller's cleanup before opening an explicitly chosen clinic in the same section. It does not save an old draft to the
destination. Cleanup failure retains protection for an explicit retry. Principal/session changes release the private work
and run original cleanup; obsolete choice reads, domain reads and actions cannot restore old content or navigate a new
scope. Existing unmounted-domain cleanup owns late upload completion. No new revocation channel or age policy is added.

Profile, gallery, doctors, treatments, inquiries, reviews and reporting use explicit clinic-target operations. Personal
notifications use the current principal's authorized clinics. The server loads source records through the existing domain
providers and retains their capability checks and failure results. The live workspace does not display another clinic's
demo data, and targetless legacy domain routes deny access.

The personal notification controller survives the authorized clinic-page transition only for its captured intentional
opening, bound to the current principal and navigation generation. Other feed, count and action responses are invalidated.
An ordinary authorized exact inquiry or review detail must actually render and receive semantic focus before the existing
separate acknowledgment marks the original fixed member selection. A successful fetch alone, declined discard, failed or
obsolete display creates no receipt. The source still rechecks current rights, record ownership, expiry and atomic receipt
conditions. A failed or unknown acknowledgment does not reverse a successful display. Optional anchors use the ordinary
loaded projection without fetching extra history.

The central server-only composition still selects Controlled or Payload sources under the existing environment
restrictions. The remaining demo Workspace input stays separate from live-domain sources. Existing isolated editor and
Storybook fixtures remain available for local behavior verification. These source choices and local checks do not establish
Preview or Production availability.

The bootstrap client rejects a response that does not match the expected DTO. It never forwards raw Payload documents,
Supabase identifiers, tokens, internal roles, permission internals, or unapproved clinic fields to Client Components.

Inquiry browser and Payload requests carry the selected clinic in the path. The request-local provider
retains that clinic through reply, note, lifecycle, read-position, contact, draft, upload, cleanup and appeal
operations. Protected attachment previews and downloads use the same target. Website checks current
stored authority and each source relationship independently of the browser selection. Existing operation
permissions and legal restrictions remain unchanged. Clinic-scoped controllers remount on committed
switches and reject obsolete responses; unfinished replies, notes and uploads use the shared departure gate.
Exact inquiry opening does not depend on the currently loaded queue page. Controlled browser evidence
covers local behavior and does not establish Preview or Production acceptance.

The private `PatientInquiryProvider` reads the queue and applies `changeState` commands. Each command includes the
inquiry ID, action, `expectedRevision` and action-specific fields. The [Payload adapter](../src/features/clinic-dashboard/messages/server/payload-inquiries.ts)
sends a single `PATCH /api/clinic-dashboard/clinics/:clinicId/inquiries/state`. Website validates the transition and
revision during the write. The Dashboard validates and minimizes the response. A provider failure never selects
Controlled data.

`submitAppeal({ caseId, text })` uses the existing Website `POST /api/clinic-dashboard/clinics/{clinicId}/inquiries/appeal`
contract with the ordinary server-side clinic Bearer and inquiry-v2 header. The BFF returns only the validated
`201 { submitted: true }` receipt. Text must be nonblank and at most 1,000 characters; its submitted whitespace
is retained. Website owns participation, the current measure, and the one-time appeal predicate. Its eight closed
`MODERATION_*` failures map to sanitized BFF errors with the same status, including `409 invalid-state` for an
unavailable or already submitted appeal. Neither the provider nor BFF retries the business request after failure or
uncertainty. Controlled providers have no appealable cases and fail closed with `invalid-state` rather than fabricate
a successful appeal. Offline BFF tests exercise the normal session/provider composition with only external Supabase
and Website boundaries replaced. This source wiring does not establish deployed availability or mail delivery.

The private `ClinicTreatmentProvider` calls `GET`, `POST` and `PATCH` on
`/api/clinic-dashboard/clinics/{clinicId}/treatments`. Each request sends `X-Findmydoc-Clinic-Scope-Contract: clinic-scope-v1`
and `X-Findmydoc-Clinic-Treatments-Contract: clinic-treatments-v2`. Deploy the compatible Website provider before the
Dashboard consumer. The Website verifies clinic access on every operation. Requests from the browser use the same-origin
BFF, private no-store responses and a fixed clinic path. The body cannot select a clinic.

The editor shows the catalogue name and description as read-only. Staff enter a non-binding EUR estimate for a typical
case. The required `price` maps to Website `priceEUR`, accepts zero and allows up to two decimal places. Create sends
`{ treatmentId, priceEUR, offerDetails? }` and starts inactive. Update sends
`{ offeringId, expectedRevision, priceEUR, active, offerDetails? }`. The optional details belong to the clinic.
They include a summary, included services, process steps, duration, care coordination, aftercare and exclusions.
Staff open **Overview and services** or **Process and care** and edit each list entry individually. The editor sends
nonblank entries in their displayed order. If an entry exceeds the length limit, **Go to first error** opens its group
and focuses the entry while preserving its draft text. The editor sends the complete group only when it changes.
An empty object clears the group. Omitting it preserves stored details.

The adapter validates the focused response and preserves each ISO `revision`. Stale revisions and serializable
update conflicts map to `409 CLINIC_TREATMENT_CONFLICT`. The Dashboard reloads the offer and keeps the editor open
so staff can review their values before saving again. Saving a public offer refreshes the public profile through
the Website's revalidation process. Offer changes are separate from clinic profile drafts.

Treatment editing stays under the existing Profile destination. A native editor includes the existing clinic-switch intent so it works while the outer header is inert. The same shared departure guard offers keep editing, save for the original clinic and continue, or explicit discard. A failed save keeps the editor and destination unchanged. Deactivation follows the guarded pair change described below.

Before a source 401/403 can hide the editor, the treatment browser adapter invokes the existing scope-bound recovery callback. The editor supplies its private treatment, estimate, offer details and availability draft to the existing access-loss capsule. Unmounted or replaced controllers ignore delayed results and cannot refresh, mutate or navigate a different clinic. Principal/session cleanup and discard remain owned by the shared guard. These source and controlled-browser checks do not establish deployed Preview or Production availability.

The clinic-gallery domain uses one private `ClinicGalleryProvider` for snapshot reads, one-file draft uploads,
atomic ordered saves, draft discard, and protected image streaming. Browser and Website operations carry the clinic
in `/clinics/:clinicId/gallery` paths. The BFF re-authorizes the target against the current personal clinic set on
every request. The Website independently verifies current assignment, membership, participation, and stored media
ownership. Save sends only `{ expectedRevision, items: [{ mediaId, alt, captionText? }] }`; a stale revision returns
`409 CLINIC_GALLERY_CONFLICT` and preserves local editor state.

The browser may upload at most three files concurrently, one file per request, within the returned 12-item, 4 MiB,
50 MP, and MIME constraints. Uploaded drafts remain private until save. Dashboard media responses use the same-origin
`/api/dashboard/clinics/:clinicId/gallery/image` path and an encrypted source token. The token selects an explicit
Website `/api/clinic-dashboard/clinics/:clinicId/gallery/media/:mediaId/image` operation. It never grants access.
The provider checks configured origin and exact target path before fetching; the Website reads the actual owner
before returning bytes. A foreign token, media ID, or target cannot transfer ownership. All responses remain private
and `no-store`; browser code receives no Bearer token or direct upstream media URL.

The [gallery editor](https://github.com/findmydoc-platform/clinic-dashboard/pull/116#what-changed) and the profile
editor are available under **Clinic profile** with separate drafts and save actions. Both use the shared departure
guard. A clinic switch discards late UI responses. A late upload still uses the original clinic for cleanup.
Controlled browser checks cover local behavior only.

## Error and UI State Mapping

Website returns a closed error code. The Dashboard keeps upstream details out of browser responses.

| Payload bootstrap response                            | Meaning                                                                                       | Dashboard behavior                                                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `400` with `CLINIC_DASHBOARD_INVALID_CONTRACT`        | Missing or unsupported contract negotiation.                                                  | Block access and show the unavailable state.                                                                  |
| `401` with `CLINIC_DASHBOARD_UNAUTHORIZED`            | Missing or invalid Bearer token, wrong principal type, or no matching clinic staff.           | Attempt one controlled session refresh; persistent failure clears invalid cookies and enters the login state. |
| `403` with `CLINIC_DASHBOARD_ACCESS_DENIED`           | Clinic staff is ineligible for Dashboard access.                                              | Preserve the session and render the appropriate access state without clinic data.                             |
| `503` with `CLINIC_DASHBOARD_TEMPORARILY_UNAVAILABLE` | Another upstream service failed or the cause is uncertain.                                    | Preserve the session and offer a retry.                                                                       |
| `503` with `DATABASE_TEMPORARILY_UNAVAILABLE`         | Website identified a database outage during initialization, identity lookup or clinic access. | Preserve the session and offer the same retry.                                                                |

An eligible staff member without an available clinic receives `200` with `clinics: []`. The Dashboard preserves the session and shows a restricted workspace.

Website bootstrap responses use `Cache-Control: private, no-store`. The endpoint adds `Pragma: no-cache`,
`Expires: 0` and `Vary: Authorization, X-Findmydoc-Clinic-Dashboard-Contract, X-Findmydoc-Clinic-Scope-Contract`.
A database failure can occur before endpoint dispatch. The private Dashboard bootstrap response varies on `Cookie`.

The route determines the browser-facing status:

- `GET /api/dashboard/bootstrap` returns the context with `200`, an unauthorized error with `401`, or an access-denied
  error with `403`. Unavailable or timed-out Payload bootstrap reads return `503 CLINIC_DASHBOARD_TEMPORARILY_UNAVAILABLE`.
- After successful Supabase sign-in, `POST /api/auth/login` maps a Payload `403` to `200` with `redirectTo: "/access"`
  and a Payload `503` to `200` with `redirectTo: "/access?state=temporarily-unavailable"`. Both preserve the session.
  The browser follows the destination in the JSON response.
- Capability routes use their own error contracts. The [review routes](../src/features/clinic-dashboard/reviews/server/actions.ts) are one example where `502`
  and `504` apply.

Other BFF boundary cases:

| Condition                                                                    | BFF behavior                                                   | Required UI state                                               |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------- |
| No session or invalid session after one refresh                              | Return `401`, clear invalid cookies.                           | Login required; preserve only a validated relative destination. |
| Valid identity without a matching clinic principal                           | Return `401`; do not provision staff.                          | Account unavailable without exposing internal identity details. |
| Ineligible staff or forbidden clinic or capability on a protected data route | Return `403`; preserve session.                                | Access pending, denied, or unavailable as a controlled state.   |
| Invalid or expired TokenHash link                                            | Clear incomplete auth state and return a sanitized auth error. | Login screen with a retry action.                               |
| Invalid input                                                                | Return `400` with a stable safe error code.                    | Field or command error without raw upstream details.            |
| Business conflict                                                            | Return `409` with a stable safe error code.                    | Refresh or resolve the changed state.                           |
| Temporary or uncertain Supabase refresh or verification failure              | Block access and retain session cookies.                       | Retry when the service recovers.                                |
| Origin or CSRF rejection                                                     | Return `403` without an upstream call.                         | Generic rejected-request state; no sensitive detail.            |

All protected pages require explicit loading, empty, forbidden, expired-session, and upstream-unavailable states.

Queue failures use the `temporarily-unavailable` UI state. The inquiry state route returns `404` for `not-found`,
`409` for `conflict`, `503` for `service-unavailable` and `504` for `service-timeout`. Session, access, origin,
CSRF and input checks also apply. All responses remain private.

## Environment Contract

| Environment          | Trusted Dashboard origins                                                       | Supabase   | Payload API                          | Allowed callback origins                                       |
| -------------------- | ------------------------------------------------------------------------------- | ---------- | ------------------------------------ | -------------------------------------------------------------- |
| Local                | Exact `http://localhost:3000`                                                   | Staging    | Exact `https://preview.findmydoc.eu` | Exact local callback                                           |
| Pull-request preview | Exact validated current `VERCEL_URL` and configured stable origin               | Staging    | Exact `https://preview.findmydoc.eu` | Generated Vercel Preview host and stable callback              |
| Main preview         | Exact `https://clinics.preview.findmydoc.eu` and validated current `VERCEL_URL` | Staging    | Exact `https://preview.findmydoc.eu` | Stable Main Preview callback and generated deployment callback |
| Production           | Exact `https://clinics.findmydoc.eu`                                            | Production | Exact `https://findmydoc.eu`         | Exact Production callback                                      |

The environment contract validates `SUPABASE_URL`, `EXPECTED_SUPABASE_PROJECT_REF`, `SUPABASE_PUBLISHABLE_KEY`,
`PAYLOAD_API_URL`, the expected Dashboard origin, and the server-only `CSRF_SIGNING_SECRET` as one bundle. `SUPABASE_URL`
must equal `https://<EXPECTED_SUPABASE_PROJECT_REF>.supabase.co` with no alternate host, path, credentials, query, or
fragment. No service-role key is accepted. `PAYLOAD_API_URL` must equal the exact environment origin in the table; HTTPS
and redirect rejection are mandatory. `VERCEL_URL` is optional server-only deployment metadata. When present in
Preview, it must contain only a deployment hostname matching the expected project and team shape; missing or invalid
metadata never broadens the trusted set. The stable Preview origin remains valid only for deployments built with the
matching Preview environment bundle.

Ordinary local development also uses the exact Preview Payload origin. Only the isolated inquiry acceptance mode
can use a loopback HTTP origin. It requires controlled authentication, a test token and a test clinic, and cannot
run in a deployed environment or a production build.

## Cache Contract

Session, principal, clinic, capability, and authenticated Dashboard reads are `private-live`. Protected Route Handlers
and pages opt out of ISR, shared caches, durable Dashboard caches, and Vercel Data Cache storage. Request-local
deduplication during one server render is allowed.

When an authorized Dashboard command changes data rendered on the public website, Payload still executes the existing
public revalidation contract for the affected surfaces. The private BFF response does not suppress, replace, or defer
that invalidation. Transactional treatment updates trigger the existing plan only after commit. This architecture
introduces no new cache class, tag family, owner, or event.

Client libraries may keep transient component state for interaction quality, but that state is not authoritative and
must be discarded or reconciled after mutations, permission changes, or session failure.

## Verification Contract

The architecture remains valid only while the following properties hold:

- Unit-test environment pairing, exact Payload origins, redirect rejection, TokenHash callback validation,
  internal-destination validation, cookie attributes, cookie propagation, one-refresh retry, session clearing, origin
  checks, CSRF signature validation, session binding, and host-only cookie requirements.
- Contract-test that every authenticated state-changing Route Handler composes the central mutation guard and that
  Payload requires no CSRF-specific behavior.
- Contract-test the bootstrap DTO and every stable error mapping against the synchronized website contract.
- Run the same patient-inquiry provider contract against Controlled and Payload implementations, including queue shape,
  allowed changes, unknown IDs, and conflicting transitions.
- Run the clinic-treatment provider contract against Controlled and Payload implementations, including request-scoped
  persistence, tenant isolation, inactive creation, duplicate assignment, EUR validation, optimistic update conflicts,
  and private/no-store response semantics.
- Run the clinic-gallery provider contract against Controlled and Payload implementations, including revision
  conflicts, ordered main-image semantics, upload limits, three-request concurrency, draft discard, tenant isolation,
  exact media-proxy origin/path validation, and private/no-store response semantics.
- Verify composition selects Controlled only in local test mode, selects Payload otherwise, rejects missing tokens, and
  fails closed in Preview and Production.
- Verify architecture process fixtures reject concrete providers, private provider contracts, or mode selection in UI,
  App Router, Storybook, and unrelated tests.
- Verify that Client Component bundles and Storybook contain no Supabase client, access token, refresh token, service
  role, or server-only Payload module.
- Verify through browser network evidence that application data requests stay on the Dashboard origin and no browser
  request reaches Payload.
- Verify server-rendered pages do not make internal HTTP requests to Dashboard Route Handlers.
- Verify local and trusted Vercel previews against Staging Supabase and the website Preview API, including password
  login plus explicitly confirmed invite and recovery TokenHash links.
- Verify `401`, `403`, invalid callback, invalid origin, invalid CSRF, Payload outage, Supabase outage, and retry behavior.
- Verify authenticated responses are private and not present in shared or durable caches.
- Verify public-impacting Payload mutations retain their existing website revalidation behavior.

## Explicit Non-goals

- Direct browser access to Payload or Payload CORS expansion.
- A generic proxy, mandatory GraphQL layer, or Server Actions as public backend contracts.
- A Dashboard database, durable copy of Payload data, shared authenticated cache, or service-role credential.
- Stable pull-request-number aliases or a callback relay application.
- Portal session transfer or a clinic login form in the portal.
- A claim of Preview or Production capability availability based only on provider wiring or local fixtures.

### Notification foundation

The personal notification BFF remains private and session-bound. Its separate notification negotiation header
`X-Findmydoc-Clinic-Notifications-Contract: clinic-notifications-v1` accompanies `clinic-scope-v1` and leaves the
inquiry protocol independent. Protocol support and [Website capture activation](https://github.com/findmydoc-platform/website/blob/main/docs/architecture/clinic-notifications-v1.md#hosted-capture-operation)
require separate checks.
The [notification frontend contract](engineering/notification-frontend-contract.md) owns center behavior and the
boundary between an exact destination display and a personal acknowledgment. Website owns source authorization,
expiry, grouping, counts, cursor validation and atomic receipts. See the [runtime status guide](#runtime-status-and-scope)
for acceptance history and remaining verification.

## Current review workload

The overview's Reviews to answer card reads `GET /api/dashboard/clinics/:clinicId/reviews/workload` through the existing reviews provider and central Controlled/Payload composition. The Website producer owns the complete authorized inventory. The closed response contains only nonnegative integer `reviewsToAnswerCount` and `pendingModerationCount`; browser and upstream reads are private and `no-store`. Query parameters are rejected. Invalid or incomplete results make the entire review card unavailable, with an independent retry and no synthetic fallback.

The main figure counts current public approved reviews without any submitted response workflow. Pending, approved, rejected and blocked responses all exclude a review. Pending moderation counts each current response workflow once, including a pending revision beside a published reply. Both figures are independent of the reporting period and loaded list page. Scope changes clear the visible result and cancel or discard late reads. Existing session and access recovery applies.

Card activation uses the existing protected navigation and opens Published reviews with period, rating and treatment reset to All. Published can include answered reviews. Navigation leaves response drafts, moderation workflows, reporting selection and inquiry read positions unchanged. A genuine zero remains navigable and can still show pending moderation. Loading is semantic and uses the shared reduced-motion-aware skeleton. The explicit Storybook reporting demo uses synthetic commands and destinations with the same card contract.

Both operational cards use overview-owned entry, return, window-focus and 60-second refresh triggers. Periodic reads
run only while the overview and document are visible. Equivalent pending reads coalesce; context changes and disposal
invalidate their results. Initial loading shows a skeleton. Same-scope background reads retain the complete last
successful snapshot without a loading indicator; success replaces its values and detail together. A transient failure
retains those values with "Update failed. Showing previous values." and an independent Retry. The stale notice stays
visible through retry and clears on success. One failed domain does not disable the other. A user or clinic change
never retains another scope's values. Confirmed session or clinic-access loss clears both cards before the existing
workspace recovery continues. Refresh never submits
a response, changes inquiry status or updates a personal read position.

## Clinic-scoped review management

The review browser commands bind list filters, pagination, exact detail, history, response and appeal submission to `/api/dashboard/clinics/:clinicId/reviews`. The BFF resolves the explicit target against fresh personal access and keeps session, origin and CSRF checks. Targetless legacy routes remain denied. The Payload provider uses only the dedicated Website review operations under the matching clinic prefix and negotiates `clinic-scope-v1`; mutation bodies cannot choose a clinic. No additional bootstrap capability names are introduced.

A clinic switch preserves the reviews section, remounts clinic-owned state and creates new commands for the new target. Existing departure continuations preserve unfinished response and appeal drafts. Review confirmation and editor dialogs both use the native top layer so Keep editing, Escape and save/discard controls remain reachable and restore nested focus. Controlled acceptance uses distinguishable synthetic clinic records and cannot qualify real Preview or Production source behavior.

## Explicit clinic profile operations

Profile snapshot, draft create/save/discard and publication use `/api/dashboard/clinics/:clinicId/profile` and its draft/publish children. The BFF repeats current target access and operation capability checks and binds its private provider to that authorized target. Browser and source providers retain this target for pending actions and reconciliation reads. Payload requests include one literal `clinic-scope-v1` header. Editable bodies cannot choose clinic, country, coordinates or unrelated controlled fields. Türkiye city options come from the authorized profile snapshot.

The profile provider also sends `X-Findmydoc-Clinic-Profile-Contract: clinic-profile-v2` on all five requests. The Website provider must support this contract before deploying the Dashboard. Older snapshots can omit `visitInformation`. The BFF checks the same controlled choices, unique language and facility lists, nonnegative whole numbers for beds and travel minutes, and a 1,000-character limit for each visit note on reads and writes. Omitting the group preserves existing data. An explicit empty object clears it.

The **Facilities & patient services** card follows **Opening hours**. A link below the profile heading moves focus to the card when profile data is available. In edit mode, the next Tab stop opens the editor. Staff can update three groups in one dialog.

- **Facilities & access** covers guest Wi-Fi, private rooms, companions, access and inpatient beds. Leave the bed count blank if unknown. Zero is a reported count.
- **Arrival & transfers** covers travel time from the airport in minutes, directions and airport transfer. Selecting airport transfer lets staff enter conditions. Clearing the selection removes the conditions when staff apply the changes.
- **International patient support** records languages for coordination and written plans separately. Staff can also offer interpretation, select its languages and add notes. Clearing interpretation removes its languages. These lists do not change the clinic languages or any doctor's languages.

**Apply changes** updates only the working draft. **Save draft** keeps the changes private. **Review & publish** compares each changed field with the published profile. Only successful publication changes the public profile. These optional details do not change the completion score.

Controlled profile state is separate per clinic. The profile controller drops responses after its editor unmounts and does not issue a second save after a late create. Source 401/403 invokes the Workspace recovery callback before command rejection. The shared departure guard can retain the actual private draft, saved baseline and unresolved publication attempt before the editor disappears. Failed saves block departure; only explicit discard releases protected work.

## Doctor profiles in the selected clinic

The existing Profile navigation includes the doctor directory. Doctor management retains its existing operation availability and does not add a bootstrap capability. Controlled doctor state is isolated by clinic; Payload remains the authority in normal mode.

Doctor commands use `/api/dashboard/clinics/:clinicId/doctors`, `/:doctorId`, `/:doctorId/image`, `/:doctorId/specialties` and `/:doctorId/specialties/:assignmentId`. Image reads use the same explicit doctor image path. The server resolves the current person and requested clinic before constructing the request-local provider. Directory and update-detail source reads also carry that clinic in their Website path. The global medical-specialty catalogue remains a reference catalogue.

The Payload provider uses `/api/clinic-dashboard/clinics/:clinicId/doctors`, `/doctor-specialties` and `/doctor-media`. Existing conditional image replacement, conflicts, partial saves and cleanup behavior remain distinct. A save with no successful submitted changes reports failure and retains the draft. Uploads keep the existing 4 MiB limit and accepted image formats. Protected image reads accept at most 5 MiB and never redirect or expose provider credentials to the browser.

The doctor dialog receives an optional Workspace-owned clinic control. It uses the same current selection and departure guard as the workspace selector. Stay and failed saves retain the source clinic and actual draft; save or explicit discard continues the pending transition. Late save results from an unmounted doctor context cannot update the next clinic directory. The access-loss departure port returns the actual draft, pending file, persisted doctor and save state privately in memory, with the original discard cleanup. It creates no storage, URL or authorization grant.

Website source checks apply to ordinary collection requests as well as these BFF requests. Doctor, specialty and media ownership is checked against the current principal, local or group assignment, participation and exact target. No hosted provider activation or Preview/Production qualification follows from controlled browser evidence.

### Assigning treatment offers

The doctor directory requests `GET /api/clinic-dashboard/clinics/:clinicId/doctor-treatments` from Website
when the selected clinic grants `clinic-treatments:view`. The doctor dialog lists saved offers and the
treatment dialog lists assigned doctors, including inactive records. If this endpoint is unavailable or
returns another clinic's data, staff can still edit the doctor profile. The dialogs mark assignments as
unavailable until the next successful read.

Staff with `clinic-treatments:edit` can add offers and must choose a specialization level for each one.
`POST /api/dashboard/clinics/:clinicId/doctors/:doctorId/treatments` accepts only `{ assignments }`. Each row
contains `offeringId` and `specializationLevel`. The BFF checks the origin, CSRF token, session and selected
clinic before forwarding the additions and the doctor ID from the path. Website handles the batch under
`clinic-scope-v1` and returns the doctor's full set of assignments. Existing links and publication settings
stay intact. A failed batch remains in the draft and delays pending activation until the save succeeds.

### Activation and public visibility

New doctors and offers start inactive. Assign an offer from the same clinic in the doctor dialog.
Staff can activate either side first. Under **Visibility**, the checkbox label displays the offer's activation
state and indicates unsaved changes. A doctor or offer appears on a public clinic page only while both sides
of at least one current assignment are active. Adding a link leaves both activation settings unchanged.

The dialog checks for a missing assignment before saving a new activation. When staff add an offer and
request activation together, the editor saves the link first. Website checks the current links at activation
time. If the link is missing, Website responds with HTTP 422 and `error.code` set to `ASSIGNMENT_REQUIRED`.
The BFF returns HTTP 422 with `code` set to the same value. Both dialogs retain the draft and explain where
to add the assignment. Earlier successful changes to the profile remain saved.

### Unlinking and deactivating

Use **Unlink** next to an assigned offer in the doctor editor. To deactivate a doctor, switch off **Published profile**
and save. To deactivate an offer, clear **Offer active** and save. Save any other edits separately first.
The editor keeps unsaved changes local and blocks a combined save.

The browser sends `POST /api/dashboard/clinics/:clinicId/doctor-treatments/change` with `{ change, confirmation? }`.
The BFF checks the origin, session-bound CSRF token, selected clinic and `clinic-treatments:edit`. It forwards
only the validated request to `POST /api/clinic-dashboard/clinics/:clinicId/doctor-treatments/change` with
`X-Findmydoc-Clinic-Scope-Contract: clinic-scope-v1` and `X-Findmydoc-Clinic-Pairs-Contract: clinic-pairs-v1`.
Deploy the Website contract before enabling this consumer. An unavailable endpoint never triggers a fallback
to a direct status update.

| Change kind        | Required fields                                       |
| ------------------ | ----------------------------------------------------- |
| `unlink`           | `assignmentId`, `doctorId`, `offeringId`              |
| `deactivateDoctor` | `doctorId`                                            |
| `deactivateOffer`  | `offeringId`, `expectedRevision` from the saved offer |

Website decides which entries need deactivation. The BFF maps the Website error to a private HTTP 409
response with `code` and, when provided, `preview`. For `PAIR_CONFIRMATION_REQUIRED`, the editor names
each affected doctor and offer. Cancel leaves the saved records unchanged. Confirm sends the same change
with the preview revision as `confirmation`. A `PAIR_CONFIRMATION_STALE` response requires another review
and confirmation even if the new list is empty. `LAST_PAIR_REQUIRED` asks staff to assign an active
replacement first. `PAIR_CONFLICT` asks them to reload the current data. A successful response for the
selected clinic closes the editor and refreshes the doctor and treatment directories.

## Clinic support mail boundary

Authenticated clinic staff submit subject (5–160 characters, one line) and message
(20–5,000 characters) through `POST /api/dashboard/clinics/[clinicId]/support`.
The route applies the existing same-origin, session-bound CSRF, verified session,
current bootstrap clinic membership, strict input schema, and 24 KiB body limit.
These guards do not provide a distributed rate limit. The authorized bootstrap
supplies clinic identity and the principal reply email; client address and clinic
overrides are rejected.

The server-only adapter uses `smtp.gmail.com:587` with required verified STARTTLS,
`info@findmydoc.eu` as sender and only `support@findmydoc.eu` as recipient.
`SUPPORT_SMTP_APP_PASSWORD` is the sole additional server environment secret.
It belongs in the approved environment profile and deployment secret
configuration, never browser bundles or source. Missing configuration fails closed.
Other product and authentication email paths are unchanged.

The SMTP attempt has a 20-second total deadline; the browser bounds its response
wait at 25 seconds.
The [delivery PR](https://github.com/findmydoc-platform/clinic-dashboard/pull/272) records the original provider validation.
The route reports success only after the final SMTP response accepts the sole
recipient. SMTP rejection or pre-submission failure is a confirmed failure;
connection loss or timeout after submission is unknown. HTTP loss also remains
unknown. Text survives either failure in the open dialog; a manual retry can
duplicate an already accepted request. Closing the dialog while sending retains
the active attempt, its inputs and eventual result in the current workspace.
Reopening cannot start a second attempt while the first is pending. Reloading
or leaving the workspace clears this local state. There are no automatic retries, durable
queues, persisted drafts, or mail content logs. Google Groups owns shared history,
assignment, replies and completion; SMTP acceptance does not prove group or
member-mailbox arrival.

For the initial release, the product owner explicitly accepted the shared Workspace
SMTP quota risk. There is no distributed per-account or per-clinic send quota in
this application. Authorized users share the existing sender account's sending
allowance, so exhausting that allowance can also affect other mail from that
account. A distributed limiter remains deferred; this release adds no limiter,
service, database, or paid feature.

### Current open inquiry inventory

`GET /api/dashboard/clinics/{clinicId}/inquiries/open-inventory` uses the existing inquiry provider and selected-clinic
session guard. It accepts no query parameters and returns only `{ count: number }`, a validated nonnegative safe
integer. Payload owns the complete open, non-spam population across submitted, in_review and contacted handling states,
including legacy queue projections. Queue pagination, reporting windows and personal unread positions do not restrict
this current inventory. Controlled mode implements the same read against its synthetic source. Responses remain
private/no-store; invalid upstream results and source failures return sanitized errors without partial counts.
