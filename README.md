# Fengjie Li 的主页和笔记

在仓库根目录运行 `node quartz/bootstrap-cli.mjs build --serve`（也可以用 `npx quartz build --serve`），打开 [个人主页](http://localhost:8080/) 或 [Notes](http://localhost:8080/notes)。保存 Markdown 后会自动刷新，按 Ctrl+C 停止。

预览默认写入 Git 忽略的 `.quartz-cache/preview/`。正式构建 `npx quartz build` 仍写入 `public/`。两种模式都可以用 `-o` 指定输出目录。

如果预览时报 `EMFILE: too many open files, watch`，可用 `CHOKIDAR_USEPOLLING=1 node quartz/bootstrap-cli.mjs build --serve` 改用轮询。

### 发布改动

在仓库根目录任选一条命令。两条命令都可以省略 `-m`，让 Quartz 自动生成提交信息。

| 命令 | 用途 | 正式站更新时机 |
| --- | --- | --- |
| `npx quartz sync -m "修正错别字"` | 提交并同步到 `origin/v4`，无需 GitHub CLI | 推送成功后 |
| `npx quartz pr -m "更新 2026 年度总结"` | 新建或更新指向 `v4` 的 PR，打印链接 | 在 GitHub 合并后 |

`pr` 需要通过 `gh auth login` 登录 GitHub CLI。它会切到 `quartz-sync/…` 分支。继续在该分支运行 `pr` 会更新同一个 PR。创建失败时也可在原分支重试。新 PR 的标题取自提交信息。

PR 合并前，`sync` 会在这个分支上停止，防止把待审内容直接发布。若要同时发布其他改动，先在工作区干净时运行 `git switch v4`，再编辑并运行 `sync`。合并后，`sync` 确认提交已在 `origin/v4` 中或两个分支内容一致时，会自动切回 `v4`。`pr` 则会为新改动另开分支。

如果 npx 启动失败，可以改用 `node quartz/bootstrap-cli.mjs sync` 或 `node quartz/bootstrap-cli.mjs pr`。

- 两条命令都支持 `--no-push --no-pull` 只在本地提交，以及 `--no-commit` 只同步已提交的内容。
- 自动提交跳过 `public/`、`node_modules/`、Quartz 构建缓存、`tsconfig.tsbuildinfo`、`.DS_Store` 和 `.obsidian/`。首次同步会取消跟踪已被忽略的 `.DS_Store`，保留本机文件。其他改动默认会提交，包括未跟踪的文件。同步前用 `git status --short` 检查草稿和私人内容。
- 这是公开仓库。推送分支后，文件在 PR 合并前就已公开。`draft: true` 只影响 Quartz 构建。

# Quartz v4

> “[One] who works with the door open gets all kinds of interruptions, but [they] also occasionally gets clues as to what the world is and what might be important.” — Richard Hamming

Quartz is a set of tools that helps you publish your [digital garden](https://jzhao.xyz/posts/networked-thought) and notes as a website for free.
Quartz v4 features a from-the-ground rewrite focusing on end-user extensibility and ease-of-use.

🔗 Read the documentation and get started: https://quartz.jzhao.xyz/

[Join the Discord Community](https://discord.gg/cRFFHYye7t)

## Sponsors

<p align="center">
  <a href="https://github.com/sponsors/jackyzha0">
    <img src="https://cdn.jsdelivr.net/gh/jackyzha0/jackyzha0/sponsorkit/sponsors.svg" />
  </a>
</p>
