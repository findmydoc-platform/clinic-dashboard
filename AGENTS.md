# findmydoc Clinic Dashboard

## Project Profile

Read `.codex/project-profile.toml` before implementation work. Bootstrap decisions are complete.

Supabase issues the sessions the Dashboard uses server-side. Payload maps the authenticated account to a clinic staff record and decides which clinics that person can access. Do not add direct database access or service-role credentials to this application.

In normal mode, the server selects domain-specific Payload providers. Some presentation content remains demo data. See the [capability status](docs/authentication-and-bff.md#runtime-status-and-scope) before describing a domain as live in an environment.

## Fixed Standards

- Use Next.js, React, TypeScript, Node 24, pnpm 10, Tailwind 4, shadcn/ui, Storybook, Vitest, and Playwright.
- Keep the unauthenticated surface limited to the routes registered in `src/lib/security/public-routes.ts`; update the registry, project profile, and contract tests together.
- Use the canonical company logo assets from `public/brand` through `BrandMark`.
- Keep clinic business reads and changes behind the authorized domain-specific BFF providers. Production delivery is active; do not change deployment configuration during UI architecture work unless explicitly approved.
- Write code, repository documentation, and user-facing UI copy in English.
- Keep first-party source code free of comments. Put explanations in the owning documentation and configure tooling directives outside source files. ESLint enforces this policy for first-party JavaScript, TypeScript, and JSX.
- Before handoff, follow `README.md#validation`. The pre-commit hook formats staged files; do not run `pnpm format` manually.
- Follow [Delivery](README.md#delivery) for deployment and required GitHub checks.
- Never place Vercel tokens, real auth secrets, clinic data, or private endpoints in repository content or logs. Configurable passwords belong in environment variables.
- Follow `docs/engineering/frontend-architecture.md` for frontend ownership, terminology, imports, props, Storybook, and test boundaries.

## Documentation scope

- Document supported behavior and durable technical decisions in the repository. Keep task plans, investigation reports, execution chronology and cleanup evidence in the relevant issue or pull request; commit such documentation only when the user explicitly requests an exception.
- This rule does not remove Git history, product audit data, reusable tooling or durable regression tests.

## Workflow validation

- Validate GitHub Actions workflows with the existing workflow linters and normal workflow execution.
- Do not add or retain separate tests for workflow YAML, including structural assertions or extracted embedded steps.
- Validate small CI and deployment helper scripts through the workflows that invoke them, rather than separate unit, integration, or contract tests. Keep application and standalone release-engine tests focused on their own behavior.

## Engineering Method Anchors

- Semantic Anchors: Use [https://llm-coding.github.io/Semantic-Anchors/llms.txt](https://llm-coding.github.io/Semantic-Anchors/llms.txt) to identify established methods; name them without redefining them locally.
- Use ADR according to Nygard.
- Use Freeman and Pryce's Outside-In TDD.
- Use Kent Beck's Test Desiderata.
- Use Parnas's Information-Hiding Criterion.
- Use Robert C. Martin's Dependency Rule.
- Use Luke Wroblewski's Mobile First.
- Use Ethan Marcotte's Responsive Web Design.
- Use WCAG 2.2 AA.
- Use the WAI-ARIA Modal Dialog Pattern.
- Apply Outside-In TDD only to changes in observable behavior and bug fixes; do not apply it to documentation-only, configuration-only, or exploratory work.
- Repository-specific rules in this instruction hierarchy remain authoritative.

## Platform Architecture

For Dashboard architecture questions and changes, start with the [Dashboard architecture](ARCHITECTURE.md) and follow its links to the owning sources. For cross-application work, read the relevant [shared arc42 chapter](https://github.com/findmydoc-platform/platform-architecture#read-the-architecture) first. The Dashboard owns its session, BFF, and frontend.

If a change may affect another repository or a shared architecture claim, follow the [platform maintenance guide](https://github.com/findmydoc-platform/platform-architecture/blob/main/MAINTENANCE.md) for companion updates and evidence. Refactors that preserve shared relationships stay local. If you cannot access the shared repository, use the local entry and report which shared sources you could not verify.

## Code exploration

When CodeGraph is available, start with a focused `codegraph_explore` query for unfamiliar call chains, indirect consumers, or flows across Website and Clinic Dashboard. Verify decisive links in source and use targeted `rg` searches for gaps. For straightforward edits confined to a known file, read it directly.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Codex Reviewers

- Before handoff, use the `$review-gate` skill after local validation. It is the authoritative source for reviewer routing, the Dependabot patch exception, approval, execution, finding handling, severity gates, and retained artifacts; never run AI reviewers without explicit user approval.
- CI validates deterministic reviewer contracts only. It must not start AI reviewers.

## Pull Request Metadata Rules

- Use `.github/PULL_REQUEST_TEMPLATE.md` as the authoritative PR-body contract and keep every section complete. Use a conventional title accepted by `.github/workflows/pr-gates.yml`; keep its summary imperative and <= 72 characters.
- Build PR descriptions in a temporary Markdown file or heredoc, pass them with `gh pr create --body-file` or `gh pr edit --body-file`, never inline multiline bodies through shell quoting, and verify the rendered body with `gh pr view --json body`.
