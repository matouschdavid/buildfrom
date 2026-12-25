// buildfrom get on a part idea (extends: author/core@version): it brings the core version the part
// names (or its later patch, once that version is gone), unless the project already has a build of it. Against a fake hub serving ana/base in two
// versions and ana/addon, a part of base 0.1.0.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { get } from "../cli/get.mjs";
import { hashOf } from "../compose.mjs";

const idea = (name, version, extra = "") => `---
spec: idea/0.6
id: ana/${name}
version: ${version}
title: ${name}
summary: ${name} ${version}.
author: Ana
license: CC0-1.0
level: sketch
origin: none
${extra}---

## Pitch

A note.
`;
const IDEAS = { base: { "0.2.0": idea("base", "0.2.0"), "0.1.10": idea("base", "0.1.10"), "0.1.9": idea("base", "0.1.9"), "0.1.0": idea("base", "0.1.0") }, addon: { "0.1.0": idea("addon", "0.1.0", "extends: [ana/base@0.1.0]\n") } };

// The hub's bundles are stored zips of <name>-<version>/...
function zip(files) {
  const parts = [];
  for (const [name, data] of files) {
    const n = Buffer.from(name), d = Buffer.from(data), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    parts.push(h, n, d);
  }
  return Buffer.concat(parts);
}
const hashOfIdea = (md) => { const d = mkdtempSync(join(tmpdir(), "idea-")); writeFileSync(join(d, "IDEA.md"), md); try { return hashOf(d); } finally { rmSync(d, { recursive: true, force: true }); } };

let server, hub, work;
before(async () => {
  server = createServer((req, res) => {
    const api = req.url.match(/^\/api\/ideas\/ana\/(\w+)$/), bundle = req.url.match(/^\/ana\/(\w+)\/v\/([\d.]+)\/bundle\.zip$/);
    if (api && IDEAS[api[1]]) return res.end(JSON.stringify(Object.entries(IDEAS[api[1]]).map(([version, md]) => ({ id: `ana/${api[1]}`, version, hash: hashOfIdea(md) }))));
    if (bundle && IDEAS[bundle[1]]?.[bundle[2]]) return res.end(zip([[`${bundle[1]}-${bundle[2]}/IDEA.md`, IDEAS[bundle[1]][bundle[2]]]]));
    res.statusCode = 404; res.end("{}");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  hub = `http://127.0.0.1:${server.address().port}`;
  work = mkdtempSync(join(tmpdir(), "parts-"));
});
after(() => { server.close(); rmSync(work, { recursive: true, force: true }); });

const quiet = async (f) => { const log = console.log; console.log = () => {}; try { return await f(); } finally { console.log = log; } };
const prompt = (dir) => readFileSync(join(dir, "buildfrom", "addon", "PROMPT.md"), "utf8");

test("a part built into a new project brings the core version it extends, and the agent builds that first", async () => {
  const dir = join(work, "new");
  await quiet(() => get(hub, "ana/addon", { dir, start: false }));
  // The part names base 0.1.0; the hub's newest is 0.2.0.
  assert.match(readFileSync(join(dir, "buildfrom", "base", "IDEA.md"), "utf8"), /^version: 0\.1\.0$/m);
  assert.match(prompt(dir), /ana\/base@0\.1\.0` came with this idea: `buildfrom\/base\/PROMPT\.md`/);
});

test("a project that already has a build of the core doesn't get it again", async () => {
  const withLock = join(work, "lock");
  mkdirSync(join(withLock, "buildfrom", "base"), { recursive: true });
  writeFileSync(join(withLock, "buildfrom", "base", "buildfrom.json"), JSON.stringify({ ref: "ana/base@0.1.0#abc" }));
  const withIdeaLock = join(work, "idea-lock");
  mkdirSync(withIdeaLock);
  writeFileSync(join(withIdeaLock, "idea.lock"), "ana/other@1.0.0#1\nana/base@0.2.0#def\n");

  for (const dir of [withLock, withIdeaLock]) await quiet(() => get(hub, "ana/addon", { dir, start: false }));
  assert.ok(!existsSync(join(withLock, "buildfrom", "base", "IDEA.md")));
  assert.match(prompt(withLock), /already has a build of `ana\/base@0\.1\.0`/);
  assert.ok(!existsSync(join(withIdeaLock, "buildfrom", "base")));
  assert.match(prompt(withIdeaLock), /`ana\/base@0\.2\.0`, another version than this idea extends/);
});

test("a core version that's gone is replaced by its newest later patch, and the agent is told", async () => {
  const exact = IDEAS.base["0.1.0"], dir = join(work, "gone");
  delete IDEAS.base["0.1.0"];
  try {
    await quiet(() => get(hub, "ana/addon", { dir, start: false }));
    assert.match(readFileSync(join(dir, "buildfrom", "base", "IDEA.md"), "utf8"), /^version: 0\.1\.10$/m);
    assert.match(prompt(dir), /`ana\/base@0\.1\.10` came with this idea: .* later patch of `ana\/base@0\.1\.0`/);
    // Asked for by name, a version is exact.
    await assert.rejects(get(hub, "ana/base@0.1.0", { dir: join(work, "exact"), start: false }), /has no version 0\.1\.0/);
  } finally { IDEAS.base["0.1.0"] = exact; }
});

test("a part installs without its core when that was taken down, and the agent asks for a build of it", async () => {
  const base = IDEAS.base, dir = join(work, "no-core");
  delete IDEAS.base;
  try {
    await quiet(() => get(hub, "ana/addon", { dir, start: false }));
    assert.ok(!existsSync(join(dir, "buildfrom", "base")));
    assert.match(prompt(dir), /`ana\/base@0\.1\.0` isn't published any more.*existing build.*If there is none, stop/);
    // Asked to get it anyway, a project that has a build of it uses that one.
    const has = join(work, "has-core");
    mkdirSync(has);
    writeFileSync(join(has, "idea.lock"), "ana/base@0.1.0#abc\n");
    await quiet(() => get(hub, "ana/addon", { dir: has, start: false, core: "get" }));
    assert.match(prompt(has), /already has a build of `ana\/base@0\.1\.0`/);
  } finally { IDEAS.base = base; }
});
