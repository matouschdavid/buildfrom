// The distill-idea skill: where buildfrom distill installs it, and what chat apps accept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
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

// Le Chat's free app read the first 32,793 characters of a page and dropped the rest (December 2026).
test("a chat app can read each of the skill's files whole", () => {
  for (const [f, data] of Object.entries(shipped())) assert.ok(data.toString("utf8").length < 30_000, `${f} is ${data.toString("utf8").length} characters`);
});

// distill run in a fresh home folder, without Claude Code on the PATH.
function distillIn(home) {
  const env = { HOME: home, USERPROFILE: home, PATH: "/usr/bin:/bin", XDG_CONFIG_HOME: join(home, ".config") };
  return spawnSync(process.execPath, [join(ROOT, "bin", "buildfrom.mjs"), "distill", "--no-start"], { env, encoding: "utf8" });
}
const shipped = () => ({ "SKILL.md": readFileSync(join(ROOT, "skills", "distill-idea", "SKILL.md")), "PARTS.md": readFileSync(join(ROOT, "skills", "distill-idea", "PARTS.md")), "CARD.md": readFileSync(join(ROOT, "skills", "distill-idea", "CARD.md")), "FORMAT.md": readFileSync(join(ROOT, "FORMAT.md")) });

test("distill installs the skill where most agents look, and for Claude Code only where it's set up", () => {
  const home = mkdtempSync(join(tmpdir(), "home-"));
  try {
    let r = distillIn(home);
    assert.equal(r.status, 0, r.stderr);
    for (const [f, data] of Object.entries(shipped())) assert.deepEqual(readFileSync(join(home, ".agents", "skills", "distill-idea", f)), data, f);
    assert.ok(!existsSync(join(home, ".claude")), "no Claude Code folder made where there was none");

    mkdirSync(join(home, ".claude"));
    r = distillIn(home);
    assert.equal(r.status, 0, r.stderr);
    for (const [f, data] of Object.entries(shipped())) assert.deepEqual(readFileSync(join(home, ".claude", "skills", "distill-idea", f)), data, f);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("distill tells a Codex user a command the shell passes on unchanged", () => {
  const home = mkdtempSync(join(tmpdir(), "home-"));
  try {
    const env = { HOME: home, USERPROFILE: home, PATH: "/usr/bin:/bin", XDG_CONFIG_HOME: join(home, ".config") };
    const r = spawnSync(process.execPath, [join(ROOT, "bin", "buildfrom.mjs"), "distill", "--agent", "codex", "--no-start"], { env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    // In double quotes the shell would turn $distill-idea into -idea.
    assert.match(r.stdout, /codex '\$distill-idea'/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});
