import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const cli = fileURLToPath(new URL("../bootstrap-cli.mjs", import.meta.url))
const noise = [
  "public/index.html",
  ".DS_Store",
  "content/.obsidian/workspace.json",
  "quartz/.quartz-cache/transpiled-build.mjs",
]
const url = "https://github.com/example/notes/pull/1"

// Only GitHub is stubbed. Every fetch, commit and push runs against real local Git repositories.
const gh = `#!/usr/bin/env node
const fs = require("node:fs")
const args = process.argv.slice(2)
if (process.env.FORBID_GH) {
  fs.appendFileSync(process.env.HOME + "/created", "unexpected gh call\\n")
  throw Error("Direct sync must not invoke gh")
}
if (args[0] === "auth" || args[0] === "--version") process.exit(0)
const flag = name => args[args.indexOf(name) + 1]
const head = flag("--head")
if (args[0] !== "pr" || !head || flag("--base") !== "v4" || flag("--repo") !== "example/notes") {
  throw Error("Unexpected gh arguments: " + args.join(" "))
}
if (args[1] === "list") {
  if (process.env.FAIL_LIST) process.exit(1)
  console.log(head === process.env.PR_HEAD ? process.env.PR_LIST : "[]")
} else if (args[1] === "create") {
  if (process.env.FAIL_CREATE) process.exit(1)
  if (process.env.PR_TITLE && flag("--title") !== process.env.PR_TITLE) throw Error("Wrong PR title")
  fs.appendFileSync(process.env.HOME + "/created", head + "\\n")
  console.log("${url}")
} else throw Error("Unexpected gh command")
`

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "quartz-sync-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const cwd = join(root, "site")
  const bare = join(root, "origin.git")
  const origin = "https://github.com/example/notes.git"
  const env = {
    HOME: root,
    PATH: `${root}:${process.env.PATH}`,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ALLOW_PROTOCOL: "file",
    GIT_TERMINAL_PROMPT: "0",
  }
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, env, encoding: "utf8", stdio: "pipe" }).trim()
  const git = (...args) => run("git", ...args)
  const sync = (...args) => run(process.execPath, cli, "sync", ...args)
  const pr = (...args) => run(process.execPath, cli, "pr", ...args)
  const branch = () => git("branch", "--show-current")
  const remote = (ref) => git("--git-dir", bare, "rev-parse", ref)
  const write = (file, data) => writeFileSync(join(cwd, file), data)
  const created = () => readFileSync(join(root, "created"), "utf8").split("\n").filter(Boolean)
  function setPR(state, mergeCommit = null) {
    env.PR_HEAD = branch()
    const headRefOid = remote(env.PR_HEAD)
    env.PR_LIST = JSON.stringify([
      { state, headRefOid, url, isCrossRepository: false, mergeCommit },
    ])
  }

  mkdirSync(join(cwd, "content/.obsidian"), { recursive: true })
  mkdirSync(join(cwd, "public"))
  mkdirSync(join(cwd, "quartz/.quartz-cache"), { recursive: true })
  writeFileSync(join(root, "gh"), gh, { mode: 0o755 })
  writeFileSync(join(root, "created"), "")
  git("init", "--bare", "-b", "v4", bare)
  git("init", "-b", "v4")
  git("config", "user.name", "Quartz Test")
  git("config", "user.email", "test@example.com")
  git("config", `url.${bare}.insteadOf`, origin)
  git("remote", "add", "origin", origin)
  write("package.json", '{"version":"4.4.0"}')
  for (const file of noise) write(file, "tracked")
  git("add", ".")
  // Like the real repository, the cache contains tracked files and is now ignored.
  write(".gitignore", ".quartz-cache/\n")
  git("add", ".gitignore")
  git("commit", "-m", "Initial site")
  git("push", "-u", "origin", "v4")
  return { git, sync, pr, branch, remote, write, created, setPR, env, bare }
}

