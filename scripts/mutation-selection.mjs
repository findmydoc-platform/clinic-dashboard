import { readFileSync } from "node:fs"
import { matchesGlob } from "node:path"

export const registryPath = "config/mutation.json"

function parseSource(ts, file, source) {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  if (parsed.parseDiagnostics.length) throw new Error(`Could not classify invalid source: ${file}`)
  return parsed
}

async function isDeclarative(file, source) {
  const { default: ts } = await import("typescript-legacy")
  return parseSource(ts, file, source).statements.every(
    (node) =>
      ts.isTypeAliasDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) ||
      (ts.isExportDeclaration(node) && (node.isTypeOnly || !!node.moduleSpecifier)),
  )
}

export function readRegistry(root) {
  return JSON.parse(readFileSync(`${root}/${registryPath}`, "utf8"))
}

export async function affectedTargets(registry, changed, read, all, sharedInputs) {
  const targets = Object.entries(registry.targets).sort(([a], [b]) => a.localeCompare(b, "en"))
  const registered = new Set(targets.map(([, target]) => target.mutate.split(":")[0]))
  const unclassified = []
  for (const file of changed) {
    if (!/\.[cm]?[jt]sx?$/u.test(file) || !registry.critical.some((glob) => matchesGlob(file, glob))) continue
    if (
      registered.has(file) ||
      (Object.hasOwn(registry.exclusions, file) && registry.exclusions[file]?.trim())
    )
      continue
    const source = read(file)
    if (source !== undefined && !(await isDeclarative(file, source))) unclassified.push(file)
  }
  if (unclassified.length) {
    throw new Error(
      `Register a mutation target or record an exclusion in ${registryPath} for these changed executable files:\n${unclassified.sort().join("\n")}`,
    )
  }
  return targets.filter(([, target]) => {
    const inputs = [target.mutate.split(":")[0], ...target.dependencies, ...target.tests]
    return (
      all ||
      changed.some((file) => inputs.includes(file)) ||
      changed.includes(registryPath) ||
      (target.decisions && changed.includes(target.decisions)) ||
      changed.some((file) => sharedInputs.some((pattern) => matchesGlob(file, pattern)))
    )
  })
}

export async function mutationRange(target, source) {
  const file = target.mutate.split(":")[0]
  if (!target.function) return target.mutate
  const { default: ts } = await import("typescript-legacy")
  const parsed = parseSource(ts, file, source)
  const declarations = parsed.statements.filter(
    (node) => ts.isFunctionDeclaration(node) && node.body && node.name?.text === target.function,
  )
  if (declarations.length !== 1) throw new Error(`Expected one function ${target.function} in ${file}.`)
  const [declaration] = declarations
  const start = parsed.getLineAndCharacterOfPosition(declaration.getStart(parsed)).line + 1
  const end = parsed.getLineAndCharacterOfPosition(declaration.end).line + 1
  return `${file}:${start}-${end}`
}
