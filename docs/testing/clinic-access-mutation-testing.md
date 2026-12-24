# Focused mutation testing

Mutation testing checks whether the Dashboard's existing Vitest tests detect changes to registered business rules. It uses the official StrykerJS Vitest runner on Node 24 and pnpm 10. Run `pnpm install --frozen-lockfile` and `pnpm hooks:install` to install dependencies and configure the Git hooks.

## Validate a change

```sh
pnpm test:mutation:check
pnpm test:mutation:report
```

The check compares the working tree, index, and untracked files with the merge base of `HEAD` and `origin/main`. Use `--base <ref>` for a branch based elsewhere and `--all` to check every registered target. Both commands accept `--push <revision>` to use the committed revision's inputs. Fetch `origin/main` if the reference is missing.

The pre-push hook checks outgoing branch tips and skips tags. For a required new run, check out the outgoing commit and install its locked dependencies. The check compares the installed lockfile and the checked-out mutation runner with the selected revision. Stryker reads the committed files from a temporary snapshot, so staged and unstaged edits stay out of the run. For an affected revision that is not checked out, the hook can reuse matching evidence or prints the checkout and validation commands. A branch from before the rollout can omit the registry when the current policy finds no affected target or unclassified critical file. Removing the registry blocks validation.

[The registry](../../config/mutation.json) records the source, tests, and named dependencies for each target. Changes to any of these inputs select the target. Register a changed executable file in a critical area as a mutation target or add an exact-path exclusion with a reason. Pure type declarations and direct re-exports qualify for automatic exclusion. Changes unrelated to the registry and its inputs produce a skip result. The pre-commit hook and GitHub Actions keep their regular validation steps.

The full check runs the selected tests on unchanged behavior before activating the mutants. It reuses complete Stryker evidence while the source, tests, named dependencies, runner configuration, lockfile, and Node runtime match. A change to these inputs starts a fresh Stryker run. Failed baseline tests, tool errors, timeouts, uncovered mutants, incomplete runs, and unresolved survivors block validation. Fix a confirmed test gap in the existing test suite and rerun the check.

## Review evidence

Copy the generated Markdown row from `pnpm test:mutation:report` into the PR's **Validation** section. To replace the existing mutation row in a local PR body file, pass `--pr-body <file>`. Generate the report with the same selection flags as the check. The report command validates saved evidence and prints the baseline outcome and mutant counts, or a skip reason. Full JSON and HTML reports stay in `coverage/mutation/<target>/`.

Keep recorded decisions in the JSON file named in the target registry, alongside its tests. Use a descriptive entry ID with `kind`, `sourceSha256`, `mutant`, and `reason`. The mutant identifies its line, column, mutator name, and replacement. The failure output prints those fields and the SHA-256 of the target file and its named source dependencies. Set `kind` to `equivalent` when the replacement demonstrably preserves behavior. For an explicitly deferred test gap, set `kind` to `deferred` and add an `owner`. Changes to the affected logic invalidate the decision until reassessment. The generated PR row links to current decisions for review.

## Diagnose clinic route access

```sh
pnpm test:mutation:clinic-access --dryRunOnly
pnpm test:mutation:clinic-access
```

The pilot selection is `resolveClinicDashboardRouteAccess`. Its existing unit tests cover clinic selection, independent view and edit rights, upstream failure, and verified sessions. Its integration tests exercise profile reads through the route access resolver, session verification, and the Payload access contract with synthetic provider responses. The tests require no live Supabase or Payload service.

## Diagnose inquiry reply eligibility

```sh
pnpm test:mutation --target inquiry-reply --dryRunOnly
pnpm test:mutation --target inquiry-reply
```

The `inquiry-reply` target mutates `canReplyToInquiry` and runs the existing inquiry queue behavior suite. When the server allows a reply, the suite checks that the queue opens the reply composer only for an open, bound inquiry outside spam. It also checks that the queue respects a server denial.

## Diagnose an explicit selection

For other investigations, pass a literal production filename and one or more test files. All paths are relative to the repository root. Add `:start-end` to restrict the mutation range and `--dryRunOnly` to check the baseline alone.

```sh
pnpm test:mutation --mutate src/features/clinic-dashboard/auth/server/route-access.ts --testFiles tests/unit/clinic-dashboard-route-access.test.ts
```

Diagnostic results go to `coverage/mutation/mutation.json` and `coverage/mutation/mutation.html`. Run the registered check to generate PR evidence. The [original pilot PR](https://github.com/findmydoc-platform/clinic-dashboard/pull/297) records how mutation testing exposed a missing denial case for a clinic API prefix nested under another route.
