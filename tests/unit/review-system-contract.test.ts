import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const { verifyReviewSystem } =
  await import("../../.codex/skills/review-gate/scripts/verify-review-system.mjs")

let fixtureRoot: string

function write(relativePath: string, content: string) {
  writeFileSync(path.join(fixtureRoot, relativePath), content)
}

beforeEach(() => {
  fixtureRoot = mkdtempSync(path.join(tmpdir(), "review-system-"))
  cpSync(path.join(process.cwd(), ".codex"), path.join(fixtureRoot, ".codex"), { recursive: true })
  cpSync(path.join(process.cwd(), "package.json"), path.join(fixtureRoot, "package.json"))
})

afterEach(() => {
  rmSync(fixtureRoot, { recursive: true, force: true })
})

describe("review system verification", () => {
  it("accepts the configured reviewer system", () => {
    expect(verifyReviewSystem(fixtureRoot)).toEqual([])
  })

  it.each([
    ".codex/agents/security-reviewer.toml",
    ".codex/skills/review-gate/scripts/collect-review-context.mjs",
  ])("rejects a missing required file: %s", (relativePath) => {
    rmSync(path.join(fixtureRoot, relativePath))

    expect(verifyReviewSystem(fixtureRoot)).toContain(`Missing ${relativePath}`)
  })

  it("rejects a missing package entrypoint", () => {
    const packageJson = JSON.parse(readFileSync(path.join(fixtureRoot, "package.json"), "utf8"))
    delete packageJson.scripts["review:route"]
    write("package.json", JSON.stringify(packageJson))

    expect(verifyReviewSystem(fixtureRoot)).toContain("package.json must expose review:route")
  })

  it.each([
    {
      name: "another_role",
      sandboxMode: "read-only",
      error: "logic-reviewer must declare its role name logic_reviewer",
    },
    {
      name: "logic_reviewer",
      sandboxMode: "workspace-write",
      error: "logic_reviewer must use read-only sandbox mode",
    },
  ])("rejects incompatible reviewer settings: $name / $sandboxMode", ({ name, sandboxMode, error }) => {
    write(".codex/agents/logic-reviewer.toml", `name = "${name}"\nsandbox_mode = "${sandboxMode}"\n`)

    expect(verifyReviewSystem(fixtureRoot)).toEqual([error])
  })
})
