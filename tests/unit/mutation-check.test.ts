import { execFileSync, spawnSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const scripts = resolve(import.meta.dirname, "../../scripts")
const source = "src/critical/access.ts"
const unitTest = "tests/unit/access.test.ts"
const dependency = "src/critical/permissions.ts"
const allowed = "export const permission = true\n"
const lockfile = "pnpm-lock.yaml"
const installedLock = "node_modules/.pnpm/lock.yaml"
const skipRow = "- [ ] Mutation testing: Not applicable. No affected mutation targets."
const passRow = "- [x] Mutation testing: access (baseline passed, 1 killed, 0 equivalent, 0 deferred)"
const decisionFile = "tests/unit/access.mutation.json"
const original = "export const allowed = true\n"
const mutant = { line: 1, column: 24, mutatorName: "BooleanLiteral", replacement: "false" }
const policy = {
  critical: ["src/critical/**"],
  exclusions: {
    [dependency]: "Covered by the separately validated permissions policy.",
    "src/critical/externally-tested.ts": "Covered by the provider contract.",
  },
  targets: {
    access: { mutate: source, tests: [unitTest], dependencies: [dependency], decisions: decisionFile },
  },
}
let root: string
const engine = `
import { existsSync, readFileSync, writeFileSync } from "node:fs"
export class Stryker {
  constructor(options) { this.options = options }
  async runMutationTest() {
    console.log("Stryker fixture executed")
    const file = this.options.mutate[0].split(":")[0]
    const tests = JSON.parse(process.env.FMD_MUTATION_TESTS)
    const source = readFileSync(file, "utf8")
    const observed = [source, ...tests.map(([test]) => readFileSync(test, "utf8")), readFileSync(${JSON.stringify(dependency)}, "utf8")]
    if (observed.some((content) => content.includes("workingTreeOnly"))) throw new Error("Initial run failed on working tree input")
    const previous = this.options.incrementalFile && existsSync(this.options.incrementalFile)
      ? JSON.parse(readFileSync(this.options.incrementalFile, "utf8"))
      : undefined
    const status = previous?.files[file].mutants[0].status ?? process.env.MUTATION_FIXTURE_STATUS ?? "Killed"
    if (status === "BaselineFailed") throw new Error("Initial run failed")
    const baseline = Object.fromEntries(tests.map(([test]) => [test, { tests: [{ id: "0", name: "access is allowed" }] }]))
    const { line, column, ...mutation } = ${JSON.stringify(mutant)}
    const mutants = [{ ...mutation, id: "0", status, location: { start: { line, column }, end: { line, column: column + 4 } } }]
    const report = {
      schemaVersion: "1.0",
      files: { [file]: { source, mutants: status === "Partial" ? [] : mutants } },
      testFiles: status === "MissingBaseline" ? {} : baseline,
    }
    writeFileSync(this.options.jsonReporter.fileName, JSON.stringify(report))
    if (this.options.incrementalFile) writeFileSync(this.options.incrementalFile, JSON.stringify(report))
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
    ["--import", `data:text/javascript,${encodeURIComponent(loader)}`, "scripts/mutation-check.mjs", ...args],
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
  put(dependency, allowed)
  put(unitTest, "export {}\n")
  put("config/mutation.json", JSON.stringify(policy))
  put(".gitignore", "/coverage/\n/node_modules/\n")
  put(lockfile, "{}\n")
  put(installedLock, "{}\n")
  mkdirSync(join(root, "scripts"))
  for (const script of ["check", "evidence", "git", "runner", "selection"]) {
    const name = `mutation-${script}.mjs`
    cpSync(join(scripts, name), join(root, "scripts", name))
  }
  symlinkSync(
    resolve(scripts, "../node_modules/typescript-legacy"),
    join(root, "node_modules/typescript-legacy"),
  )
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
    expect(result.stdout.trim()).toBe(skipRow)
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

  function push(revision: string, remote = "refs/heads/topic") {
    return check(["--pre-push"], undefined, `refs/heads/topic ${revision} ${remote} ${"0".repeat(40)}\n`)
  }

  it("validates the checked-out outgoing revision with committed source, tests, and named dependencies", () => {
    put(source, "export const allowed = false\n")
    put(unitTest, "export const committed = true\n")
    put(dependency, "export const permission = false\n")
    git("add", source, unitTest, dependency)
    git("commit", "--quiet", "--message=outgoing")
    const outgoing = git("rev-parse", "HEAD")
    for (const file of [source, unitTest, dependency]) put(file, "export const workingTreeOnly = true\n")
    git("add", unitTest)

    expect(check().stderr).toContain("Initial run failed on working tree input")
    const result = push(outgoing)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain("Stryker fixture executed")
    expect(result.stdout).toContain(passRow)
  })

  it("requires a matching checked-out runner to generate outgoing evidence", () => {
    put(unitTest, "export const committed = true\n")
    git("add", unitTest)
    git("commit", "--quiet", "--message=outgoing")
    const runner = "scripts/mutation-runner.mjs"
    const script = readFileSync(join(root, runner), "utf8")
    put(
      runner,
      script.replace("  const match =", '  throw new Error("Working tree runner");\n  const match ='),
    )

    const result = push(git("rev-parse", "HEAD"))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("Restore the mutation runner from the selected revision")
    expect(result.stdout).not.toContain("Stryker fixture executed")
  })

  it("requires the installed lockfile for the selected revision before running", () => {
    put(unitTest, "export const committed = true\n")
    git("add", unitTest)
    git("commit", "--quiet", "--message=outgoing")
    const outgoing = git("rev-parse", "HEAD")
    put(installedLock, "different install\n")

    const result = push(outgoing)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("pnpm install --frozen-lockfile")
    expect(result.stdout).not.toContain("Stryker fixture executed")
    put(installedLock, "{}\n")
    expect(push(outgoing).status).toBe(0)
  })

  it("requires deliberate checkout for missing off-HEAD evidence and reuses exact evidence afterwards", () => {
    const base = git("rev-parse", "HEAD")
    git("switch", "--quiet", "--create", "topic")
    put(unitTest, "export const committed = true\n")
    put(lockfile, "different revision\n")
    git("add", unitTest, lockfile)
    git("commit", "--quiet", "--message=outgoing")
    const outgoing = git("rev-parse", "HEAD")
    git("switch", "--quiet", "--detach", base)

    const result = push(outgoing)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`Check out ${outgoing}`)
    expect(result.stdout).not.toContain("Stryker fixture executed")

    git("switch", "--quiet", "topic")
    put(installedLock, "different revision\n")
    expect(push(outgoing).status).toBe(0)
    git("switch", "--quiet", "--detach", base)
    put(installedLock, "{}\n")
    expect(push(outgoing).stdout.trim()).toBe(passRow)
  })

  it("skips tags even when the referenced commit changes a registered target", () => {
    put(source, "export const allowed = false\n")
    git("add", source)
    git("commit", "--quiet", "--message=outgoing")
    const tip = git("rev-parse", "HEAD")
    git("tag", "--annotate", "fixture", "--message=fixture", tip)
    const result = push(git("rev-parse", "fixture"), "refs/tags/fixture")
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout.trim()).toBe("")
  })

  it("skips an unrelated pre-rollout branch but requires the registry for affected revisions", () => {
    git("switch", "--quiet", "--create", "older")
    git("rm", "--quiet", "config/mutation.json")
    git("commit", "--quiet", "--message=older-base")
    const older = git("rev-parse", "HEAD")
    git("update-ref", "refs/remotes/origin/main", older)
    put("README.md", "An unrelated change.\n")
    git("add", "README.md")
    git("commit", "--quiet", "--message=docs")
    const docs = git("rev-parse", "HEAD")
    put(unitTest, "export const changed = true\n")
    git("add", unitTest)
    git("commit", "--quiet", "--message=affected")
    const affected = git("rev-parse", "HEAD")
    git("switch", "--quiet", "main")
    expect(push(docs).stdout.trim()).toBe(skipRow)
    const result = push(affected)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("Include the mutation workflow")
  })

  it("blocks removal of the registry", () => {
    git("switch", "--quiet", "--create", "topic")
    git("rm", "--quiet", "config/mutation.json")
    git("commit", "--quiet", "--message=remove-registry")
    const tip = git("rev-parse", "HEAD")
    git("switch", "--quiet", "main")
    const result = push(tip)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("Include the mutation workflow")
  })

  it("requires classification for a changed critical file named as a dependency", () => {
    put("config/mutation.json", JSON.stringify({ ...policy, exclusions: {} }))
    put(dependency, "export const permission = false\n")
    expect(check().stderr).toContain(dependency)
  })

  it("reuses complete evidence and produces a deterministic PR row", () => {
    put(source, "export const allowed = (true)\n")
    const first = check()
    expect(first.status, first.stderr).toBe(0)
    expect(first.stdout).toContain("Stryker fixture executed")
    expect(check().stdout).not.toContain("Stryker fixture executed")

    const row = check(["--report"])
    expect(row.status, row.stderr).toBe(0)
    expect(row.stdout).toBe(`${passRow}\n`)
    put("pr.md", "Before\n- [ ] Mutation testing: pending\nAfter\n")
    expect(check(["--report", "--pr-body", "pr.md"]).stdout).toBe(row.stdout)
    expect(readFileSync(join(root, "pr.md"), "utf8")).toBe(`Before\n${row.stdout}After\n`)
  })

  it.each([source, unitTest, dependency, "vitest.config.ts"])(
    "reruns without incremental results when %s changes",
    (file) => {
      put(unitTest, "export const fixture = true\n")
      expect(check().status).toBe(0)
      put(file, `${file === source ? original : ""}export const changed = true\n`)
      expect(check(["--report"]).status).toBe(1)
      const result = check([], "Survived")
      expect(result.status).toBe(1)
      expect(result.stderr).toContain("Survived")
      expect(result.stdout).toContain("Stryker fixture executed")
    },
  )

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
      const blocked = check([], "Survived")
      expect(blocked.status).toBe(1)
      const sha = /Logic SHA-256: ([a-f0-9]{64})/u.exec(blocked.stderr)?.[1]
      expect(sha).toBeDefined()
      put(
        decisionFile,
        JSON.stringify({
          "access-literal": {
            kind,
            mutant,
            sourceSha256: sha,
            reason: "Synthetic decision for command tests.",
            ...(kind === "deferred" ? { owner: "Access team" } : {}),
          },
        }),
      )
      const report = check(["--report"])
      expect(report.status, report.stderr).toBe(0)
      expect(report.stdout).toContain(`[access-literal](${decisionFile})`)
      put(dependency, "export const permission = false\n")
      const stale = check([], "Survived")
      expect(stale.status).toBe(1)
      expect(stale.stderr).toContain("Survived")
    },
  )
})
