import { readFile, realpath, stat } from "node:fs/promises"
import path from "node:path"

function literalFilePattern(file) {
  return file.replace(/[[\]()*?+!@]/gu, (character) => `[${character}]`)
}

async function selectedFile(value, kind) {
  if (path.isAbsolute(value)) throw new Error(`${kind} must be a repository-relative file.`)
  const absolute = await realpath(path.resolve(value)).catch(() => undefined)
  const relative = absolute && path.relative(process.cwd(), absolute).split(path.sep).join("/")
  if (!absolute || !(await stat(absolute)).isFile()) throw new Error(`${kind} file does not exist: ${value}`)

  const valid =
    kind === "Production"
      ? relative.startsWith("src/") &&
        /\.tsx?$/u.test(relative) &&
        !/\.(?:test|spec|stories)\.tsx?$/u.test(relative) &&
        !/(?:^|\/)(?:__tests__|tests|testing|fixtures)(?:\/|$)/u.test(relative)
      : /^tests\/(?:unit|integration)\/.+\.test\.tsx?$/u.test(relative)
  if (!valid) throw new Error(`${kind} file is outside the supported source or test scope: ${value}`)
  return relative
}

export async function runMutation({
  mutation,
  testFiles,
  dryRunOnly,
  directory = "coverage/mutation",
  incrementalFile,
}) {
  const match = /^([^:]+)(?::([1-9]\d*)-([1-9]\d*))?$/u.exec(mutation)
  if (!match) throw new Error("Use a production file with an optional positive start-end line range.")
  const file = await selectedFile(match[1], "Production")
  if (match[2]) {
    const lines = (await readFile(file, "utf8")).split(/\r?\n/u).length
    if (Number(match[2]) > Number(match[3]) || Number(match[3]) > lines) {
      throw new Error("The mutation line range must be ordered and within the selected file.")
    }
  }
  const pattern = literalFilePattern(file)
  const mutate = match[2] ? `${pattern}:${match[2]}-${match[3]}` : pattern
  const tests = [...new Set(await Promise.all(testFiles.map((test) => selectedFile(test, "Test"))))]
  process.env.FMD_MUTATION_TESTS = JSON.stringify(tests.map((test) => [test, literalFilePattern(test)]))
  const { Stryker } = await import("@stryker-mutator/core")
  return await new Stryker({
    configFile: false,
    mutate: [mutate],
    testRunner: "vitest",
    plugins: ["@stryker-mutator/vitest-runner"],
    vitest: { configFile: "vitest.mutation.config.ts", related: false },
    dryRunOnly,
    ...(incrementalFile ? { incremental: true, incrementalFile } : {}),
    thresholds: { break: null },
    reporters: ["progress", "clear-text", "html", "json"],
    htmlReporter: { fileName: `${directory}/mutation.html` },
    jsonReporter: { fileName: `${directory}/mutation.json` },
    ignorePatterns: [
      "/.git",
      "**/.env",
      "**/.env.*",
      "**/.vercel/**",
      "/.next/**",
      "/coverage/**",
      "/playwright-report/**",
      "/test-results/**",
      "/storybook-static/**",
      "/.artifacts/**",
    ],
  }).runMutationTest()
}
