import { createHash } from "node:crypto"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const command = resolve(import.meta.dirname, "../../scripts/mutation-check.mjs")
const source = "src/critical/access.ts"
const unitTest = "tests/unit/access.test.ts"
const dependency = "src/critical/permissions.ts"
const decisionFile = "tests/unit/access.mutation.json"
const original = "export const allowed = true\n"
const mutant = { line: 1, column: 24, mutatorName: "BooleanLiteral", replacement: "false" }
const policy = {
  critical: ["src/critical/**"],
  exclusions: { "src/critical/externally-tested.ts": "Covered by the provider contract." },
  targets: {
    access: { mutate: source, tests: [unitTest], dependencies: [dependency], decisions: decisionFile },
  },
}
let root: string
const engine = `
import { readFileSync, writeFileSync } from "node:fs"
export class Stryker {
  constructor(options) { this.options = options }
  async runMutationTest() {
    console.log("Stryker fixture executed")
    const status = process.env.MUTATION_FIXTURE_STATUS ?? "Killed"
    if (status === "BaselineFailed") throw new Error("Initial run failed")
    const file = this.options.mutate[0].split(":")[0]
    const tests = JSON.parse(process.env.FMD_MUTATION_TESTS)
    const baseline = Object.fromEntries(tests.map(([test]) => [test, { tests: [{ id: "0", name: "access is allowed" }] }]))
    const { line, column, ...mutation } = ${JSON.stringify(mutant)}
    const mutants = [{ ...mutation, id: "0", status, location: { start: { line, column }, end: { line, column: column + 4 } } }]
    const report = {
      schemaVersion: "1.0",
      files: { [file]: { source: readFileSync(file, "utf8"), mutants: status === "Partial" ? [] : mutants } },
      testFiles: status === "MissingBaseline" ? {} : baseline,
    }
    writeFileSync(this.options.jsonReporter.fileName, JSON.stringify(report))
    writeFileSync(this.options.incrementalFile, JSON.stringify(report))
    return mutants
  }
}`
const loader = `
import { registerHooks } from "node:module"
registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === "@stryker-mutator/core"
      ? { url: ${JSON.stringify(`data:text/javascript,${encodeURIComponent(engine)}`)}, shortCircuit: true }
      : nextResolve(specifier, context)
  }
})`

function put(file: string, value: string) {
  const absolute = join(root, file)
  mkdirSync(dirname(absolute), { recursive: true })
  writeFileSync(absolute, value)
}

function git(...args: string[]) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
}

