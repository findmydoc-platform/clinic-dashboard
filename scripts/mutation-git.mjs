import { execFileSync } from "node:child_process"
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const git = (...args) => execFileSync("git", args, { maxBuffer: 16 * 1024 * 1024 })
const fileList = (...args) =>
  git(...args)
    .toString()
    .split("\0")
    .filter(Boolean)

export function read(file) {
  try {
    return readFileSync(file, "utf8")
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }
}

function commit(revision) {
  return git("rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`).toString().trim()
}

export function gitInputs(baseRef, revision) {
  const head = commit(revision ?? "HEAD")
  const base = git("merge-base", commit(baseRef), head).toString().trim()
  const diff = (...refs) => fileList("diff", "--name-only", "--no-renames", "-z", ...refs, "--")
  if (revision) {
    const files = new Set(fileList("ls-tree", "-r", "--name-only", "-z", head))
    return {
      head,
      changed: diff(base, head),
      files: () => files,
      read: (file) => (files.has(file) ? git("show", `${head}:${file}`).toString() : undefined),
    }
  }
  const others = () => fileList("ls-files", "--others", "--exclude-standard", "-z")
  return {
    changed: [...new Set([...diff(base), ...diff("--cached", base), ...others()])],
    files: () => new Set([...fileList("ls-files", "--cached", "-z"), ...others()]),
    read,
  }
}

export async function inOutgoingTree(inputs, run) {
  if (!inputs.head) return run()
  for (const file of ["pnpm-lock.yaml", ".pnpmfile.cjs"]) {
    if (inputs.read(file) !== read(file)) {
      throw new Error(
        "Check out the outgoing commit and install its dependencies before running mutation tests.",
      )
    }
  }
  const cwd = process.cwd()
  const temporary = mkdtempSync(join(tmpdir(), "clinic-mutation-outgoing-"))
  try {
    const archive = join(temporary, "snapshot.tar")
    const handle = openSync(archive, "wx")
    try {
      execFileSync("git", ["archive", "--format=tar", inputs.head], { stdio: ["ignore", handle, "pipe"] })
    } finally {
      closeSync(handle)
    }
    execFileSync("tar", ["-xf", archive, "-C", temporary])
    rmSync(archive)
    const dependencies = resolve(cwd, "node_modules")
    if (existsSync(dependencies)) symlinkSync(dependencies, join(temporary, "node_modules"), "dir")
    process.chdir(temporary)
    return await run()
  } finally {
    process.chdir(cwd)
    rmSync(temporary, { recursive: true, force: true })
  }
}
