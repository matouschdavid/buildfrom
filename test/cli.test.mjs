// What get and the command line say: the closest idea for a typo, and what an idea leaves undeclared.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closest } from "../cli/suggest.mjs";
import { needs } from "../cli/get.mjs";

test("a mistyped or bare idea name finds the idea, an unrelated word finds none", () => {
  const refs = ["matouschdavid/twig", "matouschdavid/watch-dashboard", "someone/castle"];
  assert.equal(closest("Twig", refs), "matouschdavid/twig");
  assert.equal(closest("matouschdavid/twgi", refs), "matouschdavid/twig");
  assert.equal(closest("nobody/castle", refs), "someone/castle");
  assert.equal(closest("nobody/nothing", refs), null);
  assert.equal(closest("deploy", ["get", "distill", "publish"]), null);
});

test("services, hardware and secrets an idea leaves out are 'not declared', an empty list is 'none'", () => {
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
  assert.match(left, /Hardware it needs:\s+not declared/);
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
