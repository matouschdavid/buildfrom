# A core plus parts

For the distill-idea skill, when a project gets parts or the idea is one. Steps are the ones in `SKILL.md`.

A big project is one `core` idea plus part ideas that extend it. Each is its own idea, distilled,
tested and published on its own, core first.

## Choose the core so parts can build on it

The core is not just the smallest demo: it holds what every part needs. List the parts with the
author first (a part maps well to an epic or a product area), then ask of each piece of the
project: do two or more parts use it? Then it's core. Typically that is the data model, the shared screens or commands that parts add to, and
the places parts plug in (an event, a menu, a hook, a table other parts write to). Parts extend
the core only, never each other: if one part needs another, move what they share into the core
or make them one part.

The core's `## Contract` is what parts build on, and a part may use only what it promises. So
everything a part needs is in it, including the plug-in points, each under a name of its own
(`### Order`, rule `max-open-orders`, event `order-created`). Changing any of it later means a
new core version, and every part points to a version.

`## Beyond the core` lists each part in a few lines: its planned id (`<author>/<part>`), what it
adds, and which pieces of the core's contract it uses. That list is the plan for the parts.

## Order

Distill, test (step 7) and publish the core first. Then one part at a time, each in its own folder
(`<ideas>/<author>/<part>/`) with its own work folder, going through steps 1–8 again for what the
part adds.

## What a part's idea holds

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

## Verifying a part

Verifying a part (step 7) proves the part works on exactly the core version in its `extends:`:

- First a build of exactly that core version that passes the core's acceptance, on its sample:
  the core's own verification rebuild if it is still there, otherwise rebuild and score the core
  as in step 7. Never use the original project as the base: it has the part in it.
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
