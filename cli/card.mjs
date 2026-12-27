// buildfrom card <idea folder>: the author picks their idea's card. The agent puts its suggestions into
// <name>.work/card/card.json; a page on this computer (card-page.mjs) shows them, and what the author
// picks goes into the idea: files/cover.*, and cover:, cover-still: and card: in IDEA.md.
// The command waits less than agents' usual two-minute limit on a command. The page runs on without it,
// and running the command again gives the choice, so no agent has to be able to wait.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import { join, resolve, extname, relative, isAbsolute, sep } from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { platform } from "node:os";
import { fileURLToPath } from "node:url";
import { parse, surfaceOf, setCard } from "../tools/idea.mjs";
import { coverProblem, sentenceProblem, isVideo } from "../tools/cover.mjs";
import { HubError, env } from "./hub.mjs";
import { openBrowser } from "./login.mjs";
import { self } from "./suggest.mjs";

const WAIT = 90e3, UNOPENED = 15e3;
export const GRACE = 10e3; // how long "Change it" works after a choice
const COVERS = [".mp4", ".png", ".jpg", ".jpeg", ".webp"];
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
const TONES = 8; // the hub's name cards have as many colours, picked the same way (its lib/cover.mjs)

const workDir = (dir) => join(`${dir}.work`, "card");
const sha = (...parts) => { const h = createHash("sha256"); for (const p of parts) h.update(p ?? ""); return h.digest("hex"); };
const readJson = (path) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } };
const plain = (path) => (typeof path === "string" ? path.replace(/^\.\//, "") : null);
const within = (dir, path) => { const r = relative(dir, path); return r !== "" && r !== ".." && !r.startsWith(`..${sep}`) && !isAbsolute(r); };

const FORMAT = `{ "sentence": "What it does, at most 60 characters.",
  "suggestions": [
    { "name": "The tree grows", "why": "Shows what makes it different.", "file": "tree.mp4", "still": "tree.png" },
    { "name": "Just the name", "why": "Says little about what it does.", "file": "name.png" } ] }`;

// Everything the author chooses from: { title, sentence, items: [{ name, why, file, still, own }], key }.
// The files are read here once, and nothing else is ever served. An item without a file is the card
// without a cover. What the idea already has comes first: it's the author's.
export function load(dir) {
  if (!existsSync(join(dir, "IDEA.md"))) throw new HubError(`${dir} has no IDEA.md`);
  const { meta } = parse(readFileSync(join(dir, "IDEA.md"), "utf8")), work = workDir(dir), list = join(work, "card.json");
  if (!existsSync(list)) throw new HubError(`No suggestions yet. Put the pictures into ${work} and list them in card.json there:\n${FORMAT}`);
  const said = readJson(list);
  if (!Array.isArray(said?.suggestions) || !said.suggestions.length) throw new HubError(`${list} needs a list of suggestions:\n${FORMAT}`);

  const read = (path, still) => {
    const problem = existsSync(path) ? null : `${path} is missing`;
    if (problem) throw new HubError(problem);
    const real = realpathSync(path);
    if (![dir, `${dir}.work`].some((d) => existsSync(d) && within(realpathSync(d), real))) throw new HubError(`${path} is outside the idea and its work folder. Copy it into ${work}`);
    const data = readFileSync(real), wrong = coverProblem(path, data, { still });
    if (wrong) throw new HubError(wrong);
    return { path, ext: extname(path).toLowerCase(), data };
  };
  const item = ({ name, why, file, still, own = false }) => {
    if (file && isVideo(file) && !still) throw new HubError(`${file} is a video and needs "still", the picture shown before it plays`);
    return { name, why, own, file: file ? read(file) : null, still: file && isVideo(file) ? read(still, true) : null };
  };

  const items = [], print = (i) => sha(i.file?.data, i.still?.data), notes = [];
  const add = (i) => { if (!items.some((o) => print(o) === print(i))) items.push(i); };
  const suggested = said.suggestions.map((s, n) => {
    if (typeof s?.name !== "string" || !s.name.trim()) throw new HubError(`Suggestion ${n + 1} in ${list} needs a "name"`);
    return item({ name: s.name, why: String(s.why ?? ""), file: s.file && resolve(work, s.file), still: s.still && resolve(work, s.still) });
  });
  const last = readJson(join(work, "choice.json")), named = plain(meta.cover);
  const kept = last?.own ?? []; // still offered after another choice took its place
  const mine = [[named, plain(meta["cover-still"])], ...kept, ...COVERS.map((e) => [`files/cover${e}`, COVERS.slice(1).map((x) => `files/cover${x}`).find((x) => existsSync(join(dir, x)))])];
  const looked = new Set();
  for (const [file, still] of mine) {
    if (!file || looked.has(file) || !existsSync(join(dir, file))) continue;
    looked.add(file);
    // One of the suggestions, chosen before: it keeps its place and its name.
    const same = readFileSync(join(dir, file));
    if (suggested.some((s) => s.file?.data.equals(same))) continue;
    try { add(item({ name: "Your cover so far", why: file, file: join(dir, file), still: still && join(dir, still), own: true })); }
    catch (e) { if (!(e instanceof HubError)) throw e; notes.push(`Not offered: ${e.message}`); }
  }
  // files/cover.png next to files/cover.mp4 is its still, not a second cover.
  const stills = items.filter((i) => i.still).map((i) => i.still.path);
  for (const i of items.filter((o) => o.own && stills.includes(o.file?.path))) items.splice(items.indexOf(i), 1);
  suggested.forEach(add);

  const shot = (meta.surfaces ?? []).map(surfaceOf).find((s) => !s.option && s.file && PICTURE.test(s.file) && existsSync(join(dir, s.file)));
  const now = named && existsSync(join(dir, named)) ? readFileSync(join(dir, named)) : null;
  const current = items.findIndex((i) => (now ? i.file?.data.equals(now) : last && !last.cover && !i.file));
  return {
    title: String(meta.title ?? ""), sentence: String(meta.card ?? said.sentence ?? "").trim(), items, notes, current: Math.max(current, 0),
    // What Browse shows without a cover: the first screenshot, else the name on a colour.
    bare: shot ? { ext: extname(shot.file).toLowerCase(), data: readFileSync(join(dir, shot.file)) } : null,
    tone: createHash("sha256").update(String(meta.id ?? "")).digest().readUInt32BE(0) % TONES,
    key: sha(JSON.stringify(said), ...suggested.flatMap((i) => [i.file?.data, i.still?.data])),
  };
}

// Writes a choice into the idea, and nothing before everything about it is right. Returns the choice.
export function choose(dir, from, number, said) {
  const it = from.items[number - 1];
  if (!it) throw new HubError(`There is no number ${number}. Choose 1 to ${from.items.length}`);
  const sentence = String(said ?? from.sentence).replace(/\s+/g, " ").trim();
  if (!sentence) throw new HubError("The card needs a sentence");
  const long = sentenceProblem(sentence);
  if (long) throw new HubError(long.replace(/^card is/, "The sentence is"));

  const file = join(dir, "IDEA.md"), md = readFileSync(file, "utf8"), was = readJson(join(workDir(dir), "choice.json"));
  const inIdea = (f) => relative(dir, f.path).split(sep).join("/");
  // Files this command wrote for an earlier choice make room; any other file keeps its name and content.
  const own = from.items.filter((i) => i.own).flatMap((i) => [i.file, i.still]).filter(Boolean).map((f) => inIdea(f));
  const ours = (was?.wrote ?? []).filter((w) => !own.includes(w.path) && existsSync(join(dir, w.path)) && sha(readFileSync(join(dir, w.path))) === w.sha).map((w) => w.path);
  const wrote = [], put = [];
  const place = (f, base) => {
    if (!f) return undefined;
    if (it.own && existsSync(f.path) && readFileSync(f.path).equals(f.data)) return inIdea(f);
    for (let n = 1; ; n++) {
      const path = `files/${base}${n > 1 ? `-${n}` : ""}${f.ext}`;
      if (existsSync(join(dir, path)) && !ours.includes(path) && !readFileSync(join(dir, path)).equals(f.data)) continue;
      if (!existsSync(join(dir, path)) || ours.includes(path)) wrote.push({ path, sha: sha(f.data) });
      put.push([path, f.data]);
      return path;
    }
  };
  const cover = place(it.file, "cover"), still = place(it.still, "cover-still");
  const next = setCard(md, { cover, "cover-still": still, card: sentence });
  const read = parse(next).meta;
  if (read.card !== sentence) throw new HubError(`The sentence can't start with "[" or have " #" in it`);

  for (const [path, data] of put) { mkdirSync(join(dir, "files"), { recursive: true }); writeFileSync(join(dir, path), data); }
  writeFileSync(file, next);
  for (const path of ours) if (!put.some(([p]) => p === path) && !next.includes(path)) rmSync(join(dir, path));
  const choice = { name: it.name, number, cover: cover ?? null, still: still ?? null, sentence, key: from.key, wrote, own: from.items.filter((i) => i.own).map((i) => [inIdea(i.file), i.still && inIdea(i.still)]) };
  writeFileSync(join(workDir(dir), "choice.json"), JSON.stringify(choice, null, 2) + "\n");
  return choice;
}

// The last choice, if the idea still says it. later: suggestions were added or changed after it.
function chosen(dir, from) {
  const c = readJson(join(workDir(dir), "choice.json")), { meta } = parse(readFileSync(join(dir, "IDEA.md"), "utf8"));
  return c && (plain(meta.cover) ?? null) === c.cover && meta.card === c.sentence ? { ...c, later: c.key !== from.key } : null;
}

const said = (c) => `The author's card:\n  Picture: ${c.name} (${c.cover ?? "no cover file"})\n  Sentence: ${c.sentence}\nIt's in the idea. Name both in the receipt.`;
const listed = (dir, from) => `${from.items.map((i, n) => `  ${n + 1}. ${i.name}${i.why ? `: ${i.why}` : ""}${i.file ? `\n     ${i.file.path}` : ""}`).join("\n")}
  Sentence: ${from.sentence || "(none yet)"}
Then:  ${self()} card ${JSON.stringify(dir)} --pick <number> [--sentence "another sentence"]`;

// Someone else's computer, or no screen: a page here wouldn't reach the author.
const noScreen = () => !!(process.env.SSH_CONNECTION || process.env.SSH_TTY || (platform() === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY));

async function startPage(dir) {
  const p = spawn(process.execPath, [fileURLToPath(new URL("card-page.mjs", import.meta.url)), dir], { detached: true, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  const line = await new Promise((done) => { let s = ""; p.stdout.on("data", (d) => { s += d; if (s.includes("\n")) done(s); }); p.on("error", () => done("")); p.on("exit", () => done(s)); });
  p.stdout.destroy(); p.unref();
  try { return JSON.parse(line); } catch { return null; }
}

const call = (page, path, signal) => fetch(page.agent + path, { signal }).then((r) => (r.ok ? r.json() : null), () => null);

export async function card(dir, flags = {}) {
  const from = load(dir), pageFile = join(workDir(dir), "page.json");
  for (const n of from.notes) console.log(n);
  let page = readJson(pageFile), open = page && (await call(page, "/look"));
  if (flags.pick !== undefined) {
    const picked = choose(dir, from, Number(flags.pick), flags.sentence);
    if (open) await call(page, "/end");
    console.log(said(picked));
    return;
  }
  if (flags.sentence !== undefined) throw new HubError(`--sentence goes with --pick <number>`);
  const before = !flags.again && !open && chosen(dir, from); // an open page: the author is choosing again
  if (before) { console.log(`${said(before)}\n${before.later ? "The suggestions changed after that. To show them the new ones" : "To choose again"}: ${self()} card ${JSON.stringify(dir)} --again`); return; }
  if (noScreen()) { console.log(`No browser here. Show the author these and ask for a number:\n${listed(dir, from)}`); return; }

  // A page still open from an earlier run took up new suggestions just now, and nothing opens a second time unless its tab was closed.
  if (!open) {
    page = await startPage(dir);
    if (!page) { console.log(`The page can't run here. Show the author these and ask for a number:\n${listed(dir, from)}`); return; }
  }
  if (!open?.opened && !env("NO_BROWSER")) openBrowser(page.url);
  console.log(`${env("NO_BROWSER") ? "Give the author this address, their card is there" : "The author's card is open in their browser"}: ${page.url}`);

  const stop = new AbortController(), until = flags.wait ? null : setTimeout(() => stop.abort(), WAIT);
  let unopened = false;
  const look = setTimeout(async () => { const s = await call(page, "/look"); if (s && !s.opened) { unopened = true; stop.abort(); } }, UNOPENED);
  let news = null;
  // Again after five minutes, when fetch gives up on an answer.
  do news = await call(page, "/next", stop.signal); while (!news && !stop.signal.aborted && (await call(page, "/look")));
  clearTimeout(until); clearTimeout(look);
  // Chosen in the last seconds: the author may still change it.
  if (!news && stop.signal.aborted && (await call(page, "/look"))?.chosen) news = await call(page, "/next", AbortSignal.timeout(GRACE + 2e3));

  const made = chosen(dir, load(dir));
  if (news?.asked) {
    console.log(`The author asks for another picture (their words): ${news.asked}
Make it, add it at the end of ${join(workDir(dir), "card.json")}, and run this command again. The open page then shows it.${news.late ? "\nThey asked while you weren't waiting. If you made exactly that already, just run it again." : ""}`);
  } else if (made && (news || !(await call(page, "/look")))) console.log(said(made));
  else if (news?.ended || !(await call(page, "/look"))) console.log(`The page is closed and nothing was chosen. Run this command again to open it, or ask the author for a number:\n${listed(dir, from)}`);
  else console.log(`${unopened ? "The page hasn't been opened. Give the author the address above, or ask" : "Not chosen yet; the page stays open for an hour. Tell the author you go on when they're done. They can also answer"} with a number:
${listed(dir, from)}
When they say they're done, run this command again: it gives their choice.`);
}
