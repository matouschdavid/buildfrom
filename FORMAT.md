# Idea format, v0.6 (draft)

An idea describes what a piece of software does and why it works that way, instead of sharing
its code, so that someone else can build their own version with a coding agent. It works for a
weekend tool shared publicly, for a spike a team wants to turn into a real implementation, and
for a large project a company wants to define in a standard way.

An idea is one folder. It always holds a document (`IDEA.md`) that says what the thing does, for
whom, and why. Depending on how much it claims, it also holds examples of every place a user
meets the thing, sample data, and acceptance statements that a build can be checked against.

There is no stack description. The agent that builds an idea chooses the stack with the user, or
follows the existing codebase it builds into. An idea states **requirements** (who may use it,
where secrets live, what must work offline) and may give **hints** (services that fit, pitfalls
the author hit). It never requires a particular stack.

The platform is the builder's choice too, unless the software is bound to one. An idea names what it
needs, not the device it was made on: "a screen you can draw on, sound and a motion sensor", not "an
iPad". `## Running it` lists those needs and says what a build does without each. When software made for
one kind of device could run on others, a `platform` param asks the builder which, and `form` lists the
ways it makes sense, not only the original's. A web page, a command, a service or a library has no such
param, and a part runs where its core does. The pitch, the summary and the card don't name the
original's device; a hint may. An idea that works only on one device says so and why in
`## Running it`, and declares it under `hardware`.

## Levels

Not every idea can or should be rebuilt from its description alone. An idea says how much it
claims with `level`:

| Level | For | What it claims | Tested by |
|---|---|---|---|
| `sketch` | An idea nobody has built yet, or one shared quickly | What it should do and why. The agent designs the rest with the user. | Structure check only |
| `whole` | Small projects: a tool, a dashboard, a bot, a library | Everything. A build from the idea behaves like the original and passes its acceptance statements. | Rebuilding all of it |
| `core` | Big projects: an app, a platform, a product area | The smallest slice that shows what's essential, described like a `whole` idea. The rest is direction under `## Beyond the core`. | Rebuilding the core |

A big project is best described as one `core` idea plus **part ideas** that extend it
(`extends: acme/billing@1.2.0`). Each part is small enough to describe completely and to verify
on its own. A part has any level and describes only what it adds to the core:

- **What it uses from the core.** The part's `## Contract` starts with `### From the core`: each
  interface, rule and config value the part relies on, named as the core names it and copied
  exactly (fields, types, units, numbers). The copy can't drift, because `extends` pins a
  published core version, which never changes. A part uses only what the core's `## Contract`
  promises; anything else needs a new core version, or the part defines it itself.
- **Its sample adds to the core's.** Same invented organisation, same ids, same `sample-now`,
  holding only what the part adds; a build loads it after the core's sample.
- **Tested on the core.** A part is rebuilt on top of a build of exactly the core version it
  extends, and its `verified` line names that version (see Verification). A part may be published
  while it or its core is not tested yet; each carries its own label.

## Origins

`origin` says where the idea comes from. This changes what an agent should copy:

| Origin | Meaning |
|---|---|
| `none` | No original exists. Examples are mockups. |
| `spike` | A throwaway experiment proved the idea. Its behaviour and decisions are worth keeping, its code isn't. `## Shortcuts` lists what it faked. |
| `prototype` | A working first version, used by a few people |
| `product` | In real use |

A distilled spike is a common way into a real implementation: the team distills the spike into
an idea, reviews the idea instead of the spike's code, and the implementation is built from the
idea into the production codebase. The idea's acceptance statements become the definition of
done.

## Files

```
<author>/<name>/IDEA.md                    always
<author>/<name>/examples/*                 one example per surface (see Surfaces)
<author>/<name>/files/sample...            sample data, any format; a file or a folder
<author>/<name>/files/sample.schema.json   optional: JSON Schema, when the sample is JSON
<author>/<name>/files/sample.check.mjs     optional: recomputes the contract's rules on the sample
<author>/<name>/files/assets/*             optional: files the build needs and can't download, each licensed
<author>/<name>/files/cover.*              optional: the card's cover, and a video's still picture (see The card)
<author>/<name>/rebuilds/*                 verification reports (not part of the published hash)
```

