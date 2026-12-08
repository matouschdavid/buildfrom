// The distill skill as chat apps take it: the Claude app refuses a skill whose name or description
// is outside these limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("the skill's name and description fit what the Claude app accepts", () => {
  const md = readFileSync(join(ROOT, "skills", "distill-idea", "SKILL.md"), "utf8");
  const front = md.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
  const name = front.match(/^name: (.*)$/m)?.[1];
  const description = front.match(/^description: (.*)$/m)?.[1] ?? "";
  assert.match(name ?? "", /^[a-z0-9-]{1,64}$/);
  assert.ok(description.length > 0 && description.length <= 1024, `description is ${description.length} characters`);
});
