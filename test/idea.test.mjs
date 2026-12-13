// The fields that find an idea on a hub: required from idea/0.6, only from the format's lists,
// and ideas published as idea/0.5 still pass without them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { check, warnings, parse } from "../tools/idea.mjs";

const sketch = (spec, extra = "") => `---
spec: ${spec}
id: ana/standup
version: 0.1.0
title: Standup
summary: Turns yesterday's commits into a standup note.
author: Ana
license: CC0-1.0
level: sketch
origin: none
${extra}---

## Pitch

A note.

## What it does

Writes it.

## Decisions

- None.
`;
async function errorsOf(md) {
  const dir = mkdtempSync(join(tmpdir(), "idea-"));
  try { writeFileSync(join(dir, "IDEA.md"), md); return await check(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("an idea/0.5 idea passes without form, topics and audience; idea/0.6 needs all three", async () => {
  assert.deepEqual(await errorsOf(sketch("idea/0.5")), []);
  const missing = await errorsOf(sketch("idea/0.6"));
  assert.deepEqual(missing.map((e) => e.match(/missing (\w+)/)?.[1]), ["form", "topics", "audience"]);
  assert.deepEqual(await errorsOf(sketch("idea/0.6", "form: [cli]\ntopics: [developer-tools, team-rituals]\naudience: [personal, team]\n")), []);
});

test("values must come from the lists, within each field's limit", async () => {
  const errors = await errorsOf(sketch("idea/0.6", "form: [cli, web-app, bot, service]\ntopics: [developer-tools, standups]\naudience: everyone\n"));
  assert.equal(errors.length, 3, errors.join("\n"));
  assert.match(errors[0], /form takes at most 3/);
  assert.match(errors[1], /topics standups is not one of/);
  assert.match(errors[2], /audience everyone is not one of/);
  // checked on idea/0.5 too, when an author already adds them
  assert.match((await errorsOf(sketch("idea/0.5", "topics: [standups]\n")))[0] ?? "", /topics standups/);
});

test("whole and core ideas declare connects-to and secrets, [] when none; a sketch only gets a warning", async () => {
  const whole = (extra) => sketch("idea/0.5", extra).replace("level: sketch", "level: whole");
  const undeclared = (errors) => errors.filter((e) => /missing (connects-to|secrets)/.test(e));
  assert.equal(undeclared(await errorsOf(whole(""))).length, 2);
  assert.deepEqual(undeclared(await errorsOf(whole("connects-to: []\nsecrets: []\n"))), []);
  assert.deepEqual(undeclared(await errorsOf(whole("connects-to: [github]\nsecrets:\n  - TOKEN: read-only\n"))), []);
  assert.deepEqual(await errorsOf(sketch("idea/0.5")), []);
  assert.equal(warnings(parse(sketch("idea/0.5")).meta).length, 2);
  assert.deepEqual(warnings(parse(sketch("idea/0.5", "connects-to: []\nsecrets: []\n")).meta), []);
});

// FORMAT.md "Levels": a part copies what it uses from the core into ## Contract, ### From the core,
// and its verified line names the core version it was rebuilt on, one it extends.
test("a part names what it uses from its core, and is verified on a core version it extends", async () => {
  const part = (extra, contract = "") => sketch("idea/0.5", `extends: [acme/billing@1.2.0]\n${extra}`)
    .replace("level: sketch", "level: whole").replace("## Decisions", `## Contract\n\n${contract}## Decisions`);
  const about = (errors) => errors.filter((e) => /From the core|verified/.test(e));
  const from = "### From the core\n\n- Invoice: { id: string, total_cents: integer }\n\n";
  assert.equal(about(await errorsOf(part("verified: 1.0.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild, on acme/billing@1.2.0\n"))).length, 1);
  assert.deepEqual(about(await errorsOf(part("verified: 1.0.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild, on acme/billing@1.2.0\n", from))), []);
  assert.equal(about(await errorsOf(part("verified: 1.0.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild\n", from))).length, 1);
  assert.equal(about(await errorsOf(part("verified: 1.0.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild, on acme/billing@1.1.0\n", from))).length, 1);
  const sketchPart = sketch("idea/0.5", "extends: [acme/billing@1.2.0]\nconnects-to: []\nsecrets: []\n");
  const { meta, body } = parse(sketchPart);
  assert.equal(warnings(meta, body).length, 1);
});
