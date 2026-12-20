#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process"
import { lstatSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { ESLint } from "eslint"
import { getFileInfo } from "prettier"

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url))

function gitFields(args) {
  return execFileSync("git", args, { cwd: repositoryRoot, encoding: "utf8" }).split("\0").filter(Boolean)
}

const stagedEntries = gitFields(["diff", "--cached", "--raw", "--no-renames", "--diff-filter=AMT", "-z"])
const eslint = new ESLint({ cwd: repositoryRoot })
const formatTargets = []
const lintTargets = []

for (let index = 0; index < stagedEntries.length; index += 2) {
  const [, stagedMode] = stagedEntries[index].split(" ")
  if (stagedMode !== "100644" && stagedMode !== "100755") continue

  const filePath = stagedEntries[index + 1]
  const absolutePath = resolve(repositoryRoot, filePath)

  const info = await getFileInfo(absolutePath, {
    ignorePath: [resolve(repositoryRoot, ".gitignore"), resolve(repositoryRoot, ".prettierignore")],
  })
  if (!info.ignored && info.inferredParser) formatTargets.push(filePath)
  if (/\.(?:[cm]?[jt]s|[jt]sx)$/.test(filePath) && !(await eslint.isPathIgnored(absolutePath))) {
    lintTargets.push(filePath)
  }
}

const targets = new Set([...formatTargets, ...lintTargets])
if (targets.size > 0) {
  const unstagedFiles = new Set(gitFields(["diff", "--name-only", "-z"]))
  const partiallyStagedFiles = [...targets].filter(
    (filePath) =>
      unstagedFiles.has(filePath) ||
      !lstatSync(resolve(repositoryRoot, filePath), { throwIfNoEntry: false })?.isFile(),
  )

  if (partiallyStagedFiles.length > 0) {
    console.error(
      [
        "Pre-commit checks aborted: files are partially staged.",
        ...partiallyStagedFiles.map((filePath) => `- ${JSON.stringify(filePath)}`),
        "Stage or stash the remaining changes, then commit again.",
      ].join("\n"),
    )
    process.exit(1)
  }
}

if (formatTargets.length > 0) {
  console.log(`[pre-commit] formatting ${formatTargets.length} staged file(s).`)
  execFileSync(
    "pnpm",
    [
      "exec",
      "prettier",
      "--write",
      "--ignore-unknown",
      "--",
      ...formatTargets.map((filePath) => `./${filePath}`),
    ],
    { cwd: repositoryRoot, stdio: "inherit" },
  )
  execFileSync("git", ["--literal-pathspecs", "add", "--", ...formatTargets], {
    cwd: repositoryRoot,
    stdio: "inherit",
  })
}

if (lintTargets.length > 0) {
  console.log(`[pre-commit] linting ${lintTargets.length} staged file(s).`)
  const result = spawnSync(
    "pnpm",
    ["exec", "eslint", "--max-warnings=0", "--", ...lintTargets.map((filePath) => `./${filePath}`)],
    { cwd: repositoryRoot, stdio: "inherit" },
  )
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}
