import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, lstatSync } from "node:fs"
import path from "node:path"
import { ORIGIN_NAME as origin, QUARTZ_SOURCE_BRANCH as target } from "./constants.js"

const prefix = "quartz-sync/"
const base = `${origin}/${target}`

// These paths may already be tracked, so .gitignore alone would not exclude them.
const sources = [
  ".",
  ":(exclude)public",
  ":(exclude)node_modules",
  // A literal ignored directory can make git add fail even as an exclusion.
  ":(exclude,glob)**/.quartz-cache/**",
  ":(exclude)tsconfig.tsbuildinfo",
  ":(exclude,glob)**/.DS_Store",
  ":(exclude,glob)**/.obsidian/**",
]

function run(command, ...args) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["inherit", "pipe", "inherit"],
  })
  if (result.error?.code === "ENOENT" && command === "gh") {
    throw new Error(
      "Install the GitHub CLI (gh) and run gh auth login before opening a pull request.",
    )
  }
  if (result.error) throw result.error
  if (result.status !== 0) {
    if (result.stdout) console.error(result.stdout)
    throw new Error(`${command} ${args[0]} failed. Resolve the error and rerun the same command.`)
  }
  return result.stdout.trimEnd()
}

const git = (...args) => run("git", ...args)

function githubRepo() {
  const url = git("config", "--get", `remote.${origin}.url`)
  const match = url.match(
    /^(?:https:\/\/|ssh:\/\/git@|git@)github\.com[/:]([\w.-]+\/[\w.-]+?)\/?$/i,
  )
  if (!match) throw new Error(`Expected a github.com repository for ${origin}.`)
  return match[1].replace(/\.git$/, "")
}

function pullRequest(action, repo, branch, ...options) {
  const refs = ["--repo", repo, "--base", target, "--head", branch]
  return run("gh", "pr", action, ...refs, ...options)
}

function findPR(repo, branch) {
  const fields = "state,url,headRefOid,isCrossRepository"
  const result = pullRequest("list", repo, branch, "--state", "all", "--json", fields)
  return JSON.parse(result).find((pr) => !pr.isCrossRepository)
}

function defaultMessage(changes, directory) {
  const folder = path.relative(process.cwd(), directory) + "/"
  const notes = changes.filter((file) => file.endsWith(".md") && file.startsWith(folder))
  if (notes.length === 1) return `Update ${path.basename(notes[0], ".md")}`
  if (notes.length > 1) return `Update ${notes.length} notes`
  return "Update website"
}

function localChanges(directory) {
  if (lstatSync(directory).isSymbolicLink()) {
    throw new Error(
      "Automatic sync requires a real content directory. Commit linked content manually.",
    )
  }
  return git("status", "--porcelain=v1", "-z", "--no-renames", "-uall", "--", ...sources)
    .split("\0")
    .filter(Boolean)
    .map((line) => line.slice(3))
}

function ignoredFinderFiles() {
  // Include deletions already staged by a previous attempt, even after a failed commit.
  const flags = ["--cached", "--ignored", "--exclude-standard", "--with-tree=HEAD", "-z"]
  return git("ls-files", ...flags, "--", ":(glob)**/.DS_Store")
    .split("\0")
    .filter(Boolean)
}

function checkBranch() {
  const branch = git("branch", "--show-current")
  if (branch !== target && !branch.startsWith(prefix)) {
    throw new Error(`Run this command on ${target} or a ${prefix} branch.`)
  }
  const gitDir = git("rev-parse", "--git-dir")
  const inProgress = [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "rebase-merge",
    "rebase-apply",
  ]
  if (inProgress.some((name) => existsSync(path.join(gitDir, name))) || git("ls-files", "-u")) {
    throw new Error("Finish the current Git operation before syncing.")
  }
  return branch
}

function pendingChanges({ commit, directory, message }) {
  if (!commit) return
  const changes = localChanges(directory)
  const finderFiles = ignoredFinderFiles()
  if (!changes.length && !finderFiles.length) return
  return { changes, finderFiles, subject: message ?? defaultMessage(changes, directory) }
}

function commitChanges({ changes, finderFiles, subject }) {
  if (finderFiles.length) {
    // --only reads the working tree, which would put the removed Finder files back.
    // Before committing the index, ensure no unrelated staged files can get through.
    const allowed = new Set([...changes, ...finderFiles])
    const staged = git("diff", "--cached", "--name-only", "--no-renames", "-z").split("\0")
    if (staged.some((file) => file && !allowed.has(file))) {
      throw new Error("Review staged files excluded from sync before untracking .DS_Store.")
    }
    git("--literal-pathspecs", "rm", "--cached", "--ignore-unmatch", "--", ...finderFiles)
  }
  git("add", "-A", "--", ...sources)
  const scope = finderFiles.length ? [] : ["--only", "--", ...sources]
  console.log(git("commit", "-m", subject, ...scope))
}

