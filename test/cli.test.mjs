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

test("services and secrets an idea leaves out are 'not declared', an empty list is 'none'", () => {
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
});
