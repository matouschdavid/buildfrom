// buildfrom distill: installs (or updates) the distill-idea skill, with the format next to it, where
// coding agents look for skills: ~/.agents/skills, the Agent Skills convention most agents read, and
// ~/.claude/skills when Claude Code is here (it reads only its own). Then it offers to start the
// coding agent picked with --agent (default Claude Code) on it.
import { readFileSync, writeFileSync, existsSync, readdirSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { confirm, c, close } from "./ask.mjs";
import { AGENTS, agentOf, installed, commandLine, start as startAgent } from "./agents.mjs";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const claudeSkills = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "skills");
const agentsSkills = () => join(homedir(), ".agents", "skills");
const BACKUPS = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "buildfrom", "skill-backups");

const filesOf = (dir, base = dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? filesOf(join(dir, d.name), base) : [relative(base, join(dir, d.name))])).sort();

// The skill as the package ships it: its folder plus FORMAT.md.
function shipped() {
  const src = join(PKG, "skills", "distill-idea");
  const files = new Map(filesOf(src).map((f) => [f, readFileSync(join(src, f))]));
  files.set("FORMAT.md", readFileSync(join(PKG, "FORMAT.md")));
  return files;
}

export async function installSkill(skills) {
  const want = shipped();
  const target = join(skills, "distill-idea");
  const version = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8")).version;
  if (existsSync(target)) {
    const have = filesOf(target);
    const same = have.length === want.size && have.every((f) => want.get(f)?.equals(readFileSync(join(target, f))));
    if (same) { console.log(`${c.green("✔")} distill-idea skill is up to date ${c.dim(`(${target})`)}`); return target; }
    if (!(await confirm(`Your distill-idea skill differs from the one in buildfrom ${version}. Replace it? ${c.dim("(your copy is backed up)")}`, true))) {
      console.log(c.dim("  Keeping your copy."));
      return target;
    }
    const backup = join(BACKUPS, `distill-idea-${dirname(skills).split(/[\\/]/).pop().replace(/^\./, "")}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    mkdirSync(BACKUPS, { recursive: true });
    cpSync(target, backup, { recursive: true });
    console.log(c.dim(`  Backed up your copy to ${backup}`));
  }
  if (existsSync(target)) for (const f of filesOf(target)) if (!want.has(f)) rmSync(join(target, f));
  for (const [f, data] of want) { mkdirSync(dirname(join(target, f)), { recursive: true }); writeFileSync(join(target, f), data); }
  console.log(`${c.green("✔")} Installed the distill-idea skill ${version} ${c.dim(`(${target})`)}`);
  return target;
}

export async function distill({ start, hub, agent: id } = {}) {
  const agent = agentOf(id);
  const hasClaude = installed(AGENTS.claude);
  const places = [agentsSkills(), ...(hasClaude || existsSync(dirname(claudeSkills())) ? [claudeSkills()] : [])];
  for (const p of places) await installSkill(p);
  console.log(`\nIn your coding agent, in your project: ask it to distill the project into an idea (the distill-idea skill).`);
  console.log(c.dim(`An agent that looks for skills elsewhere: copy the folder there. Chat apps: ${hub ?? "https://buildfrom.dev"}/skill/distill-idea.zip`));
  console.log(c.dim(`Claude Code plugin (both skills and the buildfrom connector): claude plugin install buildfrom --marketplace matouschdavid/buildfrom`));
  const prompt = agent.skill("distill-idea");
  if (!installed(agent)) { close(); console.log(`  With ${agent.name}, in your project:  ${commandLine(agent, prompt)}`); return; }
  const go = start ?? (await confirm(`Start ${agent.name} here and distill ${c.bold(process.cwd().split(/[\\/]/).pop())}?`, true));
  close();
  if (!go) { console.log(`  Later, in your project:  ${commandLine(agent, prompt)}`); return; }
  await startAgent(agent, prompt);
}
