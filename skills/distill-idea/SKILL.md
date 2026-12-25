---
name: distill-idea
description: >-
  Turn a project (a running product, a prototype, a spike, or just a plan) into a shareable idea in the idea format: IDEA.md, examples of every surface, sample data and acceptance statements, then offer to test it by having a fresh agent rebuild it from the idea alone and scoring the rebuild. Works for any kind of software (web apps, CLIs, services, bots, libraries, and software that lives in a chat app: artifacts, skills, project instructions, scheduled tasks) and any size: small projects whole, big ones as a core plus parts. Runs in a coding agent or in a chat app. Use when the user wants to share, publish or "open spec" a project, distill a spike into a starting point for a real implementation, define a project in a standard way, or extract an idea from a codebase or a chat artifact (a claude.ai artifact link or its HTML).
---

# Distill an idea from a project

The goal is an idea someone else's agent can build from: their version does what the original
does, follows the same rules and starts from the same examples, and the idea is honest about how
much it covers. The format is `FORMAT.md` (idea format v0.6) next to this skill; read it first
(where the skill came without it: the buildfrom connector's `how_to_write_idea` with `part: format`,
`npx buildfrom format`, or https://buildfrom.dev/format).
The tools come with the `buildfrom` package: `npx buildfrom check | prompt | schema | publish`,
when you can run commands.

Write the idea where the author keeps ideas; if they have no place for them, into `ideas/<name>/`
in the project. Scripts that make the idea (sample generators) go next to it, in `ideas/tools/`,
not inside the idea folder.

**The idea folder holds only what gets published**: `IDEA.md`, `examples/`, `files/` and the
reports in `rebuilds/`. Working files (`distill-notes.md`, briefs, screenshots and raw output of
the rebuilds) go into the work folder, `<name>.work/` next to the idea folder.

**Code over docs.** What a project's docs say and what its code does differ exactly where builds
go wrong: thresholds, orderings, output text, data shapes. Distill behaviour from the code and the
running software; use docs for intent; ask the author only what code can't tell.

**Written in English.** Everyone browsing the hub should be able to read the idea, so write it in
English whatever language the author chats in: `IDEA.md` with its frontmatter, the descriptions of
the examples, the acceptance statements. Tell the author so in one line, in their language; if they
explicitly want another one, use that. The software keeps its own language: leave its screens,
output and sample data as they are, quote its texts as it shows them, and say in `## What it does`
which language it uses. Translating a published idea means publishing a new version of it.

**Software that lives in a chat app.** Some projects are no code folder but an artifact, a
skill, project instructions, scheduled tasks and connectors in the author's chat app. Their code
is what you can read: the artifact's source, the skill's files, the tasks' prompts, the
instructions. Ask the author to share or paste what you can't open. The artifact's screens are
`screen` surfaces, a conversation pattern (the author asks, the assistant answers in a set way) is
a `message` surface with a short transcript as its example, and what a scheduled task produces is
a `job`. `## Running it` names the chat app features a build needs. Capture examples from a copy
of the artifact running on the sample, never from the author's own one with their data.

**An artifact as the source.** The author may give you a claude.ai artifact link (also one
shared with them in Claude Explore, inside their organization) or the page's HTML. With a link,
read it with `read_artifact` when you have the claude-artifacts tools (`list_files` and
`read_file` for an artifact with more than one file); without them, ask the author to download
the artifact or paste its source. That HTML is the code: distill the rules, numbers and texts
from it, not from how the page looks. Data the artifact keeps (a database, comments, uploads) and
the connectors it calls belong to the author and their colleagues: read them only to learn their
shape, and write made-up sample data instead. Each view of the page is a `screen`; capture it from
a copy of the HTML that loads the sample, in a browser at the size people use it. When nothing can
render the page, give the author the copy to open and screenshot. The idea credits only the
author: name the original artifact in `## Decisions` or a sources line only if they say so.

**With the buildfrom connector** in a chat app you need no terminal and no folder: keep the files
in the chat, in the layout described here, and send their contents to `check_idea` wherever this
skill says `npx buildfrom check`, and to `review_publish` (it asks the author to sign in, and
publishes nothing) where it says `publish --dry-run`. You can't send pictures only the author has,
such as their screenshots: `check_idea` then reports just those as missing, and the author publishes
on the site instead. IDEA.md and pictures only: they paste the text and add the pictures on
https://buildfrom.dev/publish#paste. With other files too: they save everything in one folder and
drop it on https://buildfrom.dev/publish#upload.

**Without a terminal or the connector** (a chat app, or a sandbox without network): you can't run
`npx buildfrom check`, so check by hand against FORMAT.md before handing anything over:
`spec: idea/0.6`, every required frontmatter field (`form`, `topics` and `audience` only with
values from FORMAT.md's lists; `connects-to` and `secrets`, `[]` when none; `hardware` only when the build needs a device), and exactly the
sections the level asks for in the order of FORMAT.md's table (every level has `## Decisions`;
`## Beyond the core` only a core; a part's `## Contract` starts with `### From the core`).
Save every file as UTF-8. Give the author the files to download and the folder they go in (`<name>/IDEA.md`, `examples/`,
`files/`); working files go into `<name>.work/` beside that folder, not in it. Step 7 then runs in new chats the author starts (see "In a chat app without subagents").

**Nothing is published unless the author asks.** The skill ends with files and a report; step 9
publishes to a buildfrom hub only on the author's explicit request.

## 0. Scope, level and origin

First tell the author in one line what they're in for: for a small whole idea roughly 45
minutes with the test, which uses a few helper agents, or 20 without it (recommended, but their
choice in step 7), plus the time questions and approvals wait for them; more for a core plus parts,
since each part is tested on its own; a sketch is much shorter.

Decide with the author, before reading deeply:

- **Origin**: `product`, `prototype`, `spike` (code is throwaway, decisions are the point) or
  `none` (nothing built: write a sketch, skip to step 6).
- **Level**: could a fresh agent rebuild the whole project from a description in one sitting
  (roughly: a few thousand lines, a handful of surfaces)? Then `whole`. If not, `core`: choose
  the **smallest slice that shows what's essential** and still works on its own. Everything else
  goes under `## Beyond the core`, in a few lines per part. Large parts that deserve their own
  rebuildable description become part ideas (`extends:`): see "A core plus parts" below. If the
  author only wants to share the thought, `sketch`.
- **A part of a published core**: if the author is distilling one part of a project whose core
  is already an idea, this idea is a part. Read the core idea first, at the version the part
  builds on, and follow "A core plus parts" from "What a part's idea holds".
- **Options** (features a builder may leave out) and **Alternatives** (parked features).
- **Where it's shared**: buildfrom.dev, where anyone can read it (everything private removed), or
  a team registry (internal names may stay if the author says so).
- **Licence**, asked separately: what others may do with the text, not who can read it.
  `CC-BY-4.0` lets anyone reuse it with credit; `proprietary` keeps reuse to those the author
  allows. An idea on buildfrom.dev is public under either: say so when the author picks
  `proprietary` for it.
- Where the idea goes (`<ideas>/<author>/<name>/`) and who the author is: their GitHub name, which
  is their handle on buildfrom.dev. Ask for it, never guess it; signed in to the connector, `whoami`
  says it.
- Never change the original. All experiments happen in scratch copies.

For a `core`, everything below applies to the core only.

### A core plus parts

A big project is one `core` idea plus part ideas that extend it. Each is its own idea, distilled,
tested and published on its own, core first.

**Choose the core so parts can build on it.** The core is not just the smallest demo: it holds
what every part needs. List the parts with the author first (a part maps well to an epic or a
product area), then ask of each piece of the project: do two or more parts use it? Then it's
core. Typically that is the data model, the shared screens or commands that parts add to, and
the places parts plug in (an event, a menu, a hook, a table other parts write to). Parts extend
the core only, never each other: if one part needs another, move what they share into the core
or make them one part.

The core's `## Contract` is what parts build on, and a part may use only what it promises. So
everything a part needs is in it, including the plug-in points, each under a name of its own
(`### Order`, rule `max-open-orders`, event `order-created`). Changing any of it later means a
new core version, and every part points to a version.

`## Beyond the core` lists each part in a few lines: its planned id (`<author>/<part>`), what it
adds, and which pieces of the core's contract it uses. That list is the plan for the parts.

**Order.** Distill, test (step 7) and publish the core first. Then one part at a time, each in its own
folder (`<ideas>/<author>/<part>/`) with its own work folder, going through steps 1–8
again for what the part adds.

**What a part's idea holds.**

- `extends: [<author>/<core>@<version>]`: the core version it was built on (and tested on, if it was), with
  the author's handle as on the hub. Usually `level: whole` (the part is described completely);
  a part may also be a `sketch`, or a `core` of its own when it is big.
- Everything else describes **only what the part adds**. No `## Beyond the core` (unless the part
  is itself a core), no copy of the core's pitch, rules or screens.
- `## Contract` starts with `### From the core`: each item the part uses from the core's
  `## Contract` (an interface, a rule, a config value), named as in the core and copied exactly,
  fields, types, units and numbers included. It can't drift: `extends:` pins a core version,
  which never changes. Only what the core's Contract promises; anything else the part needs, it
  defines itself, or the core gets a new version first. Then what the part adds: new fields,
  tables, commands, rules. The checker fails a `whole` or `core` part without
  `### From the core`.
- **Sample**: only what the part adds, for the same fictional organisation as the core's sample
  (same ids, same `sample-now`), with no copies of core data: a build loads the core's sample,
  then the part's. Make it with the core's generator plus the part's, through the original's
  code as in step 3.
- **Surfaces**: the part's new surfaces, plus every core surface the part changes, captured with
  the part built in (`orders-with-refunds: screen — the core's order list with the refund
  column`).
- **Acceptance**: statements about what the part adds, on the core's sample plus the part's.
  Don't repeat the core's statements: verifying the part checks that the core's still pass.
- **Build plan**: starts from a build of the core version in `extends:`, running on its sample.
- `## Pitch` says in a line which core this extends and what the part adds to it.

## 1. Inventory from the code

Write `<name>.work/distill-notes.md` (not published) with these lists. Each item points to
the file and line it came from.

1. **Surfaces.** Every place a user meets the software: pages and screens, CLI commands and their
   output, API endpoints, messages and notifications it sends, files it writes, scheduled runs.
   Find them in the code (route tables, command parsers, message templates), not in the README.
   Give each an id and a kind. Each will need an example (step 5).
2. **The contract.** Inputs from outside and what each field means; data exchanged between parts
   (documents, tables, events); commands, flags, endpoints; file formats. Their real shapes come
   from the code that builds them.
3. **Rules and numbers.** Every threshold, weight, duration, limit, interval, ordering and
   priority, with the constant's exact value. Compute sums (a round length, a total) rather than
   estimating. Prose numbers in the idea come from this list, never from memory.
4. **Per-install values hidden in code.** Ids, labels, colours, positions, names of the author's
   setup, brand strings, paths. Each becomes config in the contract or a param, or is declared in
   Known gaps with a default.
5. **Text the user sees**, per surface, read from the rendering or printing code.
6. **Ops.** How it runs, scheduling, hosting, where secrets live, what broke and why (commit
   messages, comments).
7. **Hardware.** Every device the code talks to beyond an ordinary computer: serial ports and
   USB, GPIO and I2C, Bluetooth, a printer's API (Klipper's Moonraker, OctoPrint), G-code, MQTT
   topics of smart-home devices, a GPU it needs, a phone it installs on. For each: the device,
   the protocol or firmware, the commands and settings it sends and what it reads back.
8. **Shortcuts** (spikes and prototypes): hard-coded data, missing auth, swallowed errors,
   missing tests, anything that only works on the author's machine.

## 2. Interview the author

One round, with drafts to correct rather than blank questions: the pitch (why it exists, who uses
it), a one-line "why" for each non-obvious decision, what was tried and dropped, the options and
their defaults, what should differ in someone else's version, known gaps, and for a spike which
shortcuts a real implementation must fix. If the inventory found hardware: which models the
author ran it on, which others should work, and whether any device is optional. Also how people
will find it: suggest `form`, `topics`
and `audience` from FORMAT.md's lists (the fewest that are true); only listed values, and if
nothing fits, take the closest and tell the author, so the list can grow.

## 3. Sample data

Skip if the software reads no data. Otherwise the sample makes a build work before any account
exists and makes acceptance statements checkable.

- Invent **raw inputs** for a fictional organisation or user (API responses, files, records) and
  run them through **the original's own code** to get every derived value. Never type derived
  numbers by hand: they contradict their own fields. Put the generator next to the idea
  (`ideas/tools/make-<name>-sample.mjs`), deterministic, paths relative to itself.
- Reshape to the idea's contract: neutral ids, nothing the idea doesn't describe.
- Every state appears at least once: empty, normal, bad, good.
- Read it like a user: does anything look absurd?
- JSON: draft a schema with `npx buildfrom schema <sample> > files/sample.schema.json`
  and tighten it (ranges, optional fields, fields only an option fills). Optionally write
  `files/sample.check.mjs` (`export default (sample) => [errors]`) recomputing the contract's rules.
- Timestamps: set `sample-now` to the moment the sample describes.
- Behaviour over time (polls, state changes): the sample holds the states in order (`steps`).
- Outside services: the sample holds their responses; the contract lists the calls. In the
  scratch copy, replace each service with a stub that answers from the sample and logs what the
  software sent; the same stubs prove the examples.
- Devices: the sample holds what each device sends, recorded from the real one where the
  author can (readings, status lines, replies, with the time each arrives). The contract
  describes a replay of the device on a virtual clock that also records what the software sent,
  so a build runs and is checked without the device. What only the real device shows becomes a
  `[live]` acceptance statement.

## 4. Assets

What the build needs and can't download: fonts, icons, prompts, reference files. Copy each into
`files/assets/` with its licence, only if it may be redistributed. If the original fetches it
from a CDN, fetch it once (ask the user if the network is blocked).

## 5. Examples, one per surface

From the original running on the sample, in a scratch copy with brand, company and personal
names replaced (titles, headers, sign-in text, message templates, help text):

| Kind | How to capture |
|---|---|
| screen | Screenshot at the product's real size. If headless browsers are blocked, use the browser extension, saved at full scale. For a page taller than the window, resize the window to the page's height or capture each part as its own example; don't stitch captures |
| command | Run it and save the command plus full output as text (`examples/<id>.txt`); strip ANSI colour unless colour matters, then describe it |
| endpoint | Request and response as text |
| message | The message as sent (text), or a screenshot where it's displayed |
| file / job | The file written, or the log of one run |

**Review every example** before using it: defects of the original (plurals, empty values), text
that only fits the author's setup, leftover private names. Fix in the scratch copy and capture
again; list the rest under `### Ignore in the examples` in `## Look`, or in `## Shortcuts`. A
build copies what it sees.

Frontmatter: `- <id>: <kind> — examples/<file> — <what it shows>`, with `[option: x]` where it
applies. For `origin: none`, examples are mockups and say so.

## 6. Write IDEA.md

Follow FORMAT.md's frontmatter and the sections the level requires, in order. Write from the
inventory, not the README:

- **How people find it**: `form`, `topics` and `audience` as the author confirmed them in step 2
  (a sketch that skipped it: suggest them now, as step 2 describes).
- **What it needs**: always write `connects-to` and `secrets`, at every level, as `[]` when there
  are none. Left out, readers see "not declared" and can't tell it from none. Write `hardware` only
  when the build needs a device: left out, it means none, so don't write `hardware: []`. Each
  hardware line is a kind from FORMAT.md's list and what it is: the device, what the build talks
  to (firmware, protocol, port) and the models it was tried on, since people search for their
  own model or firmware. Tag optional hardware `[option: x]`.

- **What it does**: surface by surface. Then read the text against each example: everything the
  text names is in the example, and nothing prominent in the example is missing from the text.
- **Look** (visual surfaces only): layout, palette, type, motion, and what to ignore.
- **Contract**: inputs, config (including the per-install values), interfaces field by field, and
  a table of every rule with its number.
- **Acceptance**: 15–40 numbered statements, each tagged `[surface: <id>]` or `[test]` (plus
  `[option: x]`), taken from the sample's values. Prefer statements a reviewer can decide from
  one example. Cover every surface and rule at least once.
- **Shortcuts** (spike, prototype): what not to copy, and what a real build does instead.
- **Running it**: requirements as requirements, the original's stack as hints, the pitfalls.
- **Beyond the core** (core): the other parts, what each adds, how it uses the core's contract.
- **A part**: only what it adds, as "What a part's idea holds" (step 0) says.
- **Build plan**: stack-neutral, starting with the software working on the sample, checkpoints
  that compare against the examples, option steps tagged.
- Read the idea once with every option off: it must still make sense.
- Public ideas: no company names, people, internal URLs, domains or project names.

```sh
npx buildfrom check <idea>     # must print ok
```

## 7. Test it: rebuild and score (the author's choice)

Skip for a sketch.

**Offer the test, with its cost.** A fresh agent rebuilds the idea from its text alone and a second
one scores the result: about 30 minutes for a small idea, without the author, and at least three
helper agents, which use the author's plan or tokens (in a chat app: two new chats the author
starts). Recommend it: it finds what the idea forgets to say, and readers see the score. Say what
happens without it: the idea can be published all the same, labelled **Not tested yet**, and the
test can follow in a later version. Put this and the approvals below into one message with two
answers, "Test it" and "Publish without the test".

