# ShanFlow

English · [Tiếng Việt](README.vi.md)

**A calm desktop workspace for Claude Code, Codex and Antigravity.** Hand real work to a coding agent, run several at once, and
stay focused while they work.

Free, for macOS and Windows. **[Download it at shanflow.dev](https://shanflow.dev)** On Linux, [build it from
source](#building).

If ShanFlow is useful to you, a star helps others find it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/demo-ink.webp">
  <img alt="A Claude session adds rate limiting to a login route, Changes shows the diff, then the work carries on in Codex" src=".github/assets/demo-paper.webp">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-ink.webp">
  <img alt="ShanFlow with Claude, Codex and Antigravity sessions side by side in one sidebar" src=".github/assets/hero-paper.webp">
</picture>

## What it does

ShanFlow runs Claude Code, Codex and Google's Antigravity with your own sign-in, side by side in one app.

- **Three engines, one workspace.** Pick Claude, Codex or Antigravity for each session. ShanFlow installs what an
  engine needs and signs you in; Antigravity runs through Google's `agy` with your Google account. Sessions can
  message each other and start nested sessions of their own.
- **Organized the way work is.** Projects, sessions, nested sessions, worktrees and groups in one sidebar, with search
  across every session.
- **Review before you trust.** Changes shows every edit with its git context (diffs, history, commits) next to the
  thread. Files lets you browse the project and compare it with a branch without leaving the app.
- **Panels where you want them.** Float Changes, Files and the other panels over the thread, dock them beside it, or
  give them the full center of the window. Most can also open in a window of their own.
- **Smart Run.** Start your project's run and test commands from the app, with an agent that can read the output.
- **Side chats.** Ask a quick question beside the thread without interrupting the work.
- **Know your limits.** Your Claude, Codex or Antigravity plan limits in the sidebar, and Insights on where your tokens
  go.
- **⌘K for everything.** One command palette for every action.
- **Bring your history.** Your existing Claude Code, Codex and Antigravity sessions show up in the app.

## No ShanFlow server can read your work

Your code and prompts go straight from your computer to the provider you chose, Anthropic, OpenAI or Google, the same as
when you run Claude Code, Codex or Antigravity yourself. No ShanFlow server can read your code, prompts, file names or
paths. The app sends us update checks and usage data; you can turn usage data off in Settings › Privacy.

Following sessions from your phone is off until you turn it on. Sessions then reach your phone through Anthropic's Claude
app, OpenAI's ChatGPT app, or ShanFlow Mobile, which uses our relay and is encrypted so the relay can't read it.

## Licence

ShanFlow's source is available so you can read it and check what the app does with your code and keys. It is
licensed under the [PolyForm Strict License 1.0.0](LICENSE.md), with an added permission for personal and internal use:

- You may use and modify the software for personal use, and for internal use within your organisation.
- You may not distribute the software or any modified version of it. The one
  exception: you may change it to propose those changes back to ShanFlow in a pull request.

Some parts keep their own licences; see [LICENSE.md](LICENSE.md) and `build/THIRD-PARTY-NOTICES.txt`. The licence
grants no rights to the ShanFlow name or logo.

The Claude, Codex and Antigravity names and logos are trademarks of Anthropic PBC, OpenAI and Google and are not
licensed here.

## Feedback and contributions

Found a bug or have an idea? [Open an issue](https://github.com/thebigseadev/shanflow/issues).

Pull requests are welcome too. This repository is a published copy of the app's source, so pull requests aren't
merged here directly: if we take your change, we bring it into the app ourselves and credit you. By opening a pull
request, you agree that your change may be used in ShanFlow and published under any licence.

## Building

You need Node.js 20.19 or later, and Claude Code, Codex or Google's `agy` (Antigravity) installed and signed in.

```sh
npm install
npm run dev     # run from source
npm run build   # production build into out/
```

`npm run build` compiles the main process to V8 bytecode, which means two things: it needs a desktop session (it runs
Electron itself, so it won't finish over a headless SSH shell), and the result only runs on the machine's own CPU
architecture. Build on the architecture you intend to run.

On Linux, `npm run appimage` builds an AppImage into `release/shanflow/`. Linux isn't tested yet, and ShanFlow
can't install Codex for you there, so install it yourself. Saving keys in ShanFlow needs a keyring, such as GNOME
Keyring or KWallet.

Required Notice: Copyright 2026 Mai Hữu Lợi
