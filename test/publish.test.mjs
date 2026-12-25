// What check and publish say before anything leaves the machine. The end-to-end tests
// (login, publish, get against a real hub) live with the hub.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { privacyFindings } from "../tools/publish.mjs";

const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "buildfrom.mjs");
const IDEA = `---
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
---

## Pitch

A lamp, see extra.txt.

## What it does

Turns it on.

## Decisions

- None.
`;
let top, dir, server, hub, published = null, used;
const write = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
const run = (...args) => new Promise((done) => {
  const p = spawn(process.execPath, [BIN, ...args, "--hub", hub], { cwd: top, stdio: ["ignore", "pipe", "pipe"] });
  let out = "", err = "";
  p.stdout.on("data", (d) => { out += d; });
  p.stderr.on("data", (d) => { err += d; });
  p.on("exit", (code) => done({ code, out, err }));
});

before(async () => {
  server = createServer((_, res) => { res.statusCode = published ? 200 : 404; res.end(JSON.stringify(published ? [{ version: published, highest_used: used }] : { highest_used: used })); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  hub = `http://127.0.0.1:${server.address().port}`;
  top = mkdtempSync(join(tmpdir(), "ideas-"));
  dir = join(top, "lamp");
  write("IDEA.md", IDEA);
  write("extra.txt", "more\n");
  write("loose.txt", "x\n");
  write("distill-notes.md", "from /Users/ana/lamp\n");
  write(".env", "x\n");
  write("round.work/run.log", "x\n");
  write("../lamp.work/IDEA.md", IDEA);
  write("rebuilds/1/report.md", "Rebuilt.\n");
});
after(() => { server.close(); rmSync(top, { recursive: true, force: true }); });

test("the publish scan finds private strings", () => {
  const scan = mkdtempSync(join(tmpdir(), "scan-"));
  writeFileSync(join(scan, "IDEA.md"), "run /Users/someone/project\nmail ana@company.com or ana@example.com\nGET /users/42\nkey ghp_abcdefghijklmnop\n");
  const found = privacyFindings(scan, ["IDEA.md"]);
  assert.equal(found.length, 3, found.join("\n"));
  rmSync(scan, { recursive: true, force: true });
});

test("the publish scan reads every text file, whatever its name", () => {
  const scan = mkdtempSync(join(tmpdir(), "scan-"));
  const put = (path, data) => { mkdirSync(dirname(join(scan, path)), { recursive: true }); writeFileSync(join(scan, path), data); return path; };
  const found = (path, data) => privacyFindings(scan, [put(path, data)]).map((f) => f.slice(path.length + 1));
  const leak = "first\nin /Users/ana/lamp\n";
  const hit = ["2: a path on someone's machine (/Users/ana)"];
  for (const path of ["examples/license-page.html", "licenses/notes.md", "examples/profile.md", "examples/lamp.conf", "examples/list.txt:2", "LICENSE", "files/OFL.txt", "files/assets/VT323-OFL.txt"])
    assert.deepEqual(found(path, leak), hit, path);
  assert.deepEqual(found("examples/lamp", `\0\0${leak}`), hit, "a compiled program");
  assert.deepEqual(found("examples/lamp.reg", Buffer.from(`\ufeff${leak}`, "utf16le")), hit, "UTF-16, little-endian");
  assert.deepEqual(found("examples/lamp.ps1", Buffer.from(`\ufeff${leak}`, "utf16le").swap16()), hit, "UTF-16, big-endian");
  for (const path of ["LICENSE", "COPYING.md", "files/assets/OFL.txt", "files/assets/VT323-OFL.txt", "files/assets/Lamp_OFL.txt", "files/assets/Inter-LICENSE.txt"])
    assert.deepEqual(found(path, "Copyright 2026 Ana Lopez <ana@company.com>\n"), [], path);
  for (const path of ["examples/license-page.html", "examples/license.json", "examples/lamp-license.html", "examples/license/notes.txt"])
    assert.equal(found(path, "ana@company.com\n").length, 1, path);
  assert.deepEqual(found("examples/lamp.png", `\x89PNG\0\0${leak}`), [], "binary");
  rmSync(scan, { recursive: true, force: true });
});

test("the publish scan stays fast on a long line of data", () => {
  const scan = mkdtempSync(join(tmpdir(), "scan-"));
  writeFileSync(join(scan, "data.bin64"), `${"a1".repeat(1_000_000)} ana@company.com`);
  const start = performance.now();
  assert.equal(privacyFindings(scan, ["data.bin64"]).length, 1);
  assert.ok(performance.now() - start < 5000);
  rmSync(scan, { recursive: true, force: true });
});

test("a dry run lists what goes out and what is left out, with why", async () => {
  const { code, out, err } = await run("publish", "--dry-run"); // finds lamp/, not the copy in lamp.work/
  assert.equal(code, 0, err + out);
  const [, goes, left, priv] = out.match(/Goes out:\n([\s\S]*?)\n\n\s*Left out:\n([\s\S]*?)\n\n\s*Possibly private:(.*)\n/) ?? assert.fail(out);
  assert.deepEqual(goes.split("\n").map((l) => l.trim()), ["IDEA.md", "extra.txt", "rebuilds/1/report.md"]);
  assert.deepEqual(left.split("\n").map((l) => l.trim()), [".env (hidden file)", "distill-notes.md (the distiller's private notes)", "round.work/ (work files)", "../lamp.work/ (work files)", "loose.txt (not mentioned in IDEA.md)"]);
  assert.equal(priv.trim(), "nothing");
});

test("check and publish name every local path in the files that go out", async () => {
  write("rebuilds/1/report.md", "Rebuilt.\nin /Users/ana/lamp\nin /home/ana/lamp\n");
  write("rebuilds/1/score.jsonl", `${JSON.stringify({ log: "built in\nC:\\Users\\ana\\lamp" })}\n`);
  const where = ["rebuilds/1/report.md:2", "rebuilds/1/report.md:3", "rebuilds/1/score.jsonl:1"];
  const checked = await run("check", dir);
  assert.equal(checked.code, 0, "a warning, not an error");
  assert.deepEqual([...checked.out.matchAll(/^warning: (\S+:\d+): a path/gm)].map((m) => m[1]), where, checked.out);

  const dry = await run("publish", dir, "--dry-run");
  assert.equal(dry.code, 1, "a possibly private file fails the dry run");
  assert.match(dry.out, /Dry run: nothing published/, "after everything else was checked");
  assert.match(dry.out, /Goes out:\n[\s\S]*Left out:\n/, "the lists come before the stop");
  for (const w of where) assert.ok(dry.out.split("Possibly private:")[1]?.includes(w), `${w}:\n${dry.out}`);
});

test("a possibly private file with a colon in its path stops the publish under its real name", async () => {
  const path = "examples/a:b.txt";
  write("IDEA.md", IDEA.replace("connects-to: []", `surfaces:\n  - list: command — ${path} — the lamps\nconnects-to: []`));
  write(path, "from /Users/ana/lamp\n");
  const { code, out, err } = await run("publish", dir, "--dry-run");
  write("IDEA.md", IDEA);
  rmSync(join(dir, "examples"), { recursive: true });
  assert.equal(code, 1, err + out);
  assert.match(err, /Possibly private, fix before publishing: .*examples\/a:b\.txt/);
});

test("a dry run of a version that is already published says so and leaves IDEA.md alone", async () => {
  published = "0.1.0";
  write("rebuilds/1/report.md", "Rebuilt.\n");
  write("rebuilds/1/score.jsonl", "{}\n");
  const before = readFileSync(join(dir, "IDEA.md"), "utf8");
  const { code, out, err } = await run("publish", dir, "--dry-run");
  published = null;
  assert.equal(code, 0, err + out);
  assert.match(out, /ana\/lamp@0\.1\.0 is already published; publishing would ask for a newer version/);
  assert.equal(readFileSync(join(dir, "IDEA.md"), "utf8"), before);
});

test("publish asks for a number above one that was taken down, with or without a version left", async () => {
  const was = readFileSync(join(dir, "IDEA.md"), "utf8");
  try {
    write("IDEA.md", was.replace(/^version: .*$/m, "version: 1.0.1"));
    used = "1.0.1";
    for (published of ["1.0.0", null]) assert.match((await run("publish", dir, "--dry-run")).out, /@1\.0\.1 was taken down.* newer one than 1\.0\.1/, `published: ${published}`);
    write("IDEA.md", was.replace(/^version: .*$/m, "version: 1.0.2"));
    assert.doesNotMatch((await run("publish", dir, "--dry-run")).out, /taken down/);
  } finally { published = null; used = undefined; write("IDEA.md", was); }
});
