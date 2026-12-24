import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseArgs } from "node:util"
import { checkTarget, sharedInputs } from "./mutation-evidence.mjs"
import { gitInputs, readHead } from "./mutation-git.mjs"
import { affectedTargets, registryPath } from "./mutation-selection.mjs"

const skipped = "- [ ] Mutation testing: Not applicable. No affected mutation targets."
const output = resolve("coverage/mutation")

function outgoingRevisions(input) {
  return [
    ...new Set(
      input
        .trim()
        .split("\n")
        .filter(Boolean)
        .flatMap((line) => {
          const fields = line.trim().split(/\s+/u)
          if (fields.length !== 4 || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(fields[1])) {
            throw new Error("Invalid pre-push ref data from Git.")
          }
          return fields[2].startsWith("refs/heads/") ? [fields[1]] : []
        })
        .filter((revision) => !/^0+$/u.test(revision)),
    ),
  ]
}

async function validate(values, revision) {
  const inputs = gitInputs(values.base, revision)
  const config = inputs.read(registryPath)
  if (config === undefined && (!revision || inputs.changed.includes(registryPath))) {
    throw new Error("Include the mutation workflow in the selected revision.")
  }
  const policy = config ?? readHead(registryPath)
  if (policy === undefined) throw new Error(`Missing mutation registry ${registryPath} for the current HEAD.`)
  const selected = await affectedTargets(
    JSON.parse(policy),
    inputs.changed,
    inputs.read,
    values.all,
    sharedInputs,
  )
  if (config === undefined && selected.length) {
    throw new Error("Include the mutation workflow in the selected revision.")
  }
  const rows = []
  for (const [name, target] of selected)
    rows.push(await checkTarget(name, target, inputs, output, values.report))
  return rows.length ? `- [x] Mutation testing: ${rows.join(" / ")}` : skipped
}

try {
  const { values } = parseArgs({
    options: {
      all: { type: "boolean" },
      base: { type: "string", default: "refs/remotes/origin/main" },
      push: { type: "string" },
      "pre-push": { type: "boolean" },
      report: { type: "boolean" },
      "pr-body": { type: "string" },
    },
  })
  if (values["pre-push"]) {
    if (values.push || values.report || values["pr-body"])
      throw new Error("Pre-push reads the ref updates from Git.")
    for (const revision of outgoingRevisions(readFileSync(0, "utf8")))
      console.log(await validate(values, revision))
  } else {
    const line = await validate(values, values.push)
    if (values["pr-body"]) {
      const body = readFileSync(values["pr-body"], "utf8")
      const marker = /^- \[[ x]\] Mutation testing:.*$/gmu
      if (body.match(marker)?.length !== 1)
        throw new Error("Expected one mutation testing row in the PR body.")
      writeFileSync(
        values["pr-body"],
        body.replace(marker, () => line),
      )
    }
    console.log(line)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
