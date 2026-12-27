// buildfrom cover, with the browser on this computer. Without one these are skipped (CI has Chrome).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { coverProblem } from "../tools/cover.mjs";
import { cover } from "../cli/cover.mjs";
import { drawn } from "../cli/drawn.mjs";
import { findBrowser, withBrowser } from "../cli/browser.mjs";

const skip = findBrowser() ? false : "no Chrome or Edge here", quiet = console.log;
let dir;
before(() => { dir = mkdtempSync(join(tmpdir(), "make-cover-")); console.log = () => {}; });
after(() => { console.log = quiet; rmSync(dir, { recursive: true, force: true }); });
const out = (name) => join(dir, name), size = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];

test("a drawn picture passes the cover's rules, with the square a narrow card shows", { skip }, async () => {
  await cover("big", ["71.6", "km/h"], { out: out("big.png") });
  const png = readFileSync(out("big.png"));
  assert.equal(coverProblem("big.png", png), null);
  assert.deepEqual([size(png), size(readFileSync(out("big.square.png")))], [[2400, 1260], [381, 381]]);
});

const serving = async (answer, work) => {
  const server = createServer(answer);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try { return await work(`http://127.0.0.1:${server.address().port}/`); } finally { server.close(); server.closeAllConnections(); }
};
// Some builds of Chromium can't encode H.264.
const film = (what) => async (t) => { try { await what(t); } catch (e) { if (/can't write MP4/.test(e.message)) return t.skip(e.message); throw e; } };

test("a video is silent H.264 every browser plays, and one too short for its drawing is refused", { skip }, film(async () => {
  await cover("tree", ["Café", "Kitchen: Oven", "Menu"], { out: out("tree.mp4"), seconds: "3" });
  assert.equal(coverProblem("tree.mp4", readFileSync(out("tree.mp4"))), null);
  assert.equal(coverProblem("tree.png", readFileSync(out("tree.still.png")), { still: true }), null);
  await assert.rejects(cover("lines", ["a", "b", "c", "d", "e", "f"], { out: out("short.mp4"), seconds: "2" }), /--seconds takes 5 to/);
}));

test("a page with its own security rules, a question and a slow script still becomes a whole video", { skip }, film(async () => {
  writeFileSync(out("slow.js"), 'confirm("Sure?"); await new Promise((r) => setTimeout(r, 2200)); document.body.textContent = "Done";');
  const said = [], was = console.log; console.log = (l) => said.push(l);
  try {
    await serving((_, res) => { res.setHeader("Content-Security-Policy", "default-src 'self'"); res.setHeader("Content-Type", "text/html"); res.end("<body>Start"); },
      (url) => cover("page", [url], { out: out("app.mp4"), run: out("slow.js"), seconds: "1", size: "400x300" }));
  } finally { console.log = was; }
  assert.equal(coverProblem("app.mp4", readFileSync(out("app.mp4"))), null);
  assert.match(said.join(), /\([34] seconds\)/, "as long as the script, not the second asked for");
}));

test("pictures it is made from are never replaced", async () => {
  writeFileSync(out("1.square.png"), "mine");
  await assert.rejects(cover("frames", [out("1.square.png")], { out: out("1.mp4") }), /would replace/);
  assert.equal(readFileSync(out("1.square.png"), "utf8"), "mine");
});

test("every word of a tree stays inside its box, also wide ones", { skip }, async () => {
  const { html } = drawn("tree", ["カフェを開店する", "MAMMOTH: WWWWWW, MMM", "WORKSHOP"]);
  const out = await withBrowser(({ evaluate }) => evaluate(`document.open(); document.write(${JSON.stringify(html)}); document.close();
    [...document.querySelectorAll("g")].filter((g) => { const [r, t] = [...g.children].map((e) => e.getBoundingClientRect()); return t.left < r.left || t.right > r.right; }).map((g) => g.textContent)`));
  assert.deepEqual(out, []);
});

test("a browser that dies ends the command with a reason", { skip }, async () => {
  await assert.rejects(withBrowser(async ({ send }) => { await send("Browser.close"); await new Promise((r) => setTimeout(r, 500)); await send("Page.enable"); }), /browser stopped/);
});

test("words can't become part of the page", () => {
  const words = "<img src=x onerror=alert(1)>";
  for (const [kind, texts] of [["name", [words]], ["big", ["1", words]], ["keys", [words]], ["lines", [words]], ["tree", [words, `${words}: ${words}`]]]) assert.doesNotMatch(drawn(kind, texts).html, /<img/, kind);
});

test("only this computer opens in the browser, and pages there reach nothing else", { skip }, async () => {
  for (const url of ["https://example.com/", "http://127.0.0.1.example.com/", "file.html", "file:///etc/hosts"]) await assert.rejects(cover("page", [url], { out: out("x.png") }), /isn't/);
  const asked = [], server = createServer((req, res) => { asked.push(req.headers.host); res.setHeader("Access-Control-Allow-Origin", "*"); res.end("ok"); });
  await new Promise((done) => server.listen(0, done));
  const { port } = server.address(), lan = Object.values(networkInterfaces()).flat().find((i) => i.family === "IPv4" && !i.internal)?.address;
  const reach = (host) => `fetch("http://${host}:${port}/").then(() => true, () => false)`;
  const got = await withBrowser(async ({ evaluate, send }) => {
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 500));
    return [await evaluate(reach("127.0.0.1")), lan ? await evaluate(reach(lan)) : false];
  });
  server.close(); server.closeAllConnections();
  assert.deepEqual(got, [true, false]);
  assert.ok(asked.every((h) => h.startsWith("127.0.0.1")), asked.join());
});

test("the browser's profile is gone afterwards, also when the page fails", { skip }, async () => {
  const profiles = () => readdirSync(tmpdir()).filter((f) => f.startsWith("buildfrom-browser-")).length, had = profiles();
  writeFileSync(out("page.html"), "<p>Hi</p>"); writeFileSync(out("bad.js"), "throw new Error('no button')");
  await assert.rejects(cover("page", [out("page.html")], { out: out("bad.png"), run: out("bad.js") }), /no button/);
  assert.equal(profiles(), had);
  assert.equal(existsSync(out("bad.png")), false);
});