**When the author declines**, go to step 8 and leave `verified:` out of IDEA.md. Never write it for
a test that was declined, stopped before the score, or done by you in this session: the line says
that a fresh agent rebuilt the idea and somebody else scored it. Don't ask again; name the missing
test in the report. When a published idea was tested in an earlier version and this version isn't,
its `verified:` line stays as it is and keeps naming the earlier version, which readers see. A part
that moves to a new core version without a test drops the line.

**Get every approval first** (if you can start fresh agents; otherwise go to "In a chat app
without subagents" below). This step runs long without the author, and one unanswered prompt
stops it. Before point 1, send one message that lists what the verification will do, with the real
paths, ports and commands, and ask for one OK to all of it:

- start fresh agents in the background: the dry run, then a rebuild and a scorer per round, up to
  three rounds;
- create an empty trial folder per round, and write, run and test the rebuild in it;
- start local servers on the ports you name, and stop them afterwards;
- open the rebuild and take screenshots of it, with the browser or tool you name;
- anything else this idea needs.

An OK in the chat may not cover your agent's own permission prompts. While the author is still
there, do each kind of action once in a small way (create the first trial folder, start and stop a
server, take a screenshot, start a helper agent that writes a file there), so those prompts come
now. Ask only for what's on the list, never to switch approvals off. If something later needs a new
approval, say what and why before you start it, and carry on with whatever doesn't depend on it.

1. **Dry run (cheap).** A fresh agent reads the composed prompt (`npx buildfrom prompt <idea>`),
   builds nothing, and lists its questions, plan, guesses and the conflicts it sees. Fix them.
2. **Rebuild.** Start a fresh general-purpose agent in the background with this brief, filled in:

   ```text
   You are a coding agent building a project from a shared idea. This tests whether the idea
   alone is enough, so follow it faithfully and report honestly.
   Inputs, the ONLY things you may read: <composed prompt>, and the files it lists (open every
   example before building the first surface).
   Do not read anything else under <parent of the original and the ideas>; looking at the
   original or an earlier rebuild invalidates the test.
   Build in <empty trial folder>; write nothing outside it. New project, not an existing codebase.
   The user's answers (you can't ask, also where the prompt says to: decide yourself and log it in
   GUESSES.md): <one line per param, using the sample's values>;
   options: <the author's choice>; hosting local only; your plan for work inside the folder is
   approved, and nothing outside it: no installs, no network, no accounts.
   Scope: <the whole idea | the core only | the part, added to the core build in <its folder>>,
   up to the first step that needs real credentials;
   prove the parts that talk to outside services with invented responses and tests, and the
   parts that talk to devices with the idea's replay.
   <How to run it: PORT=<free port> for servers, the command names for CLIs.> Stop servers you start.
   Keep GUESSES.md: every decision the idea left open (needed / chose / confidence), how you used
   the examples, and every conflict between parts of the idea.
   GUESSES.md gets published: write paths in it relative to the trial folder, and the idea's
   files as IDEA.md names them (examples/...). Never an absolute path, also not in quoted output.
   Self-check against ## Acceptance and say which statements you believe pass.
   Final report under 500 words.
   ```

3. **Capture the rebuild's surfaces** the same way as step 5, into
   `<name>.work/round-<n>/`, with its raw test output.
4. **Score with a second fresh agent** that didn't build it: give it `## Acceptance`, the
   rebuild's examples and test output, and the original examples. Ask for pass / fail / can't
   tell per statement with one line of evidence, a per-surface comparison, and the idea's own
   defects. Its report gets published too, so give it the brief's rule on paths. Don't score it
   yourself: you know what the idea meant.
5. **Fold back.** Each failed statement, low-confidence guess and conflict goes into the idea or
   is accepted on purpose (Known gaps, Make it yours). Bump the version and repeat into a new
   trial folder. Stop when acceptance passes and the surfaces match, or after three rounds.
6. Write `verified: <version>, <date>, <whole|core>, acceptance <passed>/<total>, <rounds>
   rebuilds` and keep each round's two reports, `GUESSES.md` and the score as `SCORE.md`, in
   `rebuilds/round-<n>/`. Everything else from the rounds stays in the work folder.

**Verifying a part** proves the part works on exactly the core version in its `extends:`:

- First a build of exactly that core version that passes the core's acceptance, on its sample:
  the core's own verification rebuild if it is still there, otherwise rebuild and score the core
  as above. Never use the original project as the base: it has the part in it.
- Each round copies that core build into a new trial folder, and a fresh agent that never saw
  the original part adds the part to it from the part's idea alone: its composed prompt and
  files, and the trial folder, which it builds into as an existing codebase.
- The scorer gets the part's `## Acceptance` and the core's, the rebuild's examples and the
  part's original examples. The part's statements must pass, and the core's must still pass.
- The part's line names the core version it was built on, which must be the one in `extends:`:
  `verified: <version>, <date>, <level>, acceptance <passed>/<total>, <rounds> rebuilds, on
  <author>/<core>@<version>` (the part's own acceptance count).
- In a chat app, the rebuild chat gets the core build's files as well, uploaded with
  `REBUILD.md`.

**In a chat app without subagents** (the Claude app, ChatGPT, any agent that can't start a fresh
one), new chats are the fresh agents and the author carries the files between them. Don't rebuild
or score in this chat: you have seen the original.

1. Write two briefs, `<name>.work/REBUILD.md` and `<name>.work/SCORE.md`, filled in.
   `REBUILD.md` is the brief from point 2 with these changes: the inputs are `IDEA.md` and every
   file it lists, uploaded with the brief; build in the chat's code sandbox (a web page as an
   artifact or one HTML file, a CLI or service as files with tests run there); nobody answers
   questions, so use the answers given. It ends by giving back the rebuild's files, its test
   output, `GUESSES.md` and the report. `SCORE.md` is the brief from point 4: the inputs are
   `## Acceptance`, the original examples and what the rebuild chat gave back.
2. Tell the author, step by step:
   - Start a new chat, outside any project that holds the original, with memory off or paused
     for it, so it knows nothing of this one.
   - Upload `<name>.work/REBUILD.md`, `IDEA.md`, `examples/` and `files/`, and send "Follow
     REBUILD.md". Save everything it gives back into `<name>.work/round-<n>/`. Screens it can't
     show: open the rebuild and take the screenshots at the size of the originals.
   - Start a second new chat the same way. Upload `<name>.work/SCORE.md`, `IDEA.md`, `examples/`
     and `<name>.work/round-<n>/`, send "Follow SCORE.md", and bring its answer back here.
3. Fold back as in point 5, one round folder each time, and keep the reports as in point 6.
   A surface that couldn't run in the
   sandbox is scored from the code and the tests: say so in the report, and never count
   `can't tell` as passed.

The dry run (point 1) works the same way: one new chat with the idea, asked for questions, a
plan, guesses and conflicts instead of a build. If you can start fresh agents yourself, use
points 1–6 as written.

Stop the servers you started. A server a subagent started may be hidden from you by the sandbox:
give the user the port and the command to stop it.

## 8. Check what goes out, then report

First make the idea folder publishable as it is:

```sh
npx buildfrom publish <idea> --dry-run   # publishes nothing; no sign-in
```

If the idea's version is already published, raise `version` in IDEA.md first (the version in
`verified:` only when this is what was rebuilt); otherwise the command asks for a newer one or sets
it itself.

