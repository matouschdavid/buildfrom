// buildfrom publish [idea folder]: finds the idea, signs you in if needed, and asks only where there's
// a choice: the handle in the id, the version, optional files, private-looking strings. Then it
// checks exactly the files that will go out and publishes them after one last confirmation.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { join, resolve, relative, dirname } from "node:path";
import { tmpdir } from "node:os";
import { parse, check, publishedFiles, surfaceOf } from "../tools/idea.mjs";
import { privacyFindings } from "../tools/publish.mjs";
import { api, HubError } from "./hub.mjs";
import { signedIn } from "./login.mjs";
import { confirm, choose, text, c, close } from "./ask.mjs";

// Idea folders at or below dir (three levels deep), skipping dependencies and dotfolders.
function findIdeas(dir, depth = 3) {
  if (existsSync(join(dir, "IDEA.md"))) return [dir];
  if (depth === 0) return [];
  let found = [];
  for (const d of readdirSync(dir, { withFileTypes: true }))
    if (d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules") found = found.concat(findIdeas(join(dir, d.name), depth - 1));
  return found;
}

const bump = (v, part) => {
  const [a, b, p] = v.split(".").map(Number);
  return part === "major" ? `${a + 1}.0.0` : part === "minor" ? `${a}.${b + 1}.0` : `${a}.${b}.${p + 1}`;
};
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const setField = (md, field, value) => md.replace(new RegExp(`^${field}: .*$`, "m"), `${field}: ${value}`);

// Files the idea's own fields point at: always published.
function requiredFiles(meta, files) {
  const refs = ["IDEA.md", meta.sample, "files/sample.schema.json", "files/sample.check.mjs",
    ...(meta.surfaces ?? []).map((s) => surfaceOf(s).file), ...(meta.assets ?? []).map((a) => a.key)].filter(Boolean).map((r) => r.replace(/^\.\//, ""));
  return new Set(files.filter((f) => refs.some((r) => f === r || (r.endsWith("/") ? f.startsWith(r) : f.startsWith(r + "/")))));
}

// flags: { dryRun, version, changes }
export async function publish(hub, dirArg, flags = {}) {
  const cwd = process.cwd();
  let dir;
  if (dirArg) dir = resolve(dirArg);
  else {
    const ideas = findIdeas(cwd);
    if (!ideas.length) throw new HubError("No IDEA.md here or in the folders below. Make one with: npx buildfrom distill");
    dir = ideas.length === 1 ? ideas[0] : await choose("Which idea?", ideas.map((d) => ({ label: relative(cwd, d) || ".", value: d })));
  }
  if (!existsSync(join(dir, "IDEA.md"))) throw new HubError(`${dir} has no IDEA.md`);
  let md = readFileSync(join(dir, "IDEA.md"), "utf8");
  let { meta } = parse(md);
  console.log(`Idea: ${c.bold(meta.title ?? "?")} ${c.dim(`(${relative(cwd, dir) || "."})`)}`);

  const me = flags.dryRun ? null : await signedIn(hub);
  const handle = me?.handle;

  // The id's author must be your handle.
  const [author, name] = String(meta.id ?? "").split("/");
  if (handle && author !== handle) {
    if (!(await confirm(`The id is ${meta.id}, but you publish as ${handle}. Change it to ${handle}/${name}?`, true))) throw new HubError("Ideas are published under your own handle.");
    md = setField(md, "id", `${handle}/${name}`);
  }
  const id = handle ? `${handle}/${name}` : meta.id;

  // The version must be new and newer than the latest.
  const vr = await api(hub, `/api/ideas/${id}`);
  const latest = vr.ok ? (await vr.json())[0]?.version : null;
  let version = flags.version ?? meta.version;
  if (latest && !newer(version, latest)) {
    console.log(c.yellow(`! ${id}@${latest} is the latest published version.`));
    version = await choose("New version", ["patch", "minor", "major"].map((p) => ({ label: `${bump(latest, p)} (${p})`, value: bump(latest, p) })));
  }
  if (version !== meta.version) md = setField(md, "version", version);
  // A one-line note for the changelog, when there is an earlier version to compare with.
  if (latest) {
    const note = (flags.changes ?? (await text(`What changed in ${version}? ${c.dim("(one line for the changelog; empty to skip)")}`, meta.changes ?? ""))).replace(/\s+/g, " ").replace(/#/g, "no.").trim();
    if (note && /^changes: /m.test(md)) md = setField(md, "changes", note);
    else if (note) md = md.replace(/^version: .*$/m, (l) => `${l}\nchanges: ${note}`);
    else md = md.replace(/^changes: .*\n/m, "");
  }
  if (md !== readFileSync(join(dir, "IDEA.md"), "utf8")) {
    writeFileSync(join(dir, "IDEA.md"), md);
    console.log(c.dim(`  Updated IDEA.md: ${id}@${version}`));
    ({ meta } = parse(md));
  }

  // Which files go out.
  const all = publishedFiles(dir);
  const required = requiredFiles(meta, all);
  const rebuilds = all.filter((f) => f.startsWith("rebuilds/"));
  const others = all.filter((f) => !required.has(f) && !f.startsWith("rebuilds/"));
  const chosen = new Set(required);
  if (rebuilds.length && (await confirm(`Include the rebuild reports? ${c.dim(`(${rebuilds.length} files, how the idea was verified)`)}`, true))) rebuilds.forEach((f) => chosen.add(f));
  for (const f of others) {
    const mentioned = md.includes(f);
    if (await confirm(`${f} ${mentioned ? "is mentioned in IDEA.md" : "isn't mentioned in IDEA.md"}. Include it?`, mentioned)) chosen.add(f);
  }

  // Private-looking strings: per file, publish anyway / leave it out / stop.
  const findings = privacyFindings(dir, [...chosen]);
  const byFile = Map.groupBy(findings, (f) => f.split(":")[0]);
  for (const [file, hits] of byFile) {
    console.log(c.yellow(`! ${file}: possibly private`));
    for (const h of hits.slice(0, 8)) console.log(`    ${h.slice(file.length + 1)}`);
    if (hits.length > 8) console.log(`    … and ${hits.length - 8} more`);
    const choice = await choose("What should happen?", [
      { label: "Stop, I'll fix it", value: "stop" },
      ...(required.has(file) ? [] : [{ label: "Leave the file out", value: "out" }]),
      { label: "Publish it anyway", value: "keep" },
    ]);
    if (choice === "stop") { close(); throw new HubError(`Stopped. Fix ${file} and run publish again.`); }
    if (choice === "out") chosen.delete(file);
  }
  const files = [...chosen].sort();

  // Check exactly what goes out: the chosen files, copied to a folder of their own.
  const stage = mkdtempSync(join(tmpdir(), "ideahub-publish-"));
  try {
    for (const f of files) { mkdirSync(dirname(join(stage, f)), { recursive: true }); copyFileSync(join(dir, f), join(stage, f)); }
    const errors = await check(stage);
    if ((meta.level === "whole" || meta.level === "core") && !meta.verified)
      errors.push(`a ${meta.level} idea is published after a rebuild from itself (verified:). The distill-idea skill does that: npx buildfrom distill`);
    if (errors.length) { close(); throw new HubError(`The idea doesn't pass the checks:\n${errors.map((e) => `- ${e}`).join("\n")}`); }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }

  const bytes = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  console.log(`\n  ${files.length} files · ${(bytes / 1048576).toFixed(1)} MB → ${c.bold(`${id}@${version}`)} on ${hub}`);
  console.log(c.dim("  Never published: distill-notes.md, dotfiles"));
  if (flags.dryRun) { for (const f of files) console.log(`    ${f}`); close(); console.log("Dry run: nothing published."); return null; }
  if (!(await confirm("Publish? A published version never changes.", true))) { close(); return null; }
  close();

  const res = await api(hub, "/api/publish", { method: "POST", token: me.token, body: { files: files.map((f) => ({ path: f, data: readFileSync(join(dir, f)).toString("base64") })) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HubError(`Not published (${res.status}): ${data.error ?? res.statusText}${(data.errors ?? []).map((e) => `\n- ${e}`).join("")}`);
  console.log(`${c.green("✔")} ${data.ref}\n  ${data.url}`);
  return data;
}
