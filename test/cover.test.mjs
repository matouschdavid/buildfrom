// The card's fields: cover, cover-still and card. The files in fixtures/covers are real, made with ffmpeg
// from its test picture, since what matters is what an encoder writes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { check, requiredFiles, parse } from "../tools/idea.mjs";
import { compose } from "../compose.mjs";
import { COVER, coverProblem } from "../tools/cover.mjs";

const COVERS = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "covers");
const idea = (fields) => `---
spec: idea/0.6
id: ana/lamp
version: 0.1.0
title: Lamp
summary: Turns a lamp on.
author: Ana
license: CC0-1.0
level: sketch
origin: none
form: [cli]
topics: [home]
audience: [personal]
connects-to: []
secrets: []
${fields}---

## Pitch

A lamp.

## What it does

Turns it on.

## Decisions

- None.
`;
// files: { path in the idea: fixture name, or the file's text }
async function errorsOf(fields, files = {}) {
  const dir = mkdtempSync(join(tmpdir(), "cover-"));
  try {
    writeFileSync(join(dir, "IDEA.md"), idea(fields));
    for (const [path, from] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      if (/^[\w-]+\.\w+$/.test(from)) copyFileSync(join(COVERS, from), join(dir, path)); else writeFileSync(join(dir, path), from);
    }
    return await check(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const only = async (re, fields, files) => { const errors = await errorsOf(fields, files); assert.equal(errors.length, 1, errors.join("\n") || `no error, expected ${re}`); assert.match(errors[0], re); };
const VIDEO = "cover: files/c.mp4\ncover-still: files/c.png\n";
const video = (name) => ({ "files/c.mp4": name, "files/c.png": "still.png" });

test("an idea with a cover and a sentence passes, and its files always go out", async () => {
  assert.deepEqual(await errorsOf(`${VIDEO}card: Turns your lamp on.\n`, video("silent.mp4")), []);
  for (const f of ["still.png", "still.jpg", "still.webp"]) assert.deepEqual(await errorsOf(`cover: files/${f}\n`, { [`files/${f}`]: f }), [], f);
  assert.deepEqual([...requiredFiles(parse(idea(VIDEO)).meta, ["IDEA.md", "files/c.mp4", "files/c.png", "notes.txt"])], ["IDEA.md", "files/c.mp4", "files/c.png"]);
});

test("a video that is loud, or that Safari can't play, is refused", async () => {
  await only(/^cover: files\/c\.mp4 has a sound track/, VIDEO, video("sound.mp4"));
  await only(/colour format Safari can't play/, VIDEO, video("colour-444.mp4"));
  await only(/isn't H\.264/, VIDEO, video("hevc.mp4"));
  await only(/isn't a complete MP4/, VIDEO, { ...video("silent.mp4"), "files/c.mp4": "not a video" });
});

test("a video cut off while it was copied is refused, also when its description comes first", () => {
  const whole = readFileSync(join(COVERS, "silent.mp4")), box = (type) => { const at = whole.indexOf(type) - 4; return whole.subarray(at, at + whole.readUInt32BE(at)); };
  const start = Buffer.concat([box("ftyp"), box("moov")]);
  assert.equal(coverProblem("c.mp4", Buffer.concat([start, box("mdat")])), null);
  for (const cut of [start, Buffer.concat([start, box("mdat").subarray(0, 20)])]) assert.match(coverProblem("c.mp4", cut), /isn't a complete MP4/);
});

test("the prompt says a cover is nothing to build, unless it is also an example to match", () => {
  const prompt = (fields) => compose(idea(fields), { dir: COVERS, hash: "0", show: "" });
  assert.match(prompt("cover: files/c.png\n"), /\*\*Cover\*\*: `files\/c\.png`.*nothing to build/);
  assert.doesNotMatch(prompt("surfaces:\n  - page: screen — examples/c.png — The lamp\ncover: ./examples/c.png\n"), /nothing to build/);
});

test("HTML, SVG and moving pictures are never a cover, also under another name", async () => {
  await only(/c\.html can't be a cover/, "cover: files/c.html\n", { "files/c.html": "<script>alert(1)</script>" });
  await only(/c\.svg can't be a cover/, "cover: files/c.svg\n", { "files/c.svg": "<svg/>" });
  await only(/isn't the PNG picture its name says/, "cover: files/c.png\n", { "files/c.png": "<script>alert(1)</script>" });
  await only(/is a GIF.*MP4/, "cover: files/c.gif\n", { "files/c.gif": "GIF89a and more" });
  await only(/is an animated picture/, "cover: files/c.webp\n", { "files/c.webp": "moving.webp" });
  await only(/is an animated picture/, "cover: files/c.png\n", { "files/c.png": "moving.png" });
});

test("a video and its still picture belong together", async () => {
  await only(/needs a still picture.*cover-still: files\/c\.png/, "cover: files/c.mp4\n", { "files/c.mp4": "silent.mp4" });
  await only(/only goes with a video/, "cover: files/c.png\ncover-still: files/d.png\n", { "files/c.png": "still.png", "files/d.png": "still.png" });
  await only(/^cover-still: files\/d\.mp4 can't be the still/, "cover: files/c.mp4\ncover-still: files/d.mp4\n", { "files/c.mp4": "silent.mp4", "files/d.mp4": "silent.mp4" });
});

test("a cover that isn't there, or never goes out, is named", async () => {
  await only(/files\/c\.png is missing/, "cover: files/c.png\n");
  await only(/is outside the idea/, "cover: ../c.png\n");
  await only(/a\.work\/c\.png is never published/, "cover: a.work/c.png\n", { "a.work/c.png": "still.png" });
  await only(/cover needs one value/, "cover:\n");
});

test("the size and the sentence have a limit, counted as people count", async () => {
  assert.match(coverProblem("c.png", Buffer.alloc(COVER.bytes + 1)), /c\.png is 3\.1 MB, at most 3 MB/);
  assert.deepEqual(await errorsOf(`card: ${"💡".repeat(60)}\n`), []);
  await only(/cut off at " #"/, "card: Finds issue #12 fast\n");
  assert.deepEqual(await errorsOf("card: Finds issues.   # optional\n"), []);
  await only(/card is 61 characters, at most 60/, `card: ${"a".repeat(61)}\n`);
});
