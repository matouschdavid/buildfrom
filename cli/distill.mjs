// buildfrom distill: installs (or updates) the distill-idea skill for Claude Code, with the format
// next to it, and starts Claude Code on it in this project. Without Claude Code (or with --zip) it
// writes distill-idea.zip instead, to upload as a skill in the Claude app or Cowork.
import { readFileSync, writeFileSync, existsSync, readdirSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { homedir } from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { confirm, c, close } from "./ask.mjs";
import { zip } from "./zip.mjs";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "skills");
const BACKUPS = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "buildfrom", "skill-backups");

const filesOf = (dir, base = dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? filesOf(join(dir, d.name), base) : [relative(base, join(dir, d.name))])).sort();

// The skill as the package ships it: SKILL.md plus FORMAT.md.
function shipped() {
  const src = join(PKG, "skills", "distill-idea");
  const files = new Map(filesOf(src).map((f) => [f, readFileSync(join(src, f))]));
  files.set("FORMAT.md", readFileSync(join(PKG, "FORMAT.md")));
  return files;
}

export async function installSkill() {
  const want = shipped();
  const target = join(SKILLS, "distill-idea");
  const version = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8")).version;
  if (existsSync(target)) {
    const have = filesOf(target);
    const same = have.length === want.size && have.every((f) => want.get(f)?.equals(readFileSync(join(target, f))));
    if (same) { console.log(`${c.green("✔")} distill-idea skill is up to date ${c.dim(`(${target})`)}`); return target; }
    if (!(await confirm(`Your distill-idea skill differs from the one in buildfrom ${version}. Replace it? ${c.dim("(your copy is backed up)")}`, true))) {
      console.log(c.dim("  Keeping your copy."));
      return target;
    }
    const backup = join(BACKUPS, `distill-idea-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    mkdirSync(BACKUPS, { recursive: true });
    cpSync(target, backup, { recursive: true });
    console.log(c.dim(`  Backed up your copy to ${backup}`));
  }
  if (existsSync(target)) for (const f of filesOf(target)) if (!want.has(f)) rmSync(join(target, f));
  for (const [f, data] of want) { mkdirSync(dirname(join(target, f)), { recursive: true }); writeFileSync(join(target, f), data); }
  console.log(`${c.green("✔")} Installed the distill-idea skill ${version} ${c.dim(`(${target})`)}`);
  return target;
}

// The skill as a zip the Claude app takes: one folder, distill-idea/, holding SKILL.md and FORMAT.md.
export function writeSkillZip(dir = process.cwd()) {
  const file = join(dir, "distill-idea.zip");
  writeFileSync(file, zip([...shipped()].map(([f, data]) => ({ name: `distill-idea/${f.split("\\").join("/")}`, data }))));
  return file;
}

export async function distill({ start, zip: asZip } = {}) {
  const hasClaude = !asZip && spawnSync("claude", ["--version"], { stdio: "ignore" }).status === 0;
  if (!hasClaude) {
    close();
    const file = writeSkillZip();
    console.log(`${c.green("✔")} Saved the distill-idea skill as ${c.bold(file)}`);
    console.log(`\nIn the Claude app or Cowork: upload it as a skill (Settings, Skills), then ask Claude to turn your
project into an idea. That works for a code folder as well as for things that live in Claude:
an artifact, a skill, project instructions, scheduled tasks.`);
    if (!asZip) console.log(c.dim(`With Claude Code (https://claude.com/claude-code) instead: run buildfrom distill again in your project.`));
    return;
  }
  await installSkill();
  const go = start ?? (await confirm(`Start Claude Code here and distill ${c.bold(process.cwd().split("/").pop())}?`, true));
  close();
  if (!go) { console.log(`  Later, in your project:  claude "/distill-idea"`); return; }
  await new Promise((r) => spawn("claude", ["/distill-idea"], { stdio: "inherit" }).on("exit", r));
}
