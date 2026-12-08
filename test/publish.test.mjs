// The privacy scan publish runs before anything leaves the machine. The end-to-end tests
// (login, publish, get against a real hub) live with the hub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { privacyFindings } from "../tools/publish.mjs";

test("the publish scan finds private strings", () => {
  const dir = mkdtempSync(join(tmpdir(), "scan-"));
  writeFileSync(join(dir, "IDEA.md"), "run /Users/someone/project\nmail ana@company.com or ana@example.com\nkey ghp_abcdefghijklmnop\n");
  const found = privacyFindings(dir, ["IDEA.md"]);
  assert.equal(found.length, 3, found.join("\n"));
  rmSync(dir, { recursive: true, force: true });
});
