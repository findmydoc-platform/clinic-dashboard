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

export function readHead(file) {
  const match = fileList("ls-tree", "-r", "--name-only", "-z", "HEAD", "--", file)
  return match.includes(file) ? git("show", `HEAD:${file}`).toString() : undefined
}

export function requireInstalledLock(inputs) {
  const selectedLock = inputs.read("pnpm-lock.yaml")
  if (selectedLock === undefined || read("node_modules/.pnpm/lock.yaml") !== selectedLock) {
    throw new Error("Install dependencies from the selected revision with pnpm install --frozen-lockfile.")
  }
}

export async function inOutgoingTree(inputs, run) {
  if (inputs.head && inputs.head !== commit("HEAD")) {
    throw new Error(`Check out ${inputs.head} and run pnpm test:mutation:check --push ${inputs.head}.`)
  }
  requireInstalledLock(inputs)
  if (!inputs.head) return run()
  const scripts = [...inputs.files()].filter((file) => /^scripts\/mutation-.+\.mjs$/u.test(file))
  if (scripts.some((file) => inputs.read(file) !== read(file))) {
    throw new Error("Restore the mutation runner from the selected revision before running mutation tests.")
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
