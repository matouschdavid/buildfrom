// The fields that find an idea on a hub: required from idea/0.6, only from the format's lists,
// and ideas published as idea/0.5 still pass without them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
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
  assert.equal(warnings(parse(sketch("idea/0.5", "hardware: []\n")).meta).length, 2);
  assert.deepEqual(warnings(parse(sketch("idea/0.5", "connects-to: []\nsecrets: []\nhardware: []\n")).meta), []);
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
  const sketchPart = sketch("idea/0.5", "extends: [acme/billing@1.2.0]\nconnects-to: []\nsecrets: []\nhardware: []\n");
  const { meta, body } = parse(sketchPart);
  assert.equal(warnings(meta, body).length, 1);
});

// FORMAT.md "Hardware": a kind from the list (what a hub filters on) and what it is; optional
// hardware names a declared option. Left out, it means none: no warning (twig #124).
test("hardware takes a kind from the list and says what it is; left out, the checker says nothing", async () => {
  const hw = (lines, extra = "") => sketch("idea/0.6", `form: [cli]\ntopics: [home]\naudience: [personal]\n${extra}hardware:\n${lines.map((l) => `  - ${l}\n`).join("")}`);
  const about = (errors) => errors.filter((e) => /hardware/.test(e));
  assert.deepEqual(about(await errorsOf(hw(["3d-printer: any FDM printer running Klipper, tried on a Prusa MK4", "camera: a USB webcam [option: snapshots]"], "options:\n  - snapshots: A photo of each print (default no)\n"))), []);
  const bad = about(await errorsOf(hw(["printer: a Prusa MK4", "sensor:", "camera: a USB webcam [option: snapshots]", "a radar"])));
  assert.equal(bad.length, 4, bad.join("\n"));
  assert.match(bad[0], /printer: not one of/);
  assert.match(bad[1], /sensor: say what it is/);
  assert.match(bad[2], /unknown option snapshots/);
  assert.match(bad[3], /write it as - <kind>: <what>/);
  const whole = parse(sketch("idea/0.5", "connects-to: []\nsecrets: []\n").replace("level: sketch", "level: whole")).meta;
  assert.deepEqual(warnings(whole), []);
});

// Twig #117: medalkilic/facescore went out with "?" for every quote and dash, saved by Windows
// PowerShell in the wrong encoding, and nothing said so. A published version can't be fixed.
test("text saved in the wrong encoding: an error when it isn't UTF-8, a warning for lost characters; Windows line endings and a BOM still read", async () => {
  const idea = sketch("idea/0.6", "form: [web-app]\ntopics: [learning]\naudience: [personal]\nconnects-to: []\nsecrets: []\nhardware: []\n");
  const lost = idea.replace("Writes it.", "The result appears beside the preview, for example ?6.4 / 10 ? Predicted panel rating?. Clamp predictions to 0?10.");
  assert.match(warnings(...Object.values(parse(lost))).join(), /character may have been lost/);
  const fine = idea.replace("Writes it.", "Why not just ask your agent? Open `/browse?q=x` or [the site](https://buildfrom.dev/browse?q=a). Is it safe? Yes, from 3 to 5 seconds.");
  assert.deepEqual(warnings(...Object.values(parse(fine))), []);

  const dir = mkdtempSync(join(tmpdir(), "idea-"));
  try {
    writeFileSync(join(dir, "IDEA.md"), "\uFEFF" + idea.replace(/\n/g, "\r\n"));
    assert.deepEqual(await check(dir), [], "a BOM and CRLF line endings, as Windows saves them");
    mkdirSync(join(dir, "examples"));
    writeFileSync(join(dir, "examples", "out.txt"), Buffer.from([0x47, 0x65, 0x72, 0xe4, 0x74, 0x0a])); // "Gerät" in Windows-1252
    writeFileSync(join(dir, "examples", "shot.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff]));
    const errors = await check(dir);
    assert.equal(errors.length, 1, errors.join("\n"));
    assert.match(errors[0], /^examples\/out.txt: not UTF-8/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// An idea without the test rebuild is published as "Not tested yet"; a verified: line that isn't a
// scored rebuild would get it the Author-verified label instead.
test("verified: takes only a scored rebuild; an idea without the line passes", async () => {
  const about = async (line) => (await errorsOf(sketch("idea/0.5", line))).filter((e) => /verified/.test(e)).length;
  assert.equal(await about(""), 0);
  assert.equal(await about("verified: 1.0.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild\n"), 0);
  assert.equal(await about("verified: 0.6.0, 2026-12-03, whole, acceptance 22 pass on screenshots + 10 by tests + 1 partial of 33\n"), 0);
  for (const claim of ["not tested yet", "false", "1.0.0", "1.0.0, 2026-12-13, whole, 1 rebuild", "1.0.0, 2026-12-13, whole, acceptance not scored, 1 rebuild", "[1.0.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild]"])
    assert.equal(await about(`verified: ${claim}\n`), 1, claim);
});

// The hub writes "The author tried it on an iPad and in a browser." from it (twig #210).
test("tried-on takes names of devices or systems, and only for software that ran", async () => {
  const about = async (line, edit = (md) => md) => (await errorsOf(edit(sketch("idea/0.6", `form: [cli]\ntopics: [home]\naudience: [personal]\n${line}`)))).filter((e) => /tried-on/.test(e));
  const built = (md) => md.replace("origin: none", "origin: prototype");
  assert.deepEqual(await about("tried-on: [an iPad, Android, a browser]\n", built), []);
  for (const wrong of ["tried-on: an iPad\n", "tried-on:\n  - iPad: the original\n", "tried-on: [on an iPad]\n", "tried-on: [only a Mac]\n", "tried-on: [a Mac, a mac]\n", "tried-on: [a Mac with the newest system and a very large screen]\n", "tried-on: [a, b, c, d, e, f, g]\n"])
    assert.equal((await about(wrong, built)).length, 1, wrong);
  assert.match((await about("tried-on: [a Mac]\n")).join(), /no original and no scored rebuild/);
  assert.deepEqual(await about("tried-on: [a browser]\nverified: 0.1.0, 2026-12-13, whole, acceptance 9/9, 1 rebuild\n"), []);
});