test("pr opens one PR, updates it, then starts a fresh branch after a squash merge", (t) => {
  const { git, pr, branch, remote, write, created, setPR, bare, env } = fixture(t)
  const base = remote("v4")
  for (const file of noise) write(file, "local")
  write("content/note.md", "first")
  env.PR_TITLE = "New research note"
  pr("-m", env.PR_TITLE)
  const first = branch()
  assert.match(first, /^quartz-sync\//)
  assert.deepEqual(created(), [first])
  assert.equal(git("log", "-1", "--format=%s"), "New research note")
  assert.equal(git("diff", "--name-only", base, remote(first)), "content/note.md")
  assert.deepEqual(git("diff", "--name-only").split("\n").sort(), [...noise].sort())

  setPR("OPEN")
  write("content/note.md", "revised")
  pr()
  assert.deepEqual(created(), [first])
  assert.equal(remote(first), git("rev-parse", "HEAD"))
  assert.equal(git("show", "HEAD:content/note.md"), "revised")
  assert.equal(remote("v4"), base)

  const oid = git("commit-tree", "HEAD^{tree}", "-p", base, "-m", "Squashed PR")
  git("push", bare, `${oid}:refs/heads/v4`)
  setPR("MERGED", { oid })
  env.PR_TITLE = "Update note"
  write("content/note.md", "follow-up")
  pr()
  assert.notEqual(branch(), first)
  assert.deepEqual(created(), [first, branch()])
  assert.equal(remote(branch() + "^"), oid)
  assert.equal(git("show", "HEAD:content/note.md"), "follow-up")
  assert.equal(remote("v4"), oid)
})

test("pr skips tracked build and editor changes when there is nothing to publish", (t) => {
  const { git, pr, write, created, remote } = fixture(t)
  for (const file of noise) write(file, "local")
  pr()
  assert.deepEqual(created(), [])
  assert.equal(git("rev-parse", "HEAD"), remote("v4"))
  assert.equal(git("ls-remote", "--heads", "origin"), remote("v4") + "\trefs/heads/v4")
})

test("pr can submit a local-only commit with --no-commit", (t) => {
  const { git, pr, write, created, branch, remote } = fixture(t)
  write("content/note.md", "offline")
  pr("--no-push", "--no-pull")
  const local = git("rev-parse", "HEAD")
  assert.notEqual(local, remote("v4"))
  assert.deepEqual(created(), [])
  assert.equal(git("ls-remote", "--heads", "origin"), remote("v4") + "\trefs/heads/v4")
  pr("--no-commit")
  assert.equal(remote(branch()), local)
  assert.deepEqual(created(), [branch()])
})

test("retry after gh pr create fails uses the already published branch and commit", (t) => {
  const { pr, write, created, branch, remote, env } = fixture(t)
  write("content/note.md", "retry me")
  env.FAIL_CREATE = "1"
  assert.throws(() => pr())
  const first = branch()
  const pushed = remote(first)
  delete env.FAIL_CREATE
  pr()
  assert.deepEqual(created(), [first])
  assert.equal(remote(first), pushed)
})

test("a GitHub lookup error prevents any push and a closed PR is not reopened", (t) => {
  const { git, pr, write, created, branch, remote, env, setPR } = fixture(t)
  const base = remote("v4")
  write("content/note.md", "test")
  env.FAIL_LIST = "1"
  assert.throws(() => pr())
  assert.equal(git("ls-remote", "--heads", "origin"), base + "\trefs/heads/v4")
  delete env.FAIL_LIST
  pr()
  setPR("CLOSED")
  const published = remote(branch())
  write("content/note.md", "another edit")
  assert.throws(() => pr(), /closed without merging/)
  assert.equal(remote(branch()), published)
  assert.deepEqual(created(), [branch()])
  assert.equal(git("diff", "--name-only"), "content/note.md")
})

test("an extra local commit after a squash merge is carried onto the new base once", (t) => {
  const { git, pr, write, created, branch, remote, bare, setPR } = fixture(t)
  write("content/note.md", "first")
  pr()
  const first = branch()
  const oid = git("commit-tree", "HEAD^{tree}", "-p", remote("v4"), "-m", "Squashed PR")
  git("push", bare, `${oid}:refs/heads/v4`)
  setPR("MERGED", { oid })
  write("content/note.md", "offline change")
  pr("--no-push", "--no-pull")
  pr()
  assert.deepEqual(created(), [first, branch()])
  assert.equal(remote(branch() + "^"), oid)
  assert.equal(git("show", "HEAD:content/note.md"), "offline change")
})

test("failed commits and conflicting updates never push partial changes", (t) => {
  const { git, pr, write, branch, remote, bare, setPR, created } = fixture(t)
  const base = remote("v4")
  write("content/note.md", "first")
  assert.throws(() => pr("-m", ""))
  assert.deepEqual(created(), [])
  assert.equal(git("ls-remote", "--heads", "origin"), base + "\trefs/heads/v4")
  pr()
  setPR("OPEN")
  const first = remote(branch())
  write("content/note.md", "remote edit")
  git("add", "content/note.md")
  const update = git("commit-tree", git("write-tree"), "-p", base, "-m", "Upstream edit")
  git("push", bare, `${update}:refs/heads/v4`)
  write("content/note.md", "local edit")
  assert.throws(() => pr(), /git merge failed/)
  assert.throws(() => pr(), /Finish the current Git operation/)
  assert.equal(remote(branch()), first)
  assert.equal(remote("v4"), update)
})

test("ignored Finder files are untracked once and stay on disk after a failed commit and retry", (t) => {
  const { git, pr, write, created, remote } = fixture(t)
  write("content/.DS_Store", "nested")
  git("add", "-f", "content/.DS_Store")
  git("commit", "-m", "Old Finder files")
  write(".gitignore", ".quartz-cache/\n.DS_Store\n")
  write(".DS_Store", "local metadata")
  write("content/note.md", "new content")
  write("public/index.html", "preview")
  assert.throws(() => pr("-m", ""))
  pr()
  assert.equal(git("ls-files", "--", ":(glob)**/.DS_Store"), "")
  assert.equal(
    git("check-ignore", ".DS_Store", "content/.DS_Store"),
    ".DS_Store\ncontent/.DS_Store",
  )
  const cwd = git("rev-parse", "--show-toplevel")
  assert.equal(readFileSync(join(cwd, ".DS_Store"), "utf8"), "local metadata")
  assert.equal(readFileSync(join(cwd, "content/.DS_Store"), "utf8"), "nested")
  assert.equal(git("show", "HEAD:content/note.md"), "new content")
  assert.equal(git("show", "HEAD:public/index.html"), "tracked")
  assert.equal(
    git("diff", "--name-only", remote("v4"), "HEAD"),
    ".DS_Store\n.gitignore\ncontent/note.md",
  )
  const tip = git("rev-parse", "HEAD")
  write(".DS_Store", "updated metadata")
  pr("--no-push", "--no-pull")
  assert.equal(git("rev-parse", "HEAD"), tip)
  assert.equal(created().length, 1)
})

test("Finder cleanup never commits excluded files staged separately", (t) => {
  const { git, pr, write, created } = fixture(t)
  write(".gitignore", ".quartz-cache/\n.DS_Store\n")
  write("public/index.html", "local preview")
  git("add", "public/index.html")
  assert.throws(() => pr(), /Review staged files/)
  assert.equal(git("diff", "--cached", "--name-only"), "public/index.html")
  assert.deepEqual(created(), [])
})

test("sync publishes only source changes to v4 without using GitHub CLI", (t) => {
  const { git, sync, branch, remote, write, created, env } = fixture(t)
  env.FORBID_GH = "1"
  const base = remote("v4")
  for (const file of noise) write(file, "local")
  sync()
  assert.equal(remote("v4"), base)
  write("content/note.md", "publish directly")
  sync("-m", "Update my note")
  const tip = remote("v4")
  assert.equal(branch(), "v4")
  assert.equal(git("rev-parse", "HEAD"), tip)
  assert.equal(git("log", "-1", "--format=%s", tip), "Update my note")
  assert.equal(git("diff", "--name-only", base, tip), "content/note.md")
  assert.equal(git("ls-remote", "--heads", "origin"), tip + "\trefs/heads/v4")
  assert.deepEqual(created(), [])
})

test("sync supports offline commits and --no-commit leaves subsequent edits alone", (t) => {
  const { git, sync, branch, remote, write, created, env } = fixture(t)
  env.FORBID_GH = "1"
  const base = remote("v4")
  write("content/note.md", "ready")
  sync("--no-push", "--no-pull")
  const local = git("rev-parse", "HEAD")
  assert.equal(branch(), "v4")
  assert.notEqual(local, base)
  assert.equal(remote("v4"), base)
  write("content/note.md", "unfinished")
  sync("--no-commit")
  assert.equal(remote("v4"), local)
  assert.match(git("diff", "--", "content/note.md"), /\+unfinished/)
  assert.deepEqual(created(), [])
})

test("sync leaves an open PR alone and publishes new edits on v4 after merge", (t) => {
  const { git, sync, pr, branch, remote, write, created, setPR, bare } = fixture(t)
  const base = remote("v4")
  write("content/note.md", "submit for review")
  pr()
  const topic = branch()
  const tip = remote(topic)
  setPR("OPEN")
  write("content/note.md", "next update")
  assert.throws(() => sync())
  assert.equal(branch(), topic)
  assert.equal(git("rev-parse", "HEAD"), tip)
  assert.equal(remote("v4"), base)
  assert.match(git("diff", "--", "content/note.md"), /\+next update/)

  const oid = git("commit-tree", "HEAD^{tree}", "-p", base, "-p", tip, "-m", "Merge PR")
  git("push", bare, `${oid}:refs/heads/v4`)
  setPR("MERGED", { oid })
  sync()
  assert.equal(branch(), "v4")
  assert.equal(remote("v4^"), oid)
  assert.equal(remote("v4"), git("rev-parse", "HEAD"))
  assert.equal(git("show", "HEAD:content/note.md"), "next update")
  assert.equal(remote(topic), tip)
  assert.deepEqual(created(), [topic])
})