function check(args: string[] = [], status?: string, input?: string) {
  return spawnSync(
    process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(loader)}`, command, ...args],
    { cwd: root, encoding: "utf8", env: { ...process.env, MUTATION_FIXTURE_STATUS: status }, input },
  )
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "clinic-mutation-check-"))
  git("init", "--quiet", "--initial-branch=main")
  git("config", "user.name", "Mutation Check Test")
  git("config", "user.email", "mutation-check@example.com")
  git("config", "commit.gpgsign", "false")
  git("config", "core.hooksPath", ".git/hooks")
  put(source, original)
  put(decisionFile, "{}\n")
  put(dependency, "export const permission = true\n")
  put(unitTest, "export {}\n")
  put("config/mutation.json", JSON.stringify(policy))
  put(".gitignore", "/coverage/\n")
  git("add", ".")
  git("commit", "--quiet", "--message=fixture")
  git("update-ref", "refs/remotes/origin/main", "HEAD")
})

afterEach(() => {
  rmSync(root, { force: true, recursive: true })
})

describe("focused mutation validation", () => {
  it("reports unrelated work without running Stryker", () => {
    put("README.md", "An unrelated change.\n")
    const result = check(["--report"])
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout.trim()).toBe("- [ ] Mutation testing: Not applicable. No affected mutation targets.")
  })

  it.each([source, unitTest, dependency])("selects a change in %s", (file) => {
    put(file, "export const changed = true\n")
    const result = check(["--report"])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/Missing .*evidence for access/u)
  })

  it("requires classification for executable code alongside types and re-exports", () => {
    put("src/critical/types.ts", "export type Access = boolean\n")
    put("src/critical/barrel.ts", "export { allowed } from './access'\n")
    put("src/critical/externally-tested.ts", "export const allowed = true\n")
    expect(check().status).toBe(0)

    put("src/critical/barrel.ts", "export { allowed } from './access'\nexport const extra = true\n")
    const result = check()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("src/critical/barrel.ts")
  })

  it("checks the outgoing revision even when worktree and index differ", () => {
    put(dependency, "export const permission = false\n")
    git("add", dependency)
    git("commit", "--quiet", "--message=outgoing")
    const outgoing = git("rev-parse", "HEAD")
    git("switch", "--quiet", "--detach", "refs/remotes/origin/main")
    put("src/critical/local-only.ts", "export const changed = true\n")
    const result = check(
      ["--pre-push"],
      undefined,
      `refs/heads/topic ${outgoing} refs/heads/topic ${"0".repeat(40)}\n`,
    )
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain("access (1 baseline tests passed, 1 killed, 0 equivalent, 0 deferred)")
  })

  it("reuses complete evidence and produces a deterministic PR row", () => {
    put(source, "export const allowed = (true)\n")
    const first = check()
    expect(first.status, first.stderr).toBe(0)
    expect(first.stdout).toContain("Stryker fixture executed")
    expect(check().stdout).not.toContain("Stryker fixture executed")

    const row = check(["--report"])
    expect(row.status, row.stderr).toBe(0)
    expect(row.stdout).toBe(
      "- [x] Mutation testing: access (1 baseline tests passed, 1 killed, 0 equivalent, 0 deferred)\n",
    )
    put("pr.md", "Before\n- [ ] Mutation testing: pending\nAfter\n")
    expect(check(["--report", "--pr-body", "pr.md"]).stdout).toBe(row.stdout)
    expect(readFileSync(join(root, "pr.md"), "utf8")).toBe(`Before\n${row.stdout}After\n`)
  })

  it.each([dependency, "vitest.config.ts"])("replaces stale evidence when %s changes", (file) => {
    put(source, "export const allowed = (true)\n")
    expect(check().status).toBe(0)
    put(file, "export const changed = true\n")
    expect(check(["--report"]).status).toBe(1)
    expect(check().stdout).toContain("Stryker fixture executed")
  })

  it("retries when the local Stryker evidence is corrupt", () => {
    put(unitTest, "export const changed = true\n")
    expect(check().status).toBe(0)
    put("coverage/mutation/access/evidence.json", "{")
    expect(check(["--report"]).status).toBe(1)
    const recovered = check()
    expect(recovered.status, recovered.stderr).toBe(0)
    expect(recovered.stdout).toContain("Stryker fixture executed")
  })

  it.each([
    "BaselineFailed",
    "MissingBaseline",
    "Partial",
    "Timeout",
    "RuntimeError",
    "NoCoverage",
    "Survived",
  ])("blocks a %s result", (status) => {
    put(unitTest, "export const changed = true\n")
    expect(check([], status).status).toBe(1)
    expect(check(["--report"]).status).toBe(1)
  })

  it.each(["equivalent", "deferred"])(
    "accepts a current %s decision and rejects it after an edit",
    (kind) => {
      put(unitTest, "export const changed = true\n")
      expect(check([], "Survived").status).toBe(1)
      put(
        decisionFile,
        JSON.stringify({
          "access-literal": {
            kind,
            mutant,
            sourceSha256: createHash("sha256").update(original).digest("hex"),
            reason: "Synthetic decision for command tests.",
            ...(kind === "deferred" ? { owner: "Access team" } : {}),
          },
        }),
      )
      const report = check(["--report"])
      expect(report.status, report.stderr).toBe(0)
      expect(report.stdout).toContain(`[access-literal](${decisionFile})`)
      put(source, "export const allowed = (true)\n")
      const stale = check([], "Survived")
      expect(stale.status).toBe(1)
      expect(stale.stderr).toContain("Survived")
    },
  )
})
