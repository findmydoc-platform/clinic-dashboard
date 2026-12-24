import { matchesGlob } from "node:path"
import { defineConfig, type TestProjectInlineConfiguration } from "vitest/config"
import config from "./vitest.config"

const selected = new Map<string, string>(JSON.parse(process.env.FMD_MUTATION_TESTS ?? "[]"))
const projects: TestProjectInlineConfiguration[] = []
const matched = new Set<string>()
for (const project of config.test?.projects ?? []) {
  if (typeof project !== "object" || !("test" in project) || !project.test) continue
  const { name, include, exclude } = project.test
  if (name !== "unit" && name !== "unit-dom" && name !== "integration") continue
  const patterns = []
  for (const [file, pattern] of selected) {
    if (
      !include?.some((glob) => matchesGlob(file, glob)) ||
      exclude?.some((glob) => matchesGlob(file, glob))
    ) {
      continue
    }
    patterns.push(pattern)
    matched.add(file)
  }
  if (patterns.length) projects.push({ ...project, test: { ...project.test, include: patterns } })
}
if (!matched.size || matched.size !== selected.size) {
  throw new Error("Each selected mutation test must belong to a unit or integration Vitest project.")
}
export default defineConfig({ test: { projects } })
