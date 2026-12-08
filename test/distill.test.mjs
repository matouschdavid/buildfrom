// distill --zip: the skill as a zip the Claude app accepts as an upload.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("distill --zip saves the skill as one distill-idea folder that a standard unzip reads", () => {
  const dir = mkdtempSync(join(tmpdir(), "distill-"));
  try {
    const r = spawnSync(process.execPath, [join(ROOT, "bin", "buildfrom.mjs"), "distill", "--zip"], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const file = join(dir, "distill-idea.zip");
    assert.ok(existsSync(file), r.stdout);
    const list = spawnSync("unzip", ["-Z1", file], { encoding: "utf8" });
    assert.equal(list.status, 0, list.stderr);
    assert.deepEqual(list.stdout.trim().split("\n").sort(), ["distill-idea/FORMAT.md", "distill-idea/SKILL.md"]);
    const test = spawnSync("unzip", ["-t", file], { encoding: "utf8" });
    assert.equal(test.status, 0, test.stdout);
    const skill = spawnSync("unzip", ["-p", file, "distill-idea/SKILL.md"]).stdout;
    assert.deepEqual(skill, readFileSync(join(ROOT, "skills", "distill-idea", "SKILL.md")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the skill's name and description fit what the Claude app accepts", () => {
  const md = readFileSync(join(ROOT, "skills", "distill-idea", "SKILL.md"), "utf8");
  const front = md.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
  const name = front.match(/^name: (.*)$/m)?.[1];
  const description = front.match(/^description: (.*)$/m)?.[1] ?? "";
  assert.match(name ?? "", /^[a-z0-9-]{1,64}$/);
  assert.ok(description.length > 0 && description.length <= 1024, `description is ${description.length} characters`);
});
