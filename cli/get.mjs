// buildfrom <author/name[@version]>: asks what the idea asks (params, options, new project or
// this one), shows its secrets and outside actions, writes the idea and a PROMPT.md carrying the
// answers, and offers to start the coding agent (--agent, default Claude Code) on it. A part idea
// also gets the core it extends, unless the project already has a build of it.
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, resolve, basename, relative, isAbsolute, dirname } from "node:path";
import { parse } from "../tools/idea.mjs";
import { compose, hashOf } from "../compose.mjs";
import { api, HubError } from "./hub.mjs";
import { unzip } from "./unzip.mjs";
import { text, confirm, choose, c, close } from "./ask.mjs";
import { agentOf, installed, commandLine, start as startAgent } from "./agents.mjs";
import { example, didYouMean, self } from "./suggest.mjs";

const REF = /^([a-z0-9][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*)(?:@(\d+\.\d+\.\d+))?$/;
const defaultOn = (description) => /default[:\s]+(yes|on)\b/i.test(description);

// What the idea says it needs from outside the project. A list the idea leaves out is "not
// declared", which isn't the same as "none" ([]); hardware left out is none.
export function needs(meta, picked = () => true) {
  const section = (label, list, show) => {
    const lines = [`  ${label.padEnd(22)}${!list ? "not declared" : list.length ? "" : "none"}`];
    for (const x of list ?? []) lines.push(`    - ${show(x)}`);
    return lines;
  };
  const services = meta["connects-to"], hardware = (meta.hardware ?? []).filter(picked), secrets = meta.secrets?.filter(picked), actions = meta.actions?.filter(picked);
  return [
    ...section("Services it needs:", services, (s) => s),
    ...section("Hardware it needs:", hardware, (h) => `${h.key}: ${h.value}`),
    ...section("Secrets it will use:", secrets, (s) => `${s.key}: ${s.value}`),
    ...section("Outside changes:", actions, (a) => `${a.key}: ${a.value}`),
    ...(secrets?.length || actions?.length ? [c.dim("  Your agent asks before doing any of these.")] : []),
  ];
}

// The ideas a project already has a build of, from what get and the build leave in it:
// buildfrom/<name>/buildfrom.json (ideahub/<name>/ideahub.json before 0.6) and idea.lock.
// → Map of author/name → { version, where }.
export function buildsIn(project) {
  const found = new Map();
  const add = (ref, where) => { const m = String(ref).match(/([\w-]+\/[\w-]+)@(\d+\.\d+\.\d+)/); if (m && !found.has(m[1])) found.set(m[1], { version: m[2], where }); };
  for (const [dir, file] of [["buildfrom", "buildfrom.json"], ["ideahub", "ideahub.json"]]) {
    let names = [];
    try { names = readdirSync(join(project, dir)); } catch { continue; }
    for (const n of names) { try { add(JSON.parse(readFileSync(join(project, dir, n, file), "utf8")).ref, `${dir}/${n}/`); } catch {} }
  }
  try { for (const l of readFileSync(join(project, "idea.lock"), "utf8").split("\n")) add(l, "idea.lock"); } catch {}
  return found;
}

// The newest later patch of version (1.1.0 → 1.1.2), as the hub shows a part with (its lib/family.mjs).
const laterPatch = (versions, version) => {
  const [line, patch] = [version.slice(0, version.lastIndexOf(".") + 1), (v) => Number(v.split(".")[2])];
  return versions.filter((v) => v.version.startsWith(line) && patch(v.version) > patch(version)).sort((a, b) => patch(b.version) - patch(a.version))[0];
};

// An idea's published versions, newest first; none: why, when the hub knows ("… was taken down by its author on …").
async function versionsOf(hub, author, name) {
  const vr = await api(hub, `/api/ideas/${author}/${name}`);
  const versions = await vr.json().catch(() => null);
  const reason = typeof versions?.error === "string" && versions.error !== "no such idea" ? versions.error : null;
  if ([404, 410].includes(vr.status)) return { versions: [], reason };
  if (!vr.ok || !Array.isArray(versions)) throw new HubError(`Couldn't get ${author}/${name} from ${hub} (${vr.status}${reason ? `: ${reason}` : ""}). Try again in a few minutes.`);
  return { versions };
}

// One published version, downloaded and checked: { author, name, row, entries, md, meta }.
async function fetchIdea(hub, author, name, wanted) {
  const { versions, reason } = await versionsOf(hub, author, name);
  if (!versions.length) throw new HubError(reason ? `${reason}.` : `There's no idea ${author}/${name} on ${hub}.\n${await didYouMean(hub, `${author}/${name}`)}`);
  const row = wanted ? versions.find((v) => v.version === wanted) : versions[0];
  if (!row) throw new HubError(`${author}/${name} has no version ${wanted}. Published: ${versions.map((v) => v.version).join(", ")}`);
  return download(hub, author, name, row);
}

async function download(hub, author, name, row) {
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
  return { author, name, row, entries, md, meta: parse(md).meta };
}

function header(hub, { author, name, row, meta }) {
  console.log(`\n${c.bold(`${meta.title} ${row.version}`)} · ${meta.level}${meta.level === "sketch" && !meta.verified ? "" : ` · ${authorVerified(meta.verified, row.version)}`}`);
  console.log(c.dim(meta.summary));
  console.log(c.dim(`${hub}/${author}/${name}\n`));
}

// The idea's parameters and options, from flags or asked; then what it needs from outside.
async function ask(meta, flags, kind) {
  const answers = { project: kind, params: {}, options: {} };
  for (const p of meta.params ?? []) answers.params[p.key] = flags.params?.[p.key] ?? (await text(`${p.value} ${c.dim(`[${p.key}]`)}`));
  for (const o of meta.options ?? []) answers.options[o.key] = flags.options?.[o.key] ?? (await confirm(`Include ${o.key}? ${c.dim(o.value)}`, defaultOn(o.value)));
  const picked = (x) => { const opt = String(x.value).match(/\[option: ([\w-]+)\]/)?.[1]; return !opt || answers.options[opt]; };
  for (const l of needs(meta, picked)) console.log(l);
  return answers;
}

// Writes the idea to <project>/buildfrom/<name>/, next to whatever gets built, with PROMPT.md and
// buildfrom.json. A project that already has it in ideahub/<name>/ (from versions before 0.6) keeps
// it there, so a newer version replaces it. null when the user keeps the copy that's there.
async function install(hub, project, idea, answers) {
  const { author, name, row, entries, md } = idea, cwd = process.cwd();
  const legacy = existsSync(join(project, "ideahub", name));
  const rel = `${legacy ? "ideahub" : "buildfrom"}/${name}`, lockFile = legacy ? "ideahub.json" : "buildfrom.json";
  const target = join(project, rel);
  if (existsSync(target) && readdirSync(target).length) {
    if (!(await confirm(`${relative(cwd, target) || target} exists. Replace it?`, false))) return null;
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
  console.log(`${c.green("✔")} ${relative(cwd, target) || target}: PROMPT.md, ${entries.length} files, ${lockFile}`);
  return { rel, target, ref: `${author}/${name}@${row.version}#${hash}` };
}

// A part (extends: author/name@version) needs a build of the core it adds to: one the project
// already has, the core fetched too (built first, from its own PROMPT.md), or neither, when the
// user shows their agent where it is. → [{ ref, state: "existing" | "fetched" | "none", ... }]
async function coresFor(hub, meta, project, kind, flags) {
  const cores = [];
  for (const e of [].concat(meta.extends ?? [])) {
    const m = String(e).match(/^([\w-]+)\/([\w-]+)@(\d+\.\d+\.\d+)$/);
    if (!m) continue;
    const [ref, author, name, version] = m, id = `${author}/${name}`;
    const have = buildsIn(project).get(id);
    const existing = have && { ref, state: "existing", found: `${id}@${have.version}`, where: have.where };
    if (have && flags.core !== "get") {
      console.log(`This part adds to ${c.bold(ref)}: this project has ${id}@${have.version} (${have.where}).`);
      if (have.version !== version) console.log(c.yellow(`  The part was written for ${version}; your agent checks what differs.`));
      cores.push(existing);
      continue;
    }
    const { versions, reason } = flags.core === "have" ? { versions: [{ version }] } : await versionsOf(hub, author, name);
    const row = versions.find((v) => v.version === version) ?? laterPatch(versions, version);
    const later = row && row.version !== version ? `${id}@${row.version}` : null;
    if (later) console.log(c.yellow(`${ref} isn't on ${hub} any more. Its later patch ${row.version} takes its place; your agent checks what differs.`));
    if (!row) console.log(c.yellow(`This part adds to the core idea ${ref}. ${reason ?? `${ref} isn't on ${hub} any more`}, so this part needs a build of the core that you already have.`));
    if (!row && existing) { cores.push(existing); continue; } // --core get, but there's nothing to get
    const get = { label: `Get ${later ?? ref} too; your agent builds it first`, value: "get" };
    const none = { label: row ? "Neither: I'll tell my agent where the core is" : "I'll tell my agent where the core is", value: "skip" };
    const pick = !row ? (kind === "new" || flags.core ? "skip" : await choose("Does this project already have a build of it?", [none, { label: "Yes, it's in this project", value: "have" }]))
      : flags.core ?? (kind === "new"
      ? await choose(`This part adds to the core idea ${ref}. It needs a build of that core.`, [get, none])
      : await choose(`This part adds to the core idea ${ref}. Does this project already have a build of it?`,
          [{ ...get, label: `No: get ${later ?? ref} too; your agent builds it first` }, { label: "Yes, it's in this project", value: "have" }, none]));
    if (pick === "have") cores.push({ ref, state: "existing" });
    else if (pick === "skip") cores.push({ ref, state: "none", ...(!row ? { gone: true } : later ? { found: later } : {}) });
    else {
      const core = await download(hub, author, name, row);
      console.log(c.dim("\nFirst the core it adds to:"));
      header(hub, core);
      const done = await install(hub, project, core, await ask(core.meta, flags, kind));
      cores.push(done ? { ref, state: "fetched", prompt: `${done.rel}/PROMPT.md`, ...(later ? { found: later } : {}), ...(core.meta.sample ? { sample: `${done.rel}/${core.meta.sample}` } : {}) } : { ref, state: "existing", where: `buildfrom/${name}/` });
    }
  }
  return cores;
}

// flags: { dir, params: {k: v}, options: {k: bool}, existing, start, agent, core: get|have|skip }
export async function get(hub, ref, flags = {}) {
  const m = String(ref ?? "").match(REF);
  if (!m) throw new HubError("usage: buildfrom <author>/<name>[@version]");
  const [, author, name, wanted] = m;
  if (author === "example") { close(); console.log(await example(hub, `${author}/${name}`)); return null; }
  if (flags.core && !["get", "have", "skip"].includes(flags.core)) throw new HubError("--core is get, have or skip");
  const agent = agentOf(flags.agent);
  const idea = await fetchIdea(hub, author, name, wanted);
  const { meta, row } = idea;
  header(hub, idea);

  // Where: a new project folder, or the project you're in.
  const cwd = process.cwd();
  const project = flags.dir ? resolve(flags.dir)
    : flags.existing ? cwd
    : await choose("Where do you want to build it?", [
        { label: `A new project in ./${name}`, value: join(cwd, name) },
        { label: `Into this project (${basename(cwd)})`, value: cwd },
      ]);
  const kind = project === cwd && !flags.dir ? "existing" : existsSync(project) && readdirSync(project).some((f) => !f.startsWith(".")) ? "existing" : "new";

  const cores = await coresFor(hub, meta, project, kind, flags);
  if (cores.some((x) => x.state === "fetched")) { console.log(c.dim("\nThen the part:")); header(hub, idea); }
  const answers = { ...(await ask(meta, flags, kind)), ...(cores.length ? { cores } : {}) };
  console.log("");
  const done = await install(hub, project, idea, answers);
  if (!done) { close(); return null; }

  const where = relative(cwd, project) || ".";
  const prompt = `Build this from ${done.rel}/PROMPT.md`;
  if (cores.some((x) => x.state === "fetched")) console.log(c.dim(`  The prompt has your agent build ${cores.filter((x) => x.state === "fetched").map((x) => x.found ?? x.ref).join(", ")} first, then this part.`));
  const parts = cores.length ? [] : row.parts ?? [];
  if (parts.length) {
    console.log(`\nParts that add to this core. To build one on top of it later, run in the project:`);
    for (const p of parts) console.log(`  ${self()} ${p.id} --existing${c.dim(`  ${p.title}: ${p.summary}`)}`);
  }
  console.log(`\n  Start building:  ${where === "." ? "" : `cd ${where} && `}${commandLine(agent, prompt)}`);
  const has = installed(agent);
  const start = flags.start ?? (has && (await confirm(`Start ${agent.name} now?`, true)));
  close();
  if (start && has) await startAgent(agent, prompt, project);
  return { project, target: done.target, ref: done.ref };
}

// The hub's wording (Author-verified): the author's own rebuild, not a check buildfrom ran. A part's
// rebuild was on top of a core build, named at the end: "…, on author/core@version".
export function authorVerified(verified, version) {
  if (!verified) return "Not tested yet";
  const at = verified.split(",")[0].trim(), score = verified.match(/acceptance\s+(\d+)\/(\d+)/);
  const on = verified.match(/,\s*on\s+([\w-]+\/[\w-]+@\d+\.\d+\.\d+)\s*$/)?.[1];
  return `Author-verified: a fresh agent rebuilt it${on ? ` on ${on}` : ""}${score ? `, ${score[1]}/${score[2]}` : ""}${at === version ? "" : ` (at ${at})`}`;
}
