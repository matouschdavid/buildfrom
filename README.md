<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.png">
    <img src=".github/logo-light.png" alt="buildfrom" width="268" height="56">
  </picture>
</h1>

Share ideas for software, and build your own version of someone else's with your coding agent.
An idea describes software well enough for an agent to rebuild it: what it does, the rules it
follows, an example of every screen and command, sample data, and checks a build must pass.
No code to fork. Browse them on [buildfrom.dev](https://buildfrom.dev).

```sh
npx buildfrom <author>/<name>     # answer the idea's questions, then build it with your coding agent
npx buildfrom distill             # install the distill-idea skill for your coding agents
npx buildfrom publish             # publish it under your GitHub handle
```

## Skills and the Claude Code plugin

Two skills: `build-idea` finds an idea on buildfrom.dev and builds your version of it,
`distill-idea` turns your project into an idea. For any agent that reads skills:

```sh
npx skills add matouschdavid/buildfrom
```

In Claude Code, the plugin brings both skills and the buildfrom connector (search, read, check and
publish ideas from the agent):

```sh
claude plugin install buildfrom --marketplace matouschdavid/buildfrom
```

or inside Claude Code: `/plugin marketplace add matouschdavid/buildfrom`, then
`/plugin install buildfrom@buildfrom`.

## The command

`buildfrom <author>/<name>` asks what the idea asks (its parameters and options, a new project or the one you're in),
shows the hardware, secrets and outside changes a build involves, writes the idea to `buildfrom/<name>/` with a
`PROMPT.md` that carries your answers, checks the files against the published hash, and offers to
start your coding agent on it.

A part idea adds to a core idea (`extends: author/core@version`). For one, it first asks whether
the project already has a build of that core (it finds one that `buildfrom` fetched) and if not,
gets the exact core version too (or its newest later patch, when that version is gone), so your
agent builds the core first and the part on top. For a core, it lists the parts that add to it.

`distill` puts the skill where coding agents look for skills: `~/.agents/skills`, which most of
them read, and `~/.claude/skills` when Claude Code is installed. Then it offers to start your
coding agent on it. In a chat app, use the skill from the hub's
publish page instead.

Both start Claude Code unless you pick another agent with `--agent codex` (OpenAI Codex) or
`--agent vibe` (Mistral Vibe). The agent has to be installed; otherwise buildfrom prints the
command to start it later.

`publish` signs your terminal in through the browser the first time (`buildfrom login`), checks the
idea, and asks only where there's a choice: the version, optional files, and anything that looks
private. Before that it lists what goes out, what is left out and why, and what is possibly private;
`--dry-run` stops there. `distill-notes.md`, dotfiles and `<name>.work/` folders never go out.

All of it needs Node 22 or newer (the LTS version from nodejs.org). On Windows, if PowerShell
says running scripts is disabled, type `npx.cmd` instead of `npx`.

Every question has a flag (`--yes`, `--param k=v`, `--option k=on`, `--dry-run`), so agents and
scripts can run the same commands: `npx buildfrom --help`.

The format itself: `npx buildfrom format`, or [FORMAT.md](FORMAT.md).

## Development

Node 22 or newer, no dependencies: `npm test`. The end-to-end tests that run the command against
a real hub live with the hub. MIT licensed.

Releasing happens in the pull request: one that changes what the package ships raises the
version (`npm version patch|minor|major --no-git-tag-version`), and CI refuses it otherwise. To
release what's on main: `gh workflow run publish.yml` (or "Run workflow" on the Actions tab). It runs
the tests, stages the version on npm if it isn't there yet, and tags it. A maintainer makes it
public with 2FA: `npm stage list buildfrom`, then `npm stage approve <id>`.