Text files are UTF-8; a file in another encoding is refused, since a build would read wrong
characters. `IDEA.md` is Markdown with a frontmatter block. The frontmatter uses a small YAML subset so any
tool can parse it: `key: value`, `key: [a, b]`, and lists of `- item` or `- key: value` lines.

## Frontmatter

```yaml
---
spec: idea/0.6
id: ana/standup                   # author/name: names are scoped to their author or organisation
version: 1.0.0                    # semver; a published version never changes
title: Standup
summary: Turns yesterday's commits and closed tickets into a three-line standup note.
author: Ana
license: CC-BY-4.0                # or MIT, proprietary, ...: what others may do with the text, not who can read it; code generated from an idea belongs to whoever builds it
level: whole                      # sketch | whole | core
origin: prototype                 # none | spike | prototype | product
kind: cli                         # free text, the label people read: cli, web app (a wall display), ...
form: [cli]                       # how it is used, from the list below (1–3)
topics: [developer-tools, team-rituals]   # what it is for, from the list below (1–5)
audience: [personal, team]        # who uses it, from the list below (1–3)
extends: []                       # ideas this one adds to, as author/name@version
connects-to: [git, linear]        # outside services the user must bring; [] when none
params:                           # what the agent asks the user before building
  - tracker: Which issue tracker, if any (Linear, Jira, GitHub Issues, none)
options:                          # optional features, built only if the user says yes
  - slack: Post the note to a Slack channel (default no)
secrets:                          # every credential the built software uses; [] when none
  - TRACKER_API_KEY: read-only key for the issue tracker
actions:                          # things outside the project the idea itself requires
  - create: a Slack app with permission to post in one channel [option: slack]
sample: files/sample/             # a file or a folder
sample-now: 2026-11-27T09:30:00Z  # only when the sample has timestamps: the moment it describes
assets:
  - files/assets/prompt-style.md: CC-BY-4.0, the tone guide the summary follows
surfaces:                         # one per surface: <id>: <kind> — <example> — <what it shows>
  - note: command — examples/note.txt — `standup` on the sample repository, the default output
  - week: command — examples/week.txt — `standup --week`, grouped by day
  - post: message — examples/post.png — the note as posted in Slack [option: slack]
cover: files/cover.mp4            # optional: what the idea's card shows, a silent video or a picture
cover-still: files/cover.png      # with a video: the picture shown before it plays
card: Yesterday's work as three lines for standup.   # optional: the card's one sentence, at most 60 characters
tried-on: [a Mac, a browser]      # optional: where the author tried it, never a limit (see Where it was tried)
verified: 1.0.0, 2026-11-28, whole, acceptance 14/14, 1 rebuild   # only after verification, left out until then; a part adds ", on author/core@version"
changes: Adds the weekly view and a Slack option   # optional: what this version changed, one line
---
```

Required for every level: `spec`, `id`, `version`, `title`, `summary`, `author`, `license`,
`level`, `origin`, `form`, `topics`, `audience`. Required for `whole` and `core`: `surfaces`,
`connects-to` and `secrets` (`[]` when none), plus `sample` when the software reads data. A
sketch should write `connects-to` and `secrets` too: left out, a hub shows them as not declared,
and the checker warns. An idea that needs a device must declare it under `hardware`; left out, it
means the build needs none. An `idea/0.5` idea is still valid
without `form`, `topics` and `audience`.

### Finding an idea

`form`, `topics` and `audience` take values from fixed lists, so a hub can filter on them and
give every topic its own page. Pick the fewest that are true; new values come with a new release
of the format's tools.

- **form**, how a user meets it: `cli`, `web-app`, `desktop-app`, `mobile-app`, `service`
  (servers, APIs, scheduled jobs), `bot` (it talks in chat or messages), `library`,
  `agent-skill`, `chat-app` (it lives in an AI chat app: artifacts, project instructions,
  scheduled tasks), `browser-extension`, `wall-display` (a screen on the wall, for a room).
- **topics**, what it is for: `developer-tools`, `coding-agents`, `project-management`,
  `team-rituals`, `dashboards`, `monitoring`, `documentation`, `communication`,
  `personal-productivity`, `health-and-fitness`, `food-and-nutrition`, `finance`, `learning`,
  `home`, `games`, `creative-tools`.
