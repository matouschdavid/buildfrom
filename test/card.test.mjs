// buildfrom card: what a choice writes into an idea, and what the page on the author's computer lets through.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { request } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { check, parse } from "../tools/idea.mjs";
import { load, choose } from "../cli/card.mjs";
import { serve } from "../cli/card-page.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFileSync(join(HERE, "fixtures", "covers", name));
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

A lamp.
card: this line is text, not a field.

## What it does

Turns it on.

## Decisions

- None.
`;
let top, dir, page;
const put = (path, data) => { const p = join(dir, path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };
const md = () => readFileSync(join(dir, "IDEA.md"), "utf8");
const files = () => (existsSync(join(dir, "files")) ? readdirSync(join(dir, "files")).sort() : []);
const SUGGESTIONS = { sentence: "Light, when you want it.", suggestions: [
  { name: "It glows", why: "The best moment.", file: "glow.mp4", still: "glow.png" },
  { name: "The switch", why: "Clear.", file: "switch.jpg" },
  { name: "No cover" }] };

beforeEach(() => {
  top = mkdtempSync(join(tmpdir(), "card-")); dir = join(top, "lamp");
  put("IDEA.md", IDEA);
  put("../lamp.work/card/card.json", JSON.stringify(SUGGESTIONS));
  for (const [to, from] of [["glow.mp4", "silent.mp4"], ["glow.png", "still.png"], ["switch.jpg", "still.jpg"]]) put(`../lamp.work/card/${to}`, fixture(from));
});
afterEach(() => { page?.end(); page = null; rmSync(top, { recursive: true, force: true }); });

// Requests as another program sends them: fetch doesn't let a test set Host or Origin.
const ask = (path, { method = "GET", headers = {}, body, base = page.url } = {}) => new Promise((done, fail) => {
  const url = new URL(path, base);
  const req = request({ host: "127.0.0.1", port: url.port, path: url.pathname + url.search, method, headers: { Host: url.host, ...headers } }, (res) => {
    const parts = []; res.on("data", (d) => parts.push(d)); res.on("end", () => { const data = Buffer.concat(parts); let json = null; try { json = JSON.parse(data); } catch {} done({ status: res.statusCode, headers: res.headers, data, json }); });
  });
  req.on("error", fail); req.end(body);
});
const origin = () => new URL(page.url).origin;
const post = (path, body, headers = { Origin: origin() }) => ask(path, { method: "POST", headers, body: JSON.stringify(body) });

test("a choice puts exactly that cover and sentence into the idea, and the next choice replaces them", async () => {
  choose(dir, load(dir), 1, "It costs $& and $1.");
  assert.deepEqual(files(), ["cover-still.png", "cover.mp4"]);
  assert.deepEqual(readFileSync(join(dir, "files/cover.mp4")), fixture("silent.mp4"));
  assert.equal(parse(md()).meta.card, "It costs $& and $1.");
  assert.deepEqual(await check(dir), []);

  choose(dir, load(dir), 2);
  assert.deepEqual(files(), ["cover.jpg"], "the video of the first choice is gone");
  assert.equal(parse(md()).meta["cover-still"], undefined);
  assert.deepEqual(await check(dir), []);

  choose(dir, load(dir), 3);
  assert.deepEqual(files(), []);
  assert.equal(md(), IDEA.replace("secrets: []\n", "secrets: []\ncard: It costs $& and $1.\n".replaceAll("$", "$$$$")), "only the card's line was added, and the sentence stays");
});

test("the author's own cover comes first, and another choice never overwrites or deletes it", async () => {
  put("files/cover.png", fixture("still.png"));
  put("../lamp.work/card/other.png", Buffer.concat([fixture("still.png"), Buffer.from("x")]));
  put("../lamp.work/card/card.json", JSON.stringify({ sentence: "New.", suggestions: [{ name: "Other", file: "other.png" }] }));
  put("IDEA.md", IDEA.replace("secrets: []\n", "secrets: []\ncover: files/cover.png\ncard: Mine.\n"));
  const from = load(dir);
  assert.deepEqual([from.items.map((i) => i.name), from.sentence, from.current], [["Your cover so far", "Other"], "Mine.", 0]);
  choose(dir, from, 2);
  assert.deepEqual(readFileSync(join(dir, "files/cover.png")), fixture("still.png"));
  assert.equal(parse(md()).meta.cover, "files/cover-2.png");
  assert.equal(load(dir).items[0].name, "Your cover so far", "it can still be taken back");
  choose(dir, load(dir), 1);
  assert.equal(parse(md()).meta.cover, "files/cover.png");
  assert.deepEqual(files(), ["cover.png"]);
});

test("a sentence that doesn't fit, or that the format would cut, changes nothing", () => {
  for (const [said, why] of [["x".repeat(61), /at most 60/], ["  ", /needs a sentence/], ["Opens issue #12", /can't/], ["[a, b]", /can't/]]) assert.throws(() => choose(dir, load(dir), 1, said), why);
  assert.equal(md(), IDEA);
  assert.deepEqual(files(), []);
});

test("a suggestion from outside the idea and its work folder isn't offered", () => {
  put("../secret.png", fixture("still.png"));
  put("../lamp.work/card/card.json", JSON.stringify({ suggestions: [{ name: "x", file: "../../secret.png" }] }));
  assert.throws(() => load(dir), /outside the idea/);
});

test("the page answers only its own address, its own host and itself", async () => {
  page = await serve(dir, { grace: 5e3 });
  const { port } = new URL(page.url), good = { number: 2, sentence: "Hi.", key: load(dir).key };
  assert.equal((await ask("")).status, 200);
  assert.deepEqual((await ask("file/2")).data, fixture("still.jpg"));
  for (const path of ["/", "/state", "/wrong-key/state", "/wrong-key/file/1"]) assert.equal((await ask(path)).status, 404, path);
  for (const host of ["evil.example", `evil.example:${port}`, `localhost:${port}`]) assert.equal((await ask("state", { headers: { Host: host } })).status, 404, host);
  for (const path of ["file/9", "file/../../IDEA.md", "file/%2e%2e%2fIDEA.md", "file/0"]) assert.equal((await ask(path)).status, 404, path);
  for (const headers of [{}, { Origin: "https://evil.example" }, { Origin: "null" }]) assert.equal((await post("choose", good, headers)).status, 403);
  assert.equal(md(), IDEA, "none of that wrote anything");
  assert.equal((await post("choose", { ...good, sentence: "x".repeat(61) })).status, 422);
  assert.equal((await post("choose", { ...good, key: "older list" })).status, 409);
  assert.equal(md(), IDEA);
  assert.equal((await post("choose", good)).status, 200);
  assert.equal(parse(md()).meta.card, "Hi.");
});

test("a video comes in the pieces Safari asks for", async () => {
  page = await serve(dir);
  const all = fixture("silent.mp4"), part = async (range) => ask("file/1", { headers: { Range: range } });
  const first = await part("bytes=0-1");
  assert.deepEqual([first.status, first.headers["content-range"], first.data.length], [206, `bytes 0-1/${all.length}`, 2]);
  assert.deepEqual((await part("bytes=-10")).data, all.subarray(-10));
  assert.equal((await part(`bytes=${all.length}-`)).status, 416);
});

const within = (promise, ms) => Promise.race([promise.then(() => true), new Promise((r) => setTimeout(r, ms, false))]);
test("the page ends after a choice, unless the author changes it, and when nothing happens", async () => {
  page = await serve(dir, { grace: 200 });
  const choice = { number: 2, sentence: "Hi.", key: load(dir).key };
  await post("choose", choice);
  assert.equal((await post("change", {})).status, 200);
  assert.equal(await within(page.ended, 400), false, "changing it keeps the page");
  const told = ask("next", { base: `${page.agent}/` });
  await post("choose", { ...choice, number: 3 });
  assert.deepEqual((await told).json, { chosen: true });
  assert.equal(await within(page.ended, 1000), true);
  await assert.rejects(ask("state"));

  page = await serve(dir, { idle: 200 });
  assert.equal(await within(page.ended, 1000), true);
});

test("what the author asks for reaches the agent once, also when it wasn't waiting", async () => {
  page = await serve(dir);
  assert.equal((await post("ask", { text: "a tree" })).json.heard, false);
  assert.deepEqual((await ask("next", { base: `${page.agent}/` })).json, { asked: "a tree", late: true });
  assert.equal((await ask("state")).json.wish, false, "fetched, so not told again");
  await post("ask", { text: "keys" });
  await post("ask", { text: "a map" });
  writeFileSync(join(`${dir}.work`, "card", "card.json"), readFileSync(join(`${dir}.work`, "card", "card.json"), "utf8").replace("The switch", "The keys"));
  await ask("look", { base: `${page.agent}/` });
  assert.equal((await ask("next", { base: `${page.agent}/` })).json.asked, "keys / a map", "new pictures may answer something else");
  const told = ask("next", { base: `${page.agent}/` });
  while (!(await ask("state")).json.waiting);
  assert.equal((await post("ask", { text: "the\nconsole" })).json.heard, true);
  assert.deepEqual((await told).json, { asked: "the console" });

  await post("ask", { text: "too late" });
  await post("choose", { number: 1, sentence: "Hi.", key: load(dir).key });
  await post("change", {});
  assert.equal((await ask("state")).json.wish, false, "a choice settles it");
});

test("without a browser the agent gets a numbered list, and a number does the same as the page", () => {
  const run = (...args) => spawnSync(process.execPath, [join(HERE, "..", "bin", "buildfrom.mjs"), "card", dir, ...args], { encoding: "utf8", env: { ...process.env, SSH_CONNECTION: "x" } });
  assert.match(run().stdout, /2\. The switch: Clear\.\n\s+.*switch\.jpg/);
  assert.equal(md(), IDEA);
  assert.match(run("--pick", "2", "--sentence", "Click.").stdout, /The switch \(files\/cover\.jpg\)\n\s+Sentence: Click\./);
  assert.equal(parse(md()).meta.cover, "files/cover.jpg");
  assert.match(run().stdout, /Sentence: Click\./, "running it again gives the choice");
  assert.notEqual(run("--pick", "9").status, 0);
});

test("while the author chooses again, the agent waits for the new choice, and a number given in the chat closes the page", async () => {
  choose(dir, load(dir), 2, "Old.");
  const bin = join(HERE, "..", "bin", "buildfrom.mjs"), { SSH_CONNECTION, SSH_TTY, ...rest } = process.env;
  const run = (...args) => { const p = spawn(process.execPath, [bin, "card", dir, ...args], { env: { ...rest, DISPLAY: ":0", BUILDFROM_NO_BROWSER: "1" } }); p.said = ""; p.stdout.on("data", (d) => { p.said += d; }); return p; };
  const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(ok()); };
  const first = run("--again");
  await until(() => /http:\S+/.test(first.said));
  first.kill(); // as an agent's time limit does
  const second = run();
  await until(() => /http:\S+/.test(second.said));
  assert.doesNotMatch(second.said, /Old\./);
  assert.equal(second.said.match(/http:\S+/)[0], first.said.match(/http:\S+/)[0], "the same page");
  const url = second.said.match(/http:\S+/)[0], third = run("--pick", "1", "--sentence", "New.");
  await until(() => third.exitCode !== null && second.exitCode !== null);
  assert.match(second.said, /Sentence: New\./);
  await assert.rejects(fetch(url));
});

const other = Buffer.concat([fixture("still.png"), Buffer.from("x")]);
test("a cover from an earlier choice is the author's once new suggestions come, and stays", () => {
  choose(dir, load(dir), 1);
  put("../lamp.work/card/new.mp4", Buffer.concat([fixture("silent.mp4"), Buffer.from([0, 0, 0, 8]), Buffer.from("free")]));
  put("../lamp.work/card/card.json", JSON.stringify({ suggestions: [{ name: "New", file: "new.mp4", still: "glow.png" }] }));
  choose(dir, load(dir), 2);
  assert.deepEqual(readFileSync(join(dir, "files/cover.mp4")), fixture("silent.mp4"));
  assert.equal(load(dir).items[0].name, "Your cover so far");
});

test("the author's picture is offered next to a video that starts with it", () => {
  put("files/cover.png", fixture("still.png"));
  put("IDEA.md", IDEA.replace("secrets: []\n", "secrets: []\ncover: files/cover.png\n"));
  const from = load(dir);
  assert.deepEqual([from.items[0].name, from.current], ["Your cover so far", 0]);
});

test("reopened, the page starts from what the idea has, also without a cover", () => {
  put("IDEA.md", IDEA.replace("secrets: []\n", "secrets: []\ncover:\n"));
  choose(dir, load(dir), 3);
  assert.equal(load(dir).current, 2);
});

test("a choice counts even when the agent adds a picture after it", () => {
  choose(dir, load(dir), 2, "Click.");
  put("../lamp.work/card/other.png", other);
  put("../lamp.work/card/card.json", JSON.stringify({ ...SUGGESTIONS, suggestions: [...SUGGESTIONS.suggestions, { name: "Asked for", file: "other.png" }] }));
  const { stdout } = spawnSync(process.execPath, [join(HERE, "..", "bin", "buildfrom.mjs"), "card", dir], { encoding: "utf8", env: { ...process.env, SSH_CONNECTION: "x" } });
  assert.match(stdout, /Sentence: Click\.[\s\S]*suggestions changed after that/);
});

test("the command knows when the author closed the tab", async () => {
  page = await serve(dir);
  const opened = async () => (await ask("look", { base: `${page.agent}/` })).json.opened;
  assert.equal(await opened(), false);
  await ask(""); assert.equal(await opened(), true);
  await post("left", {}); assert.equal(await opened(), false);
});
