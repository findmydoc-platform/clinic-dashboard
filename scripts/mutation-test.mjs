import { readFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { runMutation } from "./mutation-runner.mjs"
import { mutationRange, readRegistry } from "./mutation-selection.mjs"

const usage =
  "Usage: pnpm test:mutation --mutate <src-file[:start-end]> --testFiles <test-file> [--testFiles <test-file>] [--dryRunOnly]"

try {
  const { values } = parseArgs({
    options: {
      mutate: { type: "string" },
      testFiles: { type: "string", multiple: true },
      target: { type: "string" },
      dryRunOnly: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  })
  if (values.help) {
    console.log(usage)
  } else {
    let { mutate, testFiles } = values
    if (values.target) {
      if (mutate || testFiles) throw new Error("Choose a registered target or an explicit selection.")
      const target = readRegistry(process.cwd()).targets[values.target]
      if (!target) throw new Error(`Unknown mutation target: ${values.target}`)
      mutate = await mutationRange(target, readFileSync(target.mutate.split(":")[0], "utf8"))
      testFiles = target.tests
    }
    if (!mutate || !testFiles?.length)
      throw new Error("Explicit --mutate and --testFiles selections are required.")
    const mutants = await runMutation({ mutation: mutate, testFiles, dryRunOnly: values.dryRunOnly })
    if (!values.dryRunOnly && mutants.length === 0) {
      throw new Error("No mutants were generated. Select a production file or range with executable logic.")
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Mutation testing failed.")
  console.error(usage)
  process.exitCode = 1
}
