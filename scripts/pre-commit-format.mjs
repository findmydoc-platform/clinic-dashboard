#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process"
import { lstatSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { ESLint } from "eslint"
import { getFileInfo } from "prettier"

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url))

function gitPaths(args) {
  return execFileSync("git", args, { cwd: repositoryRoot, encoding: "utf8" }).split("\0").filter(Boolean)
}

const stagedFiles = gitPaths(["diff", "--cached", "--name-only", "--diff-filter=ACMRT", "-z"])
const eslint = new ESLint({ cwd: repositoryRoot })
const formatTargets = []
const lintTargets = []

for (const filePath of stagedFiles) {
  const absolutePath = resolve(repositoryRoot, filePath)
  if (!lstatSync(absolutePath, { throwIfNoEntry: false })?.isFile()) continue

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
  const unstagedFiles = new Set(gitPaths(["diff", "--name-only", "-z"]))
  const partiallyStagedFiles = [...targets].filter((filePath) => unstagedFiles.has(filePath))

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