Fix what it calls possibly private and run it again until only findings that belong in the idea are
left (`/home/pi` on a Raspberry Pi, a public contact address); name those to the author in the
report. Then compare the files that go out with the folder: a file it left out is either missing
from IDEA.md or belongs in the work folder.

Where you can't run it, or it stops at a finding that stays, do the same by hand: list every file in the idea folder, and search the
text files, reports included, for absolute paths (`/Users/`, `/home/`, `C:\Users\`), email
addresses and keys.

Then list for the author exactly the files that go out, and say that the work folder isn't
published.

Tell the author where the idea is, its level and origin, what the core covers and what was left
beyond it, the example pairs, the acceptance score per round (or that it is not tested yet), what
was accepted rather than fixed, anything private removed, and what still needs their decision. Don't
publish yet.

## 9. Publish (only when the author asks)

Publishing puts the idea under the author's name on buildfrom.dev, and a published version never
changes. Pick the way that fits where you run:

- **The buildfrom connector** (tools `review_publish` and `publish_idea`, in a chat app or an
  agent connected to buildfrom.dev): call `review_publish` with the idea's files, show the author the
  review (id, version, the files that go out, anything that looks private, errors), and call
  `publish_idea` only after their explicit OK.
- **The browser**: the author drops the idea's folder or a zip of it on `<hub>/publish`
  (https://buildfrom.dev/publish), which shows the same review first.
- **A terminal**, below.

From a terminal, show the file list and the privacy scan first, then let the author publish:

```sh
npx buildfrom publish <idea> --dry-run   # the files that would go out, the privacy scan; no sign-in
```

Then tell the author to run `npx buildfrom publish <idea>` in their terminal (or with `!` in
Claude Code). From a chat app, the author saves the files into that folder on their computer
and runs `npx buildfrom publish` in a terminal opened there. It needs Node (the LTS version from
nodejs.org). On Windows, if PowerShell says running scripts is disabled, use
`npx.cmd buildfrom publish`; no security setting needs changing. It signs them in through the browser if needed and asks about the version, optional
files and anything private-looking. Don't answer its questions for them with `--yes`.

- Fix privacy findings in the idea rather than publishing them anyway, unless the author confirms
  one is fine (a licence naming its author). `distill-notes.md` is never published.
- A `whole` or `core` idea without `verified:` (step 7) is published with the label Not tested yet.
  To test it later, raise `version` first (a published one never changes), then run step 7, so that
  `verified:` names the version you publish.
- **Core first.** The hub refuses a part until the core version in its `extends:` is published
  there. A new core version doesn't move its parts: each part keeps pointing to
  the version it was built on until a new version of the part, tested on the new core or labelled
  Not tested yet, extends it.
- Never handle the author's token; it lives in their config, written by `buildfrom login`.
