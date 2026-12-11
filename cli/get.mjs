// buildfrom <author/name[@version]>: asks what the idea asks (params, options, new project or
// this one), shows its secrets and outside actions, writes the idea and a PROMPT.md carrying the
// answers, and offers to start the coding agent (--agent, default Claude Code) on it.
import { mkdirSync, writeFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, resolve, basename, relative, isAbsolute, dirname } from "node:path";
import { parse } from "../tools/idea.mjs";
import { compose, hashOf } from "../compose.mjs";
import { api, HubError } from "./hub.mjs";
import { unzip } from "./unzip.mjs";
import { text, confirm, choose, c, close } from "./ask.mjs";
import { agentOf, installed, commandLine, start as startAgent } from "./agents.mjs";
import { example, didYouMean } from "./suggest.mjs";

const REF = /^([a-z0-9][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*)(?:@(\d+\.\d+\.\d+))?$/;
const defaultOn = (description) => /default[:\s]+(yes|on)\b/i.test(description);

// What the idea says it needs from outside the project. A list the idea leaves out is "not
// declared", which isn't the same as "none" ([]).
export function needs(meta, picked = () => true) {
  const section = (label, list, show) => {
    const lines = [`  ${label.padEnd(22)}${!list ? "not declared" : list.length ? "" : "none"}`];
    for (const x of list ?? []) lines.push(`    - ${show(x)}`);
    return lines;
  };
  const services = meta["connects-to"], secrets = meta.secrets?.filter(picked), actions = meta.actions?.filter(picked);
  return [
    ...section("Services it needs:", services, (s) => s),
    ...section("Secrets it will use:", secrets, (s) => `${s.key}: ${s.value}`),
    ...section("Outside changes:", actions, (a) => `${a.key}: ${a.value}`),
    ...(secrets?.length || actions?.length ? [c.dim("  Your agent asks before doing any of these.")] : []),
  ];
}

// flags: { dir, params: {k: v}, options: {k: bool}, existing, start, agent }
export async function get(hub, ref, flags = {}) {
  const m = String(ref ?? "").match(REF);
  if (!m) throw new HubError("usage: buildfrom <author>/<name>[@version]");
  const [, author, name, wanted] = m;
  if (author === "example") { close(); console.log(await example(hub, `${author}/${name}`)); return null; }
  const agent = agentOf(flags.agent);
  const vr = await api(hub, `/api/ideas/${author}/${name}`);
  if (vr.status === 404) throw new HubError(`There's no idea ${author}/${name} on ${hub}.\n${await didYouMean(hub, `${author}/${name}`)}`);
  const versions = await vr.json();
  const row = wanted ? versions.find((v) => v.version === wanted) : versions[0];
  if (!row) throw new HubError(`${author}/${name} has no version ${wanted}. Published: ${versions.map((v) => v.version).join(", ")}`);

  const zr = await api(hub, `/${author}/${name}/v/${row.version}/bundle.zip`);
  if (!zr.ok) throw new HubError(`Couldn't download ${author}/${name}@${row.version} (${zr.status})`);
  const root = `${name}-${row.version}/`;
  const entries = unzip(Buffer.from(await zr.arrayBuffer()))
    .filter((e) => e.name.startsWith(root) && e.name !== `${root}PROMPT.md`)
    .map((e) => ({ path: e.name.slice(root.length), data: e.data }));
  for (const e of entries) {
    if (!e.path || isAbsolute(e.path) || e.path.split("/").some((p) => p === ".." || p.startsWith(".")))
      throw new HubError(`The download holds a path it shouldn't: ${e.path}`);
  }
  const md = entries.find((e) => e.path === "IDEA.md")?.data.toString("utf8");
  if (!md) throw new HubError("The download has no IDEA.md.");
  const { meta } = parse(md);

  console.log(`\n${c.bold(`${meta.title} ${row.version}`)} · ${meta.level} · ${authorVerified(meta.verified, row.version)}`);
  console.log(c.dim(meta.summary));
  console.log(c.dim(`${hub}/${author}/${name}\n`));

  // Where: a new project folder, or the project you're in.
  const cwd = process.cwd();
  const project = flags.dir ? resolve(flags.dir)
    : flags.existing ? cwd
    : await choose("Where do you want to build it?", [
        { label: `A new project in ./${name}`, value: join(cwd, name) },
        { label: `Into this project (${basename(cwd)})`, value: cwd },
      ]);
  const kind = project === cwd && !flags.dir ? "existing" : existsSync(project) && readdirSync(project).some((f) => !f.startsWith(".")) ? "existing" : "new";

  const answers = { project: kind, params: {}, options: {} };
  for (const p of meta.params ?? []) answers.params[p.key] = flags.params?.[p.key] ?? (await text(`${p.value} ${c.dim(`[${p.key}]`)}`));
  for (const o of meta.options ?? []) answers.options[o.key] = flags.options?.[o.key] ?? (await confirm(`Include ${o.key}? ${c.dim(o.value)}`, defaultOn(o.value)));
  const picked = (x) => { const opt = String(x.value).match(/\[option: ([\w-]+)\]/)?.[1]; return !opt || answers.options[opt]; };
  for (const l of needs(meta, picked)) console.log(l);

  // The idea goes to <project>/buildfrom/<name>/, next to whatever gets built. A project that already
  // has it in ideahub/<name>/ (from versions before 0.6) keeps it there, so a newer version replaces it.
  const legacy = existsSync(join(project, "ideahub", name));
  const rel = `${legacy ? "ideahub" : "buildfrom"}/${name}`, lockFile = legacy ? "ideahub.json" : "buildfrom.json";
  const target = join(project, rel);
  if (existsSync(target) && readdirSync(target).length) {
    if (!(await confirm(`${relative(cwd, target) || target} exists. Replace it?`, false))) { close(); return null; }
    rmSync(target, { recursive: true, force: true });
  }
  for (const e of entries) {
    mkdirSync(dirname(join(target, e.path)), { recursive: true });
    writeFileSync(join(target, e.path), e.data);
  }
  const hash = hashOf(target);
  if (hash !== row.hash) throw new HubError(`The files don't match ${author}/${name}@${row.version}#${row.hash} (got #${hash}). Not using them.`);
  writeFileSync(join(target, "PROMPT.md"), compose(md, { dir: target, show: rel, hash, answers }));
  writeFileSync(join(target, lockFile), JSON.stringify({ ref: `${author}/${name}@${row.version}#${hash}`, url: `${hub}/${author}/${name}/v/${row.version}`, answers, fetched_at: new Date().toISOString() }, null, 2) + "\n");

  const where = relative(cwd, project) || ".";
  const ask = `Build this from ${rel}/PROMPT.md`;
  console.log(`\n${c.green("✔")} ${relative(cwd, target) || target}: PROMPT.md, ${entries.length} files, ${lockFile}`);
  console.log(`  Start building:  ${where === "." ? "" : `cd ${where} && `}${commandLine(agent, ask)}`);
  const has = installed(agent);
  const start = flags.start ?? (has && (await confirm(`Start ${agent.name} now?`, true)));
  close();
  if (start && has) await startAgent(agent, ask, project);
  return { project, target, ref: `${author}/${name}@${row.version}#${hash}` };
}

// The hub's wording (Author-verified): the author's own rebuild, not a check buildfrom ran.
function authorVerified(verified, version) {
  if (!verified) return "not author-verified";
  const at = verified.split(",")[0].trim(), score = verified.match(/acceptance\s+(\d+)\/(\d+)/);
  return `Author-verified: a fresh agent rebuilt it${score ? `, ${score[1]}/${score[2]}` : ""}${at === version ? "" : ` (at ${at})`}`;
}