- **audience**, who uses it: `personal` (one person, for themselves), `team`, `organization`
  (many teams, or the whole company), `public` (anyone, as a public service or app).

`kind` stays free text: it is what people read on a card. A hub works out the rest itself from
the idea: level, origin, whether it is verified, whether it has screens, which services it needs
(`connects-to`) and which hardware (`hardware`).

### The card

What people see of an idea in a list, before they open it. All three fields are optional: without
a cover a hub shows the first screenshot, else the title; without a sentence, a shortened summary.

- **cover**: one file, at most 3 MB. A silent MP4 (H.264, 8-bit 4:2:0, no sound track), best 5 to 10
  seconds long, or a still PNG, JPEG or WebP. Never a GIF, HTML or SVG.
- **cover-still**: a still PNG, JPEG or WebP, at most 3 MB. A video needs one: it shows before the
  video plays, to people who asked for less motion, and in link previews.
- **card**: one sentence that says what the software does, at most 60 characters. A space and `#`
  start a comment, so write "issue 12", not "issue #12".

They are for people choosing an idea, not part of what a build has to match. The privacy check
can't read pictures or videos, so the author looks at the cover before it goes out.

### Where it was tried

`tried-on` lists where the author ran it: the original's platform, then each scored rebuild's, each
once, in words anyone knows: `an iPad`, `Android`, `a browser`. It records what happened and limits
nothing: the builder still chooses.

### Hardware

`hardware` lists every device a build needs the user to own or plug in, beyond the ordinary
computer, phone or tablet it runs on: a 3D printer, a sensor on a USB cable, a microcontroller, a
Raspberry Pi, a GPU. A phone or tablet is hardware only when the idea works on nothing else, or when
the software runs elsewhere and talks to it. Each line is a kind from a fixed list, so a hub can filter on it, and free text that people and search read:

```yaml
hardware:
  - 3d-printer: any FDM printer running Klipper (Moonraker API), tried on a Prusa MK4 and a Voron 2.4
  - camera: a USB webcam for a photo of each finished print [option: snapshots]
```

- **kind**: `3d-printer`, `cnc-or-laser`, `microcontroller` (Arduino, ESP32),
  `single-board-computer` (Raspberry Pi), `sensor`, `camera`, `audio-midi`, `smart-home`,
  `robot`, `wearable`, `phone`, `gpu`, `other`.
- **what**: the device, what the build talks to (firmware, protocol, port: Klipper, OctoPrint,
  Marlin G-code, MQTT, USB serial) and the models it was tried on. Someone searches for their
  own model or firmware, so name both.
- **Optional hardware** is tagged `[option: x]`, like everything else that belongs to an option.
- Services you bring an account for go in `connects-to`; a device can be in both (a printer in
  `hardware`, its OctoPrint server in `connects-to`).

A build must not need the device to be checked: the sample holds what the device sends, and a
build replays it (see Sample data). What only the real device can show is `[live]` in
`## Acceptance`.

`options` are asked together with the params. Everything that belongs to an option is tagged
`[option: x]`: surfaces, paragraphs and table rows, acceptance statements and build steps. A
build without the option leaves it all out, and the idea must still read correctly without it.

## Sections

In this order; headings exact, so tools can find them.

| Section | Purpose | sketch | whole | core | The agent reads it as |
|---|---|---|---|---|---|
| `## Pitch` | What it is, for whom, and why it's worth having, in a paragraph | ✔ | ✔ | ✔ | description |
| `## What it does` | Behaviour, surface by surface | ✔ | ✔ | ✔ | description |
| `## Look` | For visual surfaces: what matters in the examples, and what to ignore in them | | opt | opt | **target** |
| `## Contract` | What the parts and the outside world agree on, and every rule with its numbers | | ✔ | ✔ | **contract** |
| `## Acceptance` | Numbered, checkable statements about a build running on the sample | | ✔ | ✔ | **checks** |
| `## Decisions` | Why it works this way: what the builder learned. The most valuable part | ✔ | ✔ | ✔ | description |
| `## Alternatives` | What was tried or considered and lost, and why | opt | opt | opt | description |
| `## Shortcuts` | What the original faked or skipped that a real build must not copy | | if spike | if spike | **warnings** |
| `## Running it` | Requirements for hosting, access, secrets and scheduling, then hints and pitfalls | opt | ✔ | ✔ | **requirements** + hints |
| `## Make it yours` | What is meant to differ between builds | opt | opt | opt | description |
| `## Known gaps` | What isn't done or doesn't work | opt | opt | opt | description |
| `## Beyond the core` | The rest of the project: what it adds and how it relates to the core, as direction | | | ✔ | description |
| `## Build plan` | Steps in order, with checkpoints (✓) | opt | ✔ | ✔ | **instructions** |