function fetchBase() {
  git("fetch", origin, `refs/heads/${target}:refs/remotes/${base}`)
}

function returnToBase(branch) {
  // A squash merge may leave identical trees without preserving commit IDs.
  const head = git("rev-parse", "HEAD")
  const included = git("merge-base", head, base) === head
  if (!included && git("diff", "--name-only", head, base)) {
    throw new Error(
      `Cannot confirm that ${branch} was merged. Use quartz pr to update it, or switch to ${target} for a separate direct sync.`,
    )
  }

  // Fast-forward the local branch before switching, so edits on top of a merged
  // article carry over. Git refuses a divergent or checked-out destination.
  git("fetch", "--no-tags", ".", `refs/remotes/${base}:refs/heads/${target}`)
  git("switch", target)
}

export function sync(argv) {
  const branch = checkBranch()
  if (argv.pull) fetchBase()
  if (branch !== target) {
    if (!argv.pull) throw new Error(`Switch to ${target} or run quartz sync with --pull.`)
    returnToBase(branch)
  }

  const pending = pendingChanges(argv)
  if (pending) commitChanges(pending)
  if (argv.pull) git("merge", "--no-edit", base)
  if (argv.push && (!argv.pull || git("rev-parse", "HEAD") !== git("rev-parse", base))) {
    git("push", origin, `refs/heads/${target}:refs/heads/${target}`)
    console.log(`Pushed commits to ${base}.`)
  } else if (!pending) {
    console.log("No changes to push.")
  }
}

export function syncPR(argv) {
  const { message, pull, push } = argv
  let branch = checkBranch()
  const pending = pendingChanges(argv)
  const repo = push && githubRepo()
  let pr = push && branch !== target ? findPR(repo, branch) : undefined
  if (pr?.state === "CLOSED") {
    throw new Error(`The pull request was closed without merging. Review it first: ${pr.url}`)
  }
  const merged = pr?.state === "MERGED"
  if (merged && !pull)
    throw new Error(`Run quartz pr with --pull to refresh ${base} after merging.`)

  // Fetch after looking up the PR so the base contains any merge we just observed.
  if (pull) fetchBase()
  const head = git("rev-parse", "HEAD")
  const upstream =
    git("for-each-ref", "--format=%(objectname)", `refs/remotes/${base}`) ||
    git("rev-parse", target)
  const fork = git("merge-base", head, upstream)
  // A squash or rebase merge doesn't preserve the original commits on v4.
  const integrated = head === fork || (merged && head === pr.headRefOid)
  if (integrated && !pending) {
    if (pull && head === fork && head !== upstream) git("merge", "--ff-only", base)
    console.log("No changes to sync.")
    return
  }

  const newBranch = branch === target || merged || integrated
  if (newBranch) {
    branch = prefix + randomUUID().slice(0, 8)
    // Preserve any local commits made after the previous PR's last published commit.
    const replay = merged && !integrated && fork !== pr.headRefOid
    if (replay && git("merge-base", pr.headRefOid, head) !== pr.headRefOid) {
      throw new Error(`Local history diverged from the merged pull request. Review ${pr.url}`)
    }
    git("switch", "--no-track", "-c", branch, pull && (integrated || replay) ? upstream : head)
    if (replay) {
      const commits = git(
        "rev-list",
        "--reverse",
        "--no-merges",
        head,
        `^${pr.headRefOid}`,
        `^${upstream}`,
      )
      if (commits) git("cherry-pick", ...commits.split("\n"))
    }
    pr = undefined
  }

  if (pending) commitChanges(pending)
  if (pull && fork !== upstream && !integrated) git("merge", "--no-edit", base)
  if (!push) return

  const tip = git("rev-parse", "HEAD")
  if (!pr && !git("diff", "--name-only", `${upstream}...${tip}`)) {
    console.log("No changes to sync.")
    return
  }
  // Check GitHub access before publishing. A failed creation can be retried on this branch.
  if (newBranch && findPR(repo, branch))
    throw new Error(`The pull request for ${branch} changed. Rerun quartz pr.`)
  if (pr?.headRefOid !== tip) git("push", "-u", origin, `HEAD:refs/heads/${branch}`)
  if (pr) {
    console.log(`Pull request: ${pr.url}`)
    return
  }
  const title = (message ?? git("log", "-1", "--no-merges", "--format=%s")).split("\n")[0]
  console.log(pullRequest("create", repo, branch, "--title", title, "--body", ""))
}
