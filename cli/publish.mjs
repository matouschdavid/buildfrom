// buildfrom publish [idea folder]: finds the idea, signs you in if needed, and asks only where there's
// a choice: the handle in the id, the version, optional files, private-looking strings. Then it
// checks exactly the files that will go out and publishes them after one last confirmation.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { join, resolve, relative, dirname, basename } from "node:path";
import { tmpdir } from "node:os";
import { parse, check, warnings, sortFiles, requiredFiles, isNewer, nextVersion, setField, setChanges } from "../tools/idea.mjs";
import { coverNote } from "../tools/cover.mjs";
import { privacyFindings } from "../tools/publish.mjs";
import { api, send, HubError } from "./hub.mjs";
import { authorVerified } from "./get.mjs";
import { signedIn } from "./login.mjs";
import { confirm, choose, text, c, close, state, live, draw } from "./ask.mjs";

// Sends the files and waits for the hub's checks, saying where it is: how much has gone out, then how long the hub takes.
async function sendFiles(hub, token, dir, files) {
  const entries = files.map((f) => JSON.stringify({ path: f, data: readFileSync(join(dir, f)).toString("base64") }));
  const body = Buffer.from(`{"files":[${entries.join(",")}]}`);
  let end = '{"files":['.length - 1;
  const ends = entries.map((e) => (end += Buffer.byteLength(e) + 1)); // where each file is through
  const count = `${files.length} file${files.length === 1 ? "" : "s"}`, host = new URL(hub).host;
  let timer;
  const checking = () => {
    if (!live()) return console.log(`  Sent. ${host} checks the idea.`);
    const since = Date.now(), show = () => draw(`  ${count} sent. ${host} checks the idea: ${Math.round((Date.now() - since) / 1000)} s`);
    show(); timer = setInterval(show, 1000);
  };
  const onSent = (bytes) => {
    const full = Math.floor((bytes / body.length) * 24);
    if (live()) draw(`  Sending ${"█".repeat(full)}${"░".repeat(24 - full)} ${ends.filter((e) => e <= bytes).length} of ${count} · ${Math.floor((bytes / body.length) * 100)} %`);
    if (bytes === body.length) checking();
  };
  if (live()) onSent(0); else console.log(`  Sending ${count} to ${host}.`);
  try { return await send(hub, "/api/publish", { token, body, onSent }); }
  finally { clearInterval(timer); if (live()) draw(); }
}

