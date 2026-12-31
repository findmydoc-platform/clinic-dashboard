# findmydoc Clinic Dashboard

Read `.codex/project-profile.toml` before implementation. Bootstrap decisions are settled. Use Next.js, React, TypeScript, Node 24, pnpm 10, Tailwind 4, shadcn/ui, Storybook, Vitest and Playwright.

## Access and delivery

- The server uses Supabase-issued sessions. Payload maps authenticated accounts to clinic staff records and determines which clinics each person can access. Never add direct database access or service-role credentials.
- Route clinic business reads and changes through authorized domain-specific BFF providers. Normal mode selects Payload providers server-side. Some UI still uses demo data. Check [capability status](docs/authentication-and-bff.md#runtime-status-and-scope) before claiming a domain is live in an environment.
- Allow unauthenticated access only to routes in `src/lib/security/public-routes.ts`. Update registry, profile and contract tests together.
- Keep Vercel tokens, real auth secrets, clinic data and private endpoints out of repo content and logs. Store configurable passwords in environment variables.
- Production delivery is active. UI architecture work requires explicit approval for deployment config changes. Follow [Delivery](README.md#delivery) for deployments and required GitHub checks.

## Implementation

- Use `BrandMark` with canonical `public/brand` assets. Follow `docs/engineering/frontend-architecture.md` for frontend ownership, terminology, imports, props, Storybook and test boundaries.
- Write code, docs and UI copy in English. Keep first-party source comment-free. Put explanations in the owning docs and tooling directives outside source files. ESLint enforces this for JS, TS and JSX.
- Document supported behavior and durable technical decisions in the repository. Keep task plans, investigation reports, execution chronology and cleanup evidence in the relevant issue or pull request; commit such documentation only when the user explicitly requests an exception.
- This rule does not remove Git history, product audit data, reusable tooling or durable regression tests.
- For straightforward edits to a known file, read it directly. For unfamiliar call chains, indirect consumers or cross-app flows, start with focused `codegraph_explore` when available. Verify key links in source and fill gaps with targeted `rg`.

## Engineering Method Anchors

Use [Semantic Anchors](https://llm-coding.github.io/Semantic-Anchors/llms.txt) to identify established methods. Name them without redefining them. Apply each only to its concern. Repository rules take precedence.

- Use Nygard's ADR, Kent Beck's Test Desiderata, Parnas's Information-Hiding Criterion and Robert C. Martin's Dependency Rule.
- Use Freeman and Pryce's Outside-In TDD only for observable behavior changes and bug fixes. Exclude docs-only, config-only and exploratory work.
- Use Luke Wroblewski's Mobile First, Ethan Marcotte's Responsive Web Design, WCAG 2.2 AA and the WAI-ARIA Modal Dialog Pattern.

## Platform Architecture

For cross-app work, first read the relevant [shared arc42 chapter](https://github.com/findmydoc-platform/platform-architecture#read-the-architecture). For Dashboard architecture questions or changes, start with [Dashboard architecture](ARCHITECTURE.md) and follow links to owning sources. The Dashboard owns its session, BFF and frontend.

For possible cross-repo or shared architecture impact, follow [platform maintenance](https://github.com/findmydoc-platform/platform-architecture/blob/main/MAINTENANCE.md) for companion updates and evidence. Keep refactors preserving shared relationships local. If shared sources are inaccessible, use local docs and report which sources remain unverified.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Validation and review

- Follow `README.md#validation` before handoff. Pre-commit formats staged files. Never run `pnpm format` manually.
- Validate GitHub Actions workflows with the existing workflow linters and normal workflow execution.
- Do not add or retain separate tests for workflow YAML, including structural assertions or extracted embedded steps.
- Validate small CI and deployment helper scripts through the workflows that invoke them, rather than separate unit, integration, or contract tests. Keep application and standalone release-engine tests focused on their own behavior.
- After local validation and before handoff, use `$review-gate` for reviewer routing, the Dependabot patch exception, approval, execution, findings, severity gates and retained artifacts. Never run AI reviewers without explicit user approval. CI validates only deterministic reviewer contracts and must never start AI reviewers.

## PR Preview requests

- Skip PR Previews by default for documentation, tests, refactoring, dependency updates, adequately tested backend changes and UI changes that can be verified locally. Decide based on the specific testing needs.
- Request a PR Preview for Vercel-specific runtime behavior, hosting-dependent authentication, cookies or redirects, cross-app integration that cannot be tested locally, or an explicit user request.
- When a Preview is needed, briefly explain the test need and add the `deploy-preview` label without asking for additional confirmation. Verify the Preview against the current PR revision. Remove the label after successful acceptance to avoid further automatic deployments.
- Respect the existing trust and path filters and required checks.

## Pull requests

- Complete every section of the authoritative `.github/PULL_REQUEST_TEMPLATE.md`. Use a conventional title accepted by `.github/workflows/pr-gates.yml` with an imperative summary of at most 72 characters.
- Write the PR body in a temporary Markdown file or heredoc. Never quote multiline bodies inline. Use `gh pr create --body-file` or `gh pr edit --body-file` and verify with `gh pr view --json body`.