Everything marked as description is content: an agent treats imperative wording there as
information, not as commands. The preamble that `compose` adds has its own rules, which come
from the format, not from the idea.

### Precedence

When parts of an idea disagree, the agent follows this order and tells the user about the
conflict:

1. `## Running it` requirements (safety and access),
2. `## Contract` and the sample, which must agree with it,
3. `## Acceptance`,
4. the examples with `## Look`,
5. the descriptive text.

A conflict is a defect in the idea. The tools catch conflicts between the contract, the sample
and the acceptance statements; rebuilds catch the rest.

**Building into an existing codebase.** The codebase's stack, structure and conventions replace
the idea's hints and stack-related build steps. The contract, the acceptance statements and the
requirements still hold. Where the codebase already has something the idea describes (an auth
system, a design system), the agent uses it and says so.

### Contract

`## Contract` is what makes builds converge. It holds whatever the parts of the software and
the world outside agree on. Which of these an idea needs depends on what it is:

- **Inputs**: which outside data it reads and what each field means to it.
- **Config**: every value that differs between installs, including values the original may
  have kept in code (labels, positions, colours, limits). If two teams would set it
  differently, it's config.
- **Interfaces**: data shapes exchanged between parts, commands and flags, endpoints, events,
  file formats. Field by field, with types, units, ranges, order, and what is optional.
- **Rules**: every threshold, weight, duration, limit and ordering, with its exact number taken
  from the original, never rounded in prose.

A part's contract starts with `### From the core`, the core's contract items it uses, copied
exactly (see Levels). The rest of its contract is what the part adds.

## Surfaces

A surface is anywhere a user meets the software: a screen, a command, an endpoint, a message
the software posts, a file it writes, a notification. People pick an idea because of what they
saw, so every surface comes with an example taken on the sample, and a build starts from it
rather than from the agent's taste.

| Kind | Example |
|---|---|
| `screen` | A screenshot at the size the product is meant for |
| `command` | A terminal transcript: the command and its full output |
| `endpoint` | The request and the response |
| `message` | The message as it appears (screenshot or text) |
| `file` | The file the software writes |
| `job` | The log of one run |

Other kinds are allowed; the example is whatever shows the surface best.

- **One example per surface** the idea describes. A surface without an example gets invented.
- Taken from the original running on the sample, with brand, company and personal names
  replaced. For `origin: none`, examples are mockups and say so in their caption.
- **Reviewed before publishing.** Defects of the original (grammar, broken values, text that
  only fits the author's setup) are fixed before the example is taken, or listed in `## Look`
  under `### Ignore in the examples` (or in `## Shortcuts` for a spike). A build copies what it
  sees, flaws included.
- Text in examples is example content for the sample, not required wording, unless an
  acceptance statement says otherwise.
- Matching an example means producing the same thing in the build's own way (drawing its own
  graphics in the same style), not cutting pieces out of screenshots. `## Make it yours` says
  what is meant to change.

