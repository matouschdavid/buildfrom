// What get and the command line say: the closest idea for a typo, and what an idea leaves undeclared.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { closest } from "../cli/suggest.mjs";
import { get, needs } from "../cli/get.mjs";

test("a mistyped or bare idea name finds the idea, an unrelated word finds none", () => {
  const refs = ["matouschdavid/twig", "matouschdavid/watch-dashboard", "someone/castle"];
  assert.equal(closest("Twig", refs), "matouschdavid/twig");
  assert.equal(closest("matouschdavid/twgi", refs), "matouschdavid/twig");
  assert.equal(closest("nobody/castle", refs), "someone/castle");
  assert.equal(closest("nobody/nothing", refs), null);
  assert.equal(closest("deploy", ["get", "distill", "publish"]), null);
});

test("services and secrets an idea leaves out are 'not declared', hardware left out is 'none'", () => {
  const out = (meta) => needs(meta).join("\n");
  const left = out({});
  assert.match(left, /Services it needs:\s+not declared/);
  assert.match(left, /Secrets it will use:\s+not declared/);
  assert.doesNotMatch(left, /asks before/);
  const none = out({ "connects-to": [], secrets: [], actions: [] });
  assert.match(none, /Services it needs:\s+none/);
  assert.match(none, /Secrets it will use:\s+none/);
  assert.doesNotMatch(none, /asks before/);
  assert.match(out({ secrets: [{ key: "API_KEY", value: "read-only key" }] }), /API_KEY: read-only key[\s\S]*asks before/);
  assert.match(left, /Hardware it needs:\s+none/);
  assert.match(out({ hardware: [] }), /Hardware it needs:\s+none/);
  // optional hardware shows only when the user picked its option
  const meta = { hardware: [{ key: "sensor", value: "an OPS243-A USB radar" }, { key: "camera", value: "a USB webcam [option: snapshots]" }] };
  const without = needs(meta, (x) => !/\[option:/.test(x.value)).join("\n");
  assert.match(without, /sensor: an OPS243-A USB radar/);
  assert.doesNotMatch(without, /webcam/);
});

test("a part's Author-verified label names the core it was rebuilt on", async () => {
  const { authorVerified } = await import("../cli/get.mjs");
  assert.equal(authorVerified("0.2.0, 2026-12-13, sketch, acceptance 4/5, 1 rebuild, on ana/base@0.1.0", "0.2.0"),
    "Author-verified: a fresh agent rebuilt it on ana/base@0.1.0, 4/5");
  assert.equal(authorVerified("0.1.0, 2026-12-13, whole, acceptance 3/3, 1 rebuild", "0.2.0"), "Author-verified: a fresh agent rebuilt it, 3/3 (at 0.1.0)");
});

test("get says why an idea is gone, and puts any other unexpected answer in one line", async () => {
  const answers = {
    gone: [404, '{"error":"ana/gone was taken down by its author on 2026-12-25","taken_down":"2026-12-25"}'],
    gone410: [410, '{"error":"ana/gone410 was taken down by its author on 2026-12-25"}'],
    unknown: [404, '{"error":"no such idea"}'],
    page410: [410, "<!doctype html>"],
    broken: [500, "Internal Server Error"],
    other: [200, '{"hello":"not a list"}'],
  };
  const server = createServer((req, res) => {
    const [status, body] = answers[req.url.split("/").pop()] ?? [200, '{"not":"a list"}']; // /api/ideas, for the suggestions
    res.statusCode = status; res.end(body);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const hub = `http://127.0.0.1:${server.address().port}`;
  const said = (name) => get(hub, `ana/${name}`, { start: false }).then(() => assert.fail("no error"), (e) => { assert.equal(e.constructor.name, "HubError", e.stack); return e.message; });
  try {
    assert.equal(await said("gone"), "ana/gone was taken down by its author on 2026-12-25.");
    assert.equal(await said("gone410"), "ana/gone410 was taken down by its author on 2026-12-25.");
    for (const name of ["unknown", "page410"]) assert.match(await said(name), new RegExp(`^There's no idea ana/${name} on .*\\nSearch:`));
    assert.match(await said("broken"), /^Couldn't get ana\/broken from .* \(500\)\. Try again/);
    assert.match(await said("other"), /^Couldn't get ana\/other/);
  } finally { server.close(); }
});
