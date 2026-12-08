import { describe, expect, it } from "vitest"
// @ts-expect-error The CI classifier is an executable JavaScript tool without declaration files.
import { classifyChanges } from "../../scripts/ci/change-scope.mjs"

describe("Git ignore change routing", () => {
  it("skips application checks and preview for a root ignore-only change", () => {
    const scope = classifyChanges([{ status: "modified", filename: ".gitignore" }])
    expect(scope.check).toBe(false)
    expect(scope.preview).toBe(false)
    expect(scope.codeql_js).toBe(false)
  })

  it("keeps full validation for mixed or unknown root dotfiles", () => {
    for (const filename of ["src/app/page.tsx", ".env.example", ".unknown"]) {
      const scope = classifyChanges([
        { status: "modified", filename: ".gitignore" },
        { status: "modified", filename },
      ])
      expect(scope.check).toBe(true)
      expect(scope.preview).toBe(true)
    }
  })

  it("keeps full validation when change detection is incomplete", () => {
    const scope = classifyChanges([{ status: "modified", filename: ".gitignore" }], { complete: false })
    expect(scope.check).toBe(true)
    expect(scope.preview).toBe(true)
  })
})
