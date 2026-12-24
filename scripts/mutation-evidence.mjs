import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"
import { inOutgoingTree, read, requireInstalledLock } from "./mutation-git.mjs"
import { runMutation } from "./mutation-runner.mjs"
import { mutationRange } from "./mutation-selection.mjs"

export const sharedInputs = [
  ".npmrc",
  ".pnpmfile.cjs",
  "package.json",
  "pnpm-lock.yaml",
  "scripts/mutation-*.mjs",
  "tests/setup/**",
  "tsconfig.json",
  "vitest*.config.ts",
]

function digest(value) {
  return createHash("sha256").update(value).digest("hex")
}

function readStamp(file) {
  const value = read(file)
  if (value) {
    try {
      return JSON.parse(value)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
  }
}

function fingerprint(target, selection, inputs, sourceFile) {
  const files = new Set([...target.tests, ...target.dependencies])
  for (const file of inputs.files()) {
    if (sharedInputs.some((pattern) => matchesGlob(file, pattern))) files.add(file)
  }
  const dependencies = [...files].sort().map((file) => [file, inputs.read(file) ?? null])
  return digest(
    JSON.stringify([
      process.version,
      process.platform,
      process.arch,
      selection,
      target.tests,
      dependencies,
      inputs.read(sourceFile),
    ]),
  )
}

function validateReport(name, target, report, sourceFile, source) {
  if (
    report.schemaVersion !== "1.0" ||
    report.files?.[sourceFile]?.source !== source ||
    !report.files[sourceFile].mutants?.length
  )
    throw new Error(`Missing or incomplete Stryker result for ${name}.`)
  if (target.tests.some((test) => !report.testFiles?.[test]?.tests?.length)) {
    throw new Error(`Missing baseline test results for ${name}.`)
  }
}

function summary(name, target, file, report, sourceSha256, decisions) {
  const counts = { killed: 0, equivalent: 0, deferred: 0 }
  const used = new Set()
  const problems = []
  for (const mutation of report.files[file].mutants) {
    if (mutation.status === "Killed") {
      counts.killed++
      continue
    }
    const { line, column } = mutation.location.start
    const mutant = { line, column, mutatorName: mutation.mutatorName, replacement: mutation.replacement }
    const match =
      mutation.status === "Survived" &&
      Object.entries(decisions).find(
        ([id, decision]) =>
          /^[a-z0-9][a-z0-9-]*$/u.test(id) &&
          decision.sourceSha256 === sourceSha256 &&
          decision.reason?.trim() &&
          (decision.kind === "equivalent" || (decision.kind === "deferred" && decision.owner?.trim())) &&
          Object.entries(mutant).every(([key, value]) => decision.mutant?.[key] === value),
      )
    if (match) {
      counts[match[1].kind]++
      used.add(match[0])
    } else {
      problems.push(`${mutation.status} ${file}:${line}:${column} ${JSON.stringify(mutant)}`)
    }
  }
  if (problems.length)
    throw new Error(`${name} blocked:\n${problems.join("\n")}\nLogic SHA-256: ${sourceSha256}`)
  const links = [...used].sort().map((id) => `[${id}](${target.decisions})`)
  return `${name} (baseline passed, ${counts.killed} killed, ${counts.equivalent} equivalent, ${counts.deferred} deferred)${links.length ? ` ${links.join(", ")}` : ""}`
}

export async function checkTarget(name, target, inputs, output, reportOnly) {
  if (!/^[a-z][a-z0-9-]*$/u.test(name) || !target.tests.length)
    throw new Error(`Invalid mutation target: ${name}`)
  const file = target.mutate.split(":")[0]
  const source = inputs.read(file)
  if (source === undefined) throw new Error(`Missing mutation source: ${file}`)
  const selection = await mutationRange(target, source)
  const key = fingerprint(target, selection, inputs, file)
  const logicInputs = [
    ...new Set([file, ...target.dependencies.filter((path) => path.startsWith("src/"))]),
  ].sort()
  const sourceSha256 = digest(JSON.stringify(logicInputs.map((path) => [path, inputs.read(path) ?? null])))
  const directory = join(output, name)
  const stampPath = join(directory, "evidence.json")
  const reportPath = join(directory, "mutation.json")
  const raw = read(reportPath)
  const stamp = readStamp(stampPath)
  let report
  if (raw && stamp?.key === key && stamp.report === digest(raw)) {
    report = JSON.parse(raw)
  } else {
    if (reportOnly)
      throw new Error(`Missing or stale mutation evidence for ${name}. Run pnpm test:mutation:check.`)
    mkdirSync(directory, { recursive: true })
    const temporary = mkdtempSync(join(directory, "run-"))
    try {
      const mutants = await inOutgoingTree(inputs, () =>
        runMutation({
          mutation: selection,
          testFiles: target.tests,
          directory: temporary,
        }),
      )
      const generated = read(join(temporary, "mutation.json"))
      if (!generated || !mutants.length) throw new Error(`Missing or incomplete Stryker result for ${name}.`)
      report = JSON.parse(generated)
      validateReport(name, target, report, file, source)
      const results = report.files[file].mutants
      if (results.length !== mutants.length) throw new Error(`Incomplete mutant results for ${name}.`)
      requireInstalledLock(inputs)
      if (key !== fingerprint(target, selection, inputs, file))
        throw new Error(`Inputs changed during ${name}. Retry.`)
      if (
        results.every(({ status }) => status === "Killed" || status === "Survived" || status === "NoCoverage")
      ) {
        writeFileSync(join(temporary, "evidence.json"), JSON.stringify({ key, report: digest(generated) }))
        for (const artifact of ["mutation.html", "mutation.json", "evidence.json"]) {
          const generatedArtifact = join(temporary, artifact)
          if (artifact === "mutation.html" && read(generatedArtifact) === undefined) continue
          renameSync(generatedArtifact, join(directory, artifact))
        }
      }
    } finally {
      rmSync(temporary, { recursive: true, force: true })
    }
  }
  validateReport(name, target, report, file, source)
  const decisions = target.decisions ? JSON.parse(inputs.read(target.decisions)) : {}
  return summary(name, target, file, report, sourceSha256, decisions)
}