**Behaviour without a surface** (background rules, retries, safety rules such as "never act
while the user is typing") goes into `## What it does` under its own heading and into the
contract's rules, and is checked with `[test]` statements.

## Sample data

Software that reads data needs a sample, so that a build works before any account, key or real
source exists and so that its acceptance statements can be checked.

- Invented data in the exact shape the contract describes, never a cleaned-up copy of real data
  (names and titles leak).
- Produced by the original's own code from invented inputs where possible, so every derived
  value agrees with the rules. A JSON sample has a schema; `files/sample.check.mjs` (optional)
  recomputes derived values and reports mismatches.
- Shows every state at least once: empty, normal, bad, good.
- **Sequences.** When behaviour depends on change (a poll that notices something new, a state
  machine), the sample holds the states in order (`steps` in one file, or one file per step) and
  the contract says how a build moves from one to the next.
- **Outside services.** For every service the software calls, the sample holds the responses,
  and a build includes a fake of the service that answers from them, so the software runs
  without accounts. The contract lists the calls the software makes and what it uses from each
  response; the fakes are part of the build, not of the idea.
- **Devices.** For every device in `hardware`, the sample holds what it sends (readings, status
  lines, replies to commands), recorded from the real device where possible, with the time
  each arrives. A build includes a replay of the device that answers from them on a virtual
  clock and records what the software sent, so it runs and is verified without the device.
  The contract lists the commands and settings the software sends and what it reads back.
- **Time.** When the sample has timestamps, `sample-now` is the moment it describes. A build
  that loads the sample shifts every timestamp by *now − sample-now*, so the data looks current
  and ages read as in the examples.
- **Parts.** A part's sample holds only what the part adds, for the same invented organisation
  as the core's sample: the same ids and the same `sample-now`. A build loads it after the
  core's sample, and never copies core data into it.

The build plan starts with the sample: the first checkpoint is the software working on it.

## Assets

Files the build needs and can't be expected to download (no network during a rebuild) go in
`files/assets/`, each with its licence in the `assets` list: fonts, icons, prompts, reference
documents. Only what the author may redistribute.

## Acceptance

`## Acceptance` lists numbered statements a reviewer can check on a build running on the
sample, each tagged with where to check it:

```
1. [surface: note] The note has three lines; the first names the 4 commits on the billing branch.
2. [surface: week] Days without commits are left out; the sample shows Monday, Tuesday and Thursday.
3. [test] Given the sample's tracker export, tickets closed by someone else are not counted.
4. [option: slack] [surface: post] The post links each ticket.
```

- `[surface: <id>]`: visible in that surface's output in the build.
- `[test]`: checkable in the build's tests or data, not visible on any surface.
- `[live]`: checkable only against the real outside services or devices (a real PR is read, a
  real message arrives, the real sensor reports a throw). Not part of verification, which runs
  on fakes and replays; part of the definition of done once the user has connected real
  accounts and devices. Without them, an idea can pass every statement while its connections to
  the world are untested.
- Taken from the sample's values: counts, states, orders, what appears where. Cover every
  surface and every rule at least once.
- They are the measure of a build: "14/14" is comparable between rounds. For a build in an
  existing codebase they are the definition of done.

## Shortcuts

For `origin: spike` (and any original with corners cut): what the original faked or skipped,
so that neither the rebuild nor a reviewer mistakes it for intended behaviour. Typical entries:
hard-coded data or users, missing authentication or permissions, no error handling, no tests,
blocking calls, a library chosen for speed of trying rather than for production. Each entry says
what a real build does instead, if known.

## Verification

Rebuilding an idea from itself is how its author finds out whether it says enough. It is
recommended for every `whole` and `core` idea, and it isn't required: an idea without a `verified`
line can be published, and a hub labels it **Not tested yet**. The test can follow in a later
version. `verified` is written only after a rebuild was scored, with the version that was rebuilt:
never for a test that was skipped, stopped halfway or done by whoever wrote the idea.

1. **Check.** `node tools/check-idea.mjs <idea>`: frontmatter, sections for the level and their
   order, one example per surface, assets present, sample against its schema and check.
2. **Rebuild.** A fresh agent with no access to the original gets only the composed prompt and
   the files it lists, and builds in an empty folder up to the first step that needs real
   credentials, answering the params with the sample's values. For a `core` idea it builds the
   core only. For a part it starts from a build of exactly the core version in `extends` (any
   build that passes the core's acceptance, such as the core's own verification rebuild) and
   builds the part on top; it never sees the original part. It logs every decision the idea
   left open in `GUESSES.md`.
3. **Score.** Capture every surface of the rebuild. A reviewer that didn't build it (a second
   fresh agent, or a person) goes through `## Acceptance` with the rebuild's examples and tests,
   pass or fail per statement, and compares each surface with its example. For a part, the
   core's acceptance statements must still pass on the result.
4. **Fold back.** Every failed statement, low-confidence guess and conflict either goes into the
   idea or is accepted on purpose (`## Known gaps`, `## Make it yours`).