// Idea folders at or below dir (three levels deep), skipping dependencies and dotfolders.
function findIdeas(dir, depth = 3) {
  if (existsSync(join(dir, "IDEA.md"))) return [dir];
  if (depth === 0) return [];
  let found = [];
  for (const d of readdirSync(dir, { withFileTypes: true }))
    if (d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules" && !d.name.endsWith(".work")) found = found.concat(findIdeas(join(dir, d.name), depth - 1));
  return found;
}

// flags: { dryRun, version, changes }. A dry run asks nothing and leaves IDEA.md as it is.
export async function publish(hub, dirArg, flags = {}) {
  if (flags.dryRun) state.yes = true;
  const cwd = process.cwd();
  let dir;
  if (dirArg) dir = resolve(dirArg);
  else {
    const ideas = findIdeas(cwd);
    if (!ideas.length) throw new HubError("No IDEA.md here or in the folders below. Make one with: npx buildfrom distill");
    if (flags.dryRun && ideas.length > 1) throw new HubError(`Several ideas here, name one:\n${ideas.map((d) => `- ${relative(cwd, d)}`).join("\n")}`);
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
  const known = await vr.json().catch(() => null);
  const latest = vr.ok ? known?.[0]?.version : null;
  // The highest number ever published: higher than latest when the author took that version down.
  const used = (vr.ok ? known?.[0] : known)?.highest_used ?? latest;
  const taken = used !== latest ? `! ${id}@${used} was taken down, and a version number is never used again` : null;
  let version = flags.version ?? meta.version;
  if (used && !isNewer(version, used)) {
    if (flags.dryRun) console.log(c.yellow(taken ? `${taken}; publishing would ask for a newer one than ${used}.` : version === latest ? `! ${id}@${version} is already published; publishing would ask for a newer version.` : `! ${id}@${latest} is the latest published version; publishing would ask for a newer one than ${version}.`));
    else {
      console.log(c.yellow(taken ? `${taken}.` : `! ${id}@${latest} is the latest published version.`));
      version = await choose("New version", ["patch", "minor", "major"].map((p) => ({ label: `${nextVersion(used, p)} (${p})`, value: nextVersion(used, p) })));
    }
  }
  if (version !== meta.version) md = setField(md, "version", version);
  // A one-line note for the changelog, when there is an earlier version to compare with.
  if (latest) {
    md = setChanges(md, flags.changes ?? (await text(`What changed in ${version}? ${c.dim("(one line for the changelog; empty to skip)")}`, meta.changes ?? "")));
  }
  if (!flags.dryRun && md !== readFileSync(join(dir, "IDEA.md"), "utf8")) {
    writeFileSync(join(dir, "IDEA.md"), md);
    console.log(c.dim(`  Updated IDEA.md: ${id}@${version}`));
    ({ meta } = parse(md));
  }

  // Which files go out.
  const { files: all, left } = sortFiles(dir);
  if (existsSync(`${dir}.work`)) left.push({ path: `../${basename(dir)}.work/`, why: "work files" });
  const required = requiredFiles(meta, all);
  const rebuilds = all.filter((f) => f.startsWith("rebuilds/"));
  const others = all.filter((f) => !required.has(f) && !f.startsWith("rebuilds/"));
  const chosen = new Set(required);
  if (rebuilds.length && (await confirm(`Include the rebuild reports? ${c.dim(`(${rebuilds.length} files, how the author verified the idea)`)}`, true))) rebuilds.forEach((f) => chosen.add(f));
  for (const f of others) {
    const mentioned = md.includes(f);
    if (await confirm(`${f} ${mentioned ? "is mentioned in IDEA.md" : "isn't mentioned in IDEA.md"}. Include it?`, mentioned)) chosen.add(f);
  }

  // The three lists, before any private-looking file can stop the run.
  const notChosen = all.filter((f) => !chosen.has(f)).map((f) => ({ path: f, why: others.includes(f) && !md.includes(f) ? "not mentioned in IDEA.md" : "you left it out" }));
  const byFile = new Map([...chosen].map((f) => [f, privacyFindings(dir, [f])]).filter(([, hits]) => hits.length));
  const list = (title, lines) => { console.log(`\n  ${c.bold(title)}${lines.length ? "" : " nothing"}`); for (const l of lines) console.log(`    ${l}`); };
  list("Goes out:", [...chosen].sort());
  list("Left out:", [...left, ...notChosen].map((l) => `${l.path} ${c.dim(`(${l.why})`)}`));
  list("Possibly private:", [...byFile].flatMap(([file, hits]) => [...hits.slice(0, 8), ...(hits.length > 8 ? [`${file}: … and ${hits.length - 8} more`] : [])]));
  if (meta.cover || meta.card) list("Card:", [`Picture: ${meta.cover ?? c.dim("no cover, so Browse shows the first screenshot, else the name")}`, `Sentence: ${meta.card ?? c.dim("none, so Browse shortens the summary")}`]);
  const cover = coverNote(meta, [...chosen]);
  if (cover) list("Cover:", [cover]);
  console.log("");

  // Private-looking strings: per file, publish anyway / leave it out / stop.
  // A dry run goes on, to show everything there is to fix, and fails at the end.
  for (const file of flags.dryRun ? [] : byFile.keys()) {
    const choice = await choose(`${file} is possibly private. What should happen?`, [
      { label: "Stop, I'll fix it", value: "stop" },
      ...(required.has(file) ? [] : [{ label: "Leave the file out", value: "out" }]),
      { label: "Publish it anyway", value: "keep" },
    ]);
    if (choice === "stop") { close(); throw new HubError(`Stopped. Fix ${file} and run publish again.`); }
    if (choice === "out") { chosen.delete(file); console.log(`  Left out: ${file} ${c.dim("(possibly private)")}`); }
  }
  const files = [...chosen].sort();

  // Check exactly what goes out: the chosen files, copied to a folder of their own.
  const stage = mkdtempSync(join(tmpdir(), "buildfrom-publish-"));
  try {
    for (const f of files) { mkdirSync(dirname(join(stage, f)), { recursive: true }); copyFileSync(join(dir, f), join(stage, f)); }
    const errors = await check(stage);
    if (errors.length) { close(); throw new HubError(`The idea doesn't pass the checks:\n${errors.map((e) => `- ${e}`).join("\n")}`); }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }

  for (const w of warnings(meta, parse(md).body)) console.log(c.dim(`  Warning: ${w}`));
  if (meta.level !== "sketch" || meta.verified) console.log(`  Tested: ${authorVerified(meta.verified, version)}${meta.verified ? "" : c.dim(" (it's published with this label; the distill-idea skill tests it, now or for a later version)")}`);
  const bytes = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  console.log(`\n  ${files.length} files · ${(bytes / 1048576).toFixed(1)} MB → ${c.bold(`${id}@${version}`)} on ${hub}`);
  if (flags.dryRun) {
    close();
    console.log("Dry run: nothing published.");
    if (byFile.size) throw new HubError(`Possibly private, fix before publishing: ${[...byFile.keys()].join(", ")}`);
    return null;
  }
  if (!(await confirm("Publish? A published version never changes.", true))) { close(); return null; }
  close();

  const { status, data } = await sendFiles(hub, me.token, dir, files);
  if (status !== 201) throw new HubError(`Not published (${status}): ${data.error ?? "the hub gave no reason"}${(data.errors ?? []).map((e) => `\n- ${e}`).join("")}`);
  console.log(`${c.green("✔")} ${data.ref}\n  ${data.url}`);
  return data;
}