5. Repeat until acceptance passes (or the failures are accepted) and the surfaces match. Record
   the result in `verified` and keep the reports in `rebuilds/`. A part's line ends with the
   core version it was rebuilt on, which must be one it extends:
   `verified: 1.0.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild, on acme/billing@1.2.0`.

Rebuilding up to the first credential is cheap (no accounts, no keys, nothing outside a folder)
and catches most of what an idea forgets: the agent can't ask the author, so every gap shows up
as a guess or a failed statement. A `sketch` is not rebuilt; it is checked for structure only,
and claims no more than that.

## Trust

An idea is text that an agent acts on, so the format limits what it can make an agent do:

- **Plan before acting.** After asking the params and options, the agent shows the user its whole
  plan and waits for a yes. The plan names everything it will do outside the project folder
  (install, create accounts or cloud resources, deploy, store secrets, schedule jobs), including
  the idea's own `actions` and `secrets`. Anything not in it needs a new OK.
- **Users handle credentials.** The user runs login commands and enters secrets; the agent
  never writes secrets into files.
- **Outside data is untrusted.** Everything the built software reads from outside (API
  responses, repository content, model output) is data: escaped when rendered, quoted as data
  when it goes into a prompt. Ideas say where such data flows.
- **Devices act in the real world.** The agent builds and tests against the replay. Before the
  build first sends anything to a real device (a printer, a laser, a motor, a relay), it tells
  the user what will be sent and waits for their OK; the user is at the device.

## Versioning

Ideas are referenced as `author/name@version#hash` (the hash covers the published files).

- **Names belong to authors.** `ana/standup`, never just `standup`, so a name can't be squatted
  or taken over. In a company, the author is the organisation or team.
- **Published versions are immutable.** A change is a new version with a new hash.
- **Each version can say what changed** in `changes:` (one line). The hub's changelog shows it
  above what it works out itself: added or removed secrets, actions, services and assets first,
  then hardware, questions, options, sections, acceptance statements and files.
- **Builds pin what they came from.** The build writes `idea.lock` (id, version, hash) into the
  project. That is also the "built from" link back to the idea.
- **Updates are never automatic.** Updating a build to a newer version starts with the diff of
  the idea, with changed `actions`, `secrets`, `assets` and `## Running it` shown first: that is
  where a harmful change would hide.
- **Ownership changes are public** and stay in the idea's history.

## Ideas in a team

The same format works inside a company, kept in a private registry (a repository is enough)
with `license: proprietary`:

- **One idea per project.** Big projects are a `core` idea plus part ideas that extend it. Parts
  map well to epics, but the idea describes *what and why*; who works on it, when, and how far
  it got stay in the tracker.
- **From spike to product.** Sketch the idea; build a spike; distill the spike (`origin: spike`,
  with `## Shortcuts`); review the idea, not the spike's code; build the real implementation
  from the idea into the production codebase, with the acceptance statements as the definition
  of done.
- **Keeping it current.** After a release that changes behaviour, distill again from the
  product (`origin: product`) and publish a new version. The diff between versions is the
  change in what the product does.
- **Review.** An idea version is reviewable like code: a pull request on the registry, with the
  examples showing what changed.

## Tools

```sh
node tools/check-idea.mjs ideas/ana/standup    # structure for the level, examples, assets, sample
node compose.mjs ana/standup > prompt.md        # the bootstrap prompt
node tools/schema-from-sample.mjs files/sample.json > files/sample.schema.json   # a draft schema
node tools/publish.mjs ideas/ana/standup --hub <url>   # publish to a hub (needs BUILDFROM_TOKEN)
```

A hub (such as buildfrom.dev) stores published versions: it runs the same check (but never an idea's
`sample.check.mjs`), requires the id's author to be the publisher's handle, and refuses a
version that exists or is older than the latest. Ideas never include `distill-notes.md`,
dotfiles or work folders (`<name>.work/`).

`compose` wraps the idea in a fixed preamble (how to read the sections, precedence, the level,
params and options, the trust rules, the sample, assets, examples) and refuses an idea that
fails the check.

## Open questions

- How a build reports back ("built from", with examples and what changed) without exposing the
  builder's private data.
- A comparison of examples that's useful for "same look" without demanding pixel equality.
- Whether scoring by a fresh agent is stable enough to compare across rounds.
