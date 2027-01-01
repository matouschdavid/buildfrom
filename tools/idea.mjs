// Reading and checking an idea folder (format v0.6; v0.5 still passes). Shared by check-idea.mjs and compose.mjs. Node built-ins only.
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, relative, resolve, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { isVideo, coverProblem, sentenceProblem } from "./cover.mjs";

export const LEVELS = ["sketch", "whole", "core"];
export const ORIGINS = ["none", "spike", "prototype", "product"];
export const SPECS = ["idea/0.6", "idea/0.5"];

// What finds an idea on a hub: fixed lists, so filters and topic pages stay clean. New values come
// with a buildfrom release. Required from idea/0.6, checked whenever present.
export const VOCABULARY = {
  form: { max: 3, values: ["cli", "web-app", "desktop-app", "mobile-app", "service", "bot", "library", "agent-skill", "chat-app", "browser-extension", "wall-display"] },
  topics: { max: 5, values: ["developer-tools", "coding-agents", "project-management", "team-rituals", "dashboards", "monitoring", "documentation", "communication", "personal-productivity", "health-and-fitness", "food-and-nutrition", "finance", "learning", "home", "games", "creative-tools"] },
  audience: { max: 3, values: ["personal", "team", "organization", "public"] },
};

// Hardware a build needs the user to own or plug in, one "- <kind>: <what> [option: x]" line each.
// The kind is from this list, so a hub can filter on it; the text names the device, what the build
// talks to (firmware, protocol, port) and the models it was tried on, for people and search.
export const HARDWARE = ["3d-printer", "cnc-or-laser", "microcontroller", "single-board-computer", "sensor", "camera", "audio-midi", "smart-home", "robot", "wearable", "phone", "gpu", "other"];
export function hardwareOf(entry) {
  if (typeof entry === "string") return { kind: null, text: entry, option: null };
  // parse() keeps "- sensor:" as the key "sensor:" and "- a radar" as a key without a value.
  if (!entry.value) return /^[\w-]+:$/.test(entry.key) ? { kind: entry.key.slice(0, -1), text: "", option: null } : { kind: null, text: entry.key, option: null };
  const m = String(entry.value).match(/^(.*?)\s*(?:\[option:\s*([\w-]+)\])?$/);
  return { kind: entry.key, text: m[1].trim(), option: m[2] ?? null };
}

// Sections in order, with the levels that require them. "spike" means required when origin is spike.
export const SECTIONS = [
  ["Pitch", LEVELS],
  ["What it does", LEVELS],
  ["Look", []],
  ["Contract", ["whole", "core"]],
  ["Acceptance", ["whole", "core"]],
  ["Decisions", LEVELS],
  ["Alternatives", []],
  ["Shortcuts", ["spike"]],
  ["Running it", ["whole", "core"]],
  ["Make it yours", []],
  ["Known gaps", []],
  ["Beyond the core", ["core"]],
  ["Build plan", ["whole", "core"]],
];
const NAMES = SECTIONS.map(([n]) => n);
const REQUIRED_META = ["spec", "id", "version", "title", "summary", "author", "license", "level", "origin"];
// Lists a reader needs to see even when empty: left out, a hub can't tell "none" from "not declared".
// Required for whole and core; a sketch without them only gets a warning.
export const DECLARED = ["connects-to", "secrets"];

export function requiredSections(meta) {
  return SECTIONS.filter(([, need]) => need.includes(meta.level) || (need.includes("spike") && meta.origin === "spike" && meta.level !== "sketch")).map(([n]) => n);
}

// The format's YAML subset: `key: value`, `key: [a, b]`, and indented `- item` / `- key: value` lists.
export function parse(md) {
  md = String(md).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"); // a byte-order mark and Windows line endings, as Windows editors save
  const m = md.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) throw new Error("no frontmatter");
  const meta = {};
  let list = null;
  for (const raw of m[1].split("\n")) {
    const line = raw.replace(/\s+#.*$/, "");
    if (!line.trim()) continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && list) {
      const kv = item[1].match(/^([\w./-]+):\s+(.*)$/);
      list.push(kv ? { key: kv[1], value: kv[2] } : { key: item[1], value: "" });
      continue;
    }
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (!kv) throw new Error(`can't read frontmatter line: ${raw}`);
    const [, key, value] = kv;
    if (value === "") { meta[key] = list = []; continue; }
    list = null;
    meta[key] = value.startsWith("[") ? value.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean) : value;
  }
  return { meta, body: md.slice(m[0].length).trim() };
}

// A surface line: "<id>: <kind> — <example file> — <what it shows> [option: x]".
export function surfaceOf(entry) {
  const m = entry.value.match(/^([\w-]+)\s+—\s+(\S+)\s+—\s+(.*?)(?:\s+\[option:\s*([\w-]+)\])?$/);
  return m ? { id: entry.key, kind: m[1], file: m[2], caption: m[3], option: m[4] ?? null } : { id: entry.key, kind: null, file: null, caption: entry.value, option: null };
}

// A small JSON Schema subset: type, properties, required, additionalProperties, items, enum, minimum, maximum,
// minItems, maxItems, pattern, anyOf. Enough to pin a sample's shape without a dependency.
export function validate(schema, value, path = "$", errors = []) {
  if (schema.anyOf) {
    const ok = schema.anyOf.some((s) => validate(s, value, path, []).length === 0);
    if (!ok) errors.push(`${path}: matches none of anyOf`);
    return errors;
  }
  const t = Array.isArray(value) ? "array" : value === null ? "null" : Number.isInteger(value) ? "integer" : typeof value;
  if (schema.type) {
    const types = [].concat(schema.type);
    const fits = types.includes(t) || (t === "integer" && types.includes("number"));
    if (!fits) { errors.push(`${path}: expected ${types.join("|")}, got ${t}`); return errors; }
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: ${JSON.stringify(value)} not in ${JSON.stringify(schema.enum)}`);
  if (typeof value === "number") {
    if (schema.minimum != null && value < schema.minimum) errors.push(`${path}: ${value} < ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) errors.push(`${path}: ${value} > ${schema.maximum}`);
  }
  if (typeof value === "string" && schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: doesn't match ${schema.pattern}`);
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) errors.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems != null && value.length > schema.maxItems) errors.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => validate(schema.items, v, `${path}[${i}]`, errors));
  }
  if (t === "object") {
    for (const k of schema.required ?? []) if (!(k in value)) errors.push(`${path}: missing ${k}`);
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) validate(schema.properties[k], v, `${path}.${k}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${path}: unexpected field ${k}`);
      else if (typeof schema.additionalProperties === "object") validate(schema.additionalProperties, v, `${path}.${k}`, errors);
    }
  }
  return errors;
}

// Why a path in an idea folder never goes out, or null when it can. A folder's path ends with "/".
export const PRIVATE_FILES = ["distill-notes.md"];
export function neverPublished(path) {
  const parts = path.split("/");
  if (PRIVATE_FILES.includes(path)) return "the distiller's private notes";
  if (parts.some((p) => p.startsWith("."))) return "hidden file";
  if (parts.slice(0, -1).some((p) => p.endsWith(".work"))) return "work files";
  return null;
}

// An idea folder's files as sorted paths relative to dir with "/": files go out (rebuild reports
// included), left never does, as [{ path, why }]. A folder left out is one entry, "<folder>/".
export function sortFiles(dir) {
  const files = [], left = [];
  const walk = (rel) => {
    for (const n of readdirSync(join(dir, rel))) {
      if (n === ".DS_Store") continue;
      const hidden = n.startsWith(".") && neverPublished(rel + n);
      const folder = !hidden && statSync(join(dir, rel, n)).isDirectory();
      const path = rel + n + (folder ? "/" : "");
      const why = hidden || neverPublished(path);
      if (why) left.push({ path, why });
      else if (folder) walk(path);
      else files.push(path);
    }
  };
  walk("");
  return { files: files.sort(), left: left.sort((a, b) => (a.path < b.path ? -1 : 1)) };
}
export const publishedFiles = (dir) => sortFiles(dir).files;

// Publishing helpers, shared by `buildfrom publish` and the hub's browser upload.
// Files the idea's own fields point at: they always go out with it.
export function requiredFiles(meta, files) {
  const refs = ["IDEA.md", meta.cover, meta["cover-still"], meta.sample, "files/sample.schema.json", "files/sample.check.mjs",
    ...(meta.surfaces ?? []).map((s) => surfaceOf(s).file), ...(meta.assets ?? []).map((a) => a.key)].filter((r) => r && typeof r === "string").map((r) => r.replace(/^\.\//, ""));
  return new Set(files.filter((f) => refs.some((r) => f === r || (r.endsWith("/") ? f.startsWith(r) : f.startsWith(r + "/")))));
}
export const isNewer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
export const nextVersion = (v, part) => {
  const [a, b, p] = v.split(".").map(Number);
  return part === "major" ? `${a + 1}.0.0` : part === "minor" ? `${a}.${b + 1}.0` : `${a}.${b}.${p + 1}`;
};
export const setField = (md, field, value) => md.replace(new RegExp(`^${field}: .*$`, "m"), `${field}: ${value}`);
// The card's three fields (cover, cover-still, card) set or, where a value is missing, taken out. Only in the
// frontmatter: the text below may have a line that starts with "card:" too.
export function setCard(md, values) {
  const eol = md.includes("\r\n") ? "\r\n" : "\n", lines = md.split(/\r?\n/);
  for (const field of ["cover", "cover-still", "card"]) {
    const end = lines.indexOf("---", 1), at = lines.findIndex((l, i) => i < end && l.startsWith(`${field}:`)), value = values[field];
    if (at >= 0) lines.splice(at, 1, ...(value ? [`${field}: ${value}`] : []));
    else if (value) lines.splice(end, 0, `${field}: ${value}`);
  }
  return lines.join(eol);
}
// The one-line changelog note (changes:), set, replaced, or removed when note is empty.
export function setChanges(md, note) {
  note = String(note ?? "").replace(/\s+/g, " ").replace(/#/g, "no.").trim();
  if (note && /^changes: /m.test(md)) return setField(md, "changes", note);
  if (note) return md.replace(/^version: .*$/m, (l) => `${l}\nchanges: ${note}`);
  return md.replace(/^changes: .*\n/m, "");
}

// A part copies what it uses from its core's ## Contract into ### From the core (FORMAT.md "Parts").
const fromTheCore = (body) => /^## Contract\n(?:(?!^## )[\s\S])*?^### From the core\s*$/m.test(body);

// Files read as text, which must be UTF-8. Others (images, archives) aren't checked.
export const TEXT = /\.(md|txt|json|jsonl|csv|tsv|ya?ml|toml|xml|html?|css|svg|m?js|cjs|ts|py|sh|sql|log)$/i;
export function notUtf8(dir) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  return publishedFiles(dir).filter((f) => TEXT.test(f)).filter((f) => { try { decoder.decode(readFileSync(join(dir, f))); return false; } catch { return true; } });
}

// "?" where a character was most likely lost when a file was saved in the wrong encoding (Windows
// PowerShell writes "?" for every character its code page lacks): inside a word or number
// ("Ger?t", "0?10"), opening a word ("?6.4"), or alone between words before a small letter or a
// digit ("the panel ? which"; French puts a space before every question mark: "Vraiment ? Oui").
// Code, links, paths and query strings are left out, where "?" is a query. Returns [{ line, text }].
export function lostCharacters(text) {
  const out = [];
  let fenced = false;
  String(text).split("\n").forEach((raw, i) => {
    if (/^\s*(```|~~~)/.test(raw)) { fenced = !fenced; return; }
    if (fenced) return;
    const blank = (x) => " ".repeat(x.length); // same length, so a match points into raw
    const line = raw.replace(/`[^`]*`/g, blank).replace(/\]\([^)]*\)/g, blank).replace(/<[^>\s]+>/g, blank).replace(/\S*[/=]\S*/g, blank);
    const m = line.match(/[\p{L}\p{N}]\?[\p{L}\p{N}]|(^|\s)\?[\p{L}\p{N}]|[\p{L}\p{N}] \? [\p{Ll}\p{N}]/u);
    if (m) out.push({ line: i + 1, text: raw.slice(Math.max(0, m.index - 25), m.index + 30).replace(/\s+/g, " ").trim() });
  });
  return out;
}

// What an idea should still fix, as strings: it passes without these, but readers see "not declared".
export function warnings(meta, body = "") {
  const lost = lostCharacters([meta.title, meta.summary, meta.card].filter(Boolean).join("\n") + "\n" + body);
  const encoding = lost.length ? [`text: "?" where a character may have been lost when a file was saved (${lost.slice(0, 2).map((l) => `"${l.text}"`).join(", ")}${lost.length > 2 ? `, ${lost.length - 2} more` : ""}): save the idea's files as UTF-8 and write the characters again`] : [];
  const out = [...encoding];
  if (meta.level === "whole" || meta.level === "core") return out; // check() fails the rest instead
  out.push(...DECLARED.filter((k) => meta[k] === undefined).map((k) => `frontmatter: no ${k}, so readers see "not declared" (write ${k}: [] when none)`));
  if ([].concat(meta.extends ?? []).length && !fromTheCore(body)) out.push("a part names what it uses from its core under ## Contract, ### From the core");
  return out;
}

// Every problem with an idea folder, as strings. Empty means it passes.
// runSampleCheck: false skips files/sample.check.mjs (the author's code), as a server must.
export async function check(dir, { runSampleCheck = true } = {}) {
  const errors = [];
  const inside = (p) => { const r = relative(resolve(dir), resolve(dir, p)); return r && !r.startsWith("..") && !isAbsolute(r); };
  const ideaPath = join(dir, "IDEA.md");
  if (!existsSync(ideaPath)) return [`no IDEA.md in ${dir}`];
  const broken = notUtf8(dir);
  if (broken.length) errors.push(...broken.map((f) => `${f}: not UTF-8 text. Save it as UTF-8 (on Windows, PowerShell's Set-Content and Out-File may save it in another encoding)`));
  if (broken.includes("IDEA.md")) return errors;
  let meta, body;
  const md = readFileSync(ideaPath, "utf8");
  try { ({ meta, body } = parse(md)); } catch (e) { return [`IDEA.md: ${e.message}`]; }

  for (const k of REQUIRED_META) if (meta[k] == null || meta[k] === "") errors.push(`frontmatter: missing ${k}`);
  if (meta.spec && !SPECS.includes(meta.spec)) errors.push(`frontmatter: spec is ${meta.spec}, expected ${SPECS[0]}`);
  for (const [field, { max, values }] of Object.entries(VOCABULARY)) {
    const given = meta[field] == null || meta[field] === "" ? [] : [].concat(meta[field]);
    if (!given.length) { if (meta.spec === "idea/0.6") errors.push(`frontmatter: missing ${field} (one or more of: ${values.join(", ")})`); continue; }
    if (given.length > max) errors.push(`frontmatter: ${field} takes at most ${max} values, got ${given.length}`);
    for (const v of given) if (!values.includes(v)) errors.push(`frontmatter: ${field} ${v} is not one of ${values.join(", ")}`);
    if (new Set(given).size < given.length) errors.push(`frontmatter: ${field} lists a value twice`);
  }
  if (meta.id && !/^[\w-]+\/[\w-]+$/.test(meta.id)) errors.push(`frontmatter: id must be author/name, got ${meta.id}`);
  if (meta.version && !/^\d+\.\d+\.\d+$/.test(meta.version)) errors.push("frontmatter: version must be semver");
  if (meta.level && !LEVELS.includes(meta.level)) errors.push(`frontmatter: level must be one of ${LEVELS.join(", ")}`);
  if (meta.origin && !ORIGINS.includes(meta.origin)) errors.push(`frontmatter: origin must be one of ${ORIGINS.join(", ")}`);
  for (const e of [].concat(meta.extends ?? [])) if (!/^[\w-]+\/[\w-]+@\d+\.\d+\.\d+$/.test(e)) errors.push(`frontmatter: extends needs author/name@version, got ${e}`);
  if (meta["sample-now"] && Number.isNaN(Date.parse(meta["sample-now"]))) errors.push("frontmatter: sample-now is not a date");
  const full = meta.level === "whole" || meta.level === "core";
  if (full && !meta.surfaces?.length) errors.push(`frontmatter: a ${meta.level} idea lists its surfaces`);
  if (full) for (const k of DECLARED) if (meta[k] === undefined) errors.push(`frontmatter: missing ${k} (write ${k}: [] when none)`);
  const extendsList = [].concat(meta.extends ?? []);
  if (full && extendsList.length && !fromTheCore(body)) errors.push("a part copies what it uses from its core's contract under ## Contract, ### From the core");
  if (meta.verified) {
    if (typeof meta.verified !== "string" || !/^\d+\.\d+\.\d+,\s*\d{4}-\d{2}-\d{2},.*\bacceptance\s+\d/.test(meta.verified)) errors.push("frontmatter: verified is only for a rebuild that was scored: <version>, <date>, <level>, acceptance <passed>/<total>, <n> rebuilds. Leave it out when the idea isn't tested yet");
    const on = String(meta.verified).match(/,\s*on\s+(\S+)\s*$/)?.[1];
    if (extendsList.length && !on) errors.push(`frontmatter: a part's verified names the core version it was rebuilt on: verified: …, on ${extendsList[0]}`);
    if (on && !extendsList.includes(on)) errors.push(`frontmatter: verified is on ${on}, which is not in extends`);
  }

  const found = [...body.matchAll(/^## (.+)$/gm)].map((x) => x[1].trim());
  for (const f of found) if (!NAMES.includes(f)) errors.push(`section "${f}" is not in the format`);
  const missing = requiredSections(meta).filter((s) => !found.includes(s));
  if (missing.length) errors.push(`sections missing for level ${meta.level}${meta.origin === "spike" ? ", origin spike" : ""}: ${missing.join(", ")}`);
  const order = found.filter((s) => NAMES.includes(s));
  const sorted = [...order].sort((x, y) => NAMES.indexOf(x) - NAMES.indexOf(y));
  if (order.join("|") !== sorted.join("|")) errors.push(`sections out of order: ${order.join(", ")}`);
  if (found.includes("Beyond the core") && meta.level !== "core") errors.push("## Beyond the core belongs to core ideas only");

  const options = new Set((meta.options ?? []).map((o) => o.key));
  const surfaces = new Map();
  for (const s of (Array.isArray(meta.surfaces) ? meta.surfaces : []).map(surfaceOf)) {
    if (!s.kind) { errors.push(`surface ${s.id}: must be "<kind> — <example file> — <what it shows>"`); continue; }
    if (surfaces.has(s.id)) errors.push(`surface ${s.id}: listed twice`);
    surfaces.set(s.id, s);
    if (s.option && !options.has(s.option)) errors.push(`surface ${s.id}: unknown option ${s.option}`);
    if (!inside(s.file)) errors.push(`surface ${s.id}: example ${s.file} is outside the idea`);
    else if (!existsSync(join(dir, s.file))) errors.push(`surface ${s.id}: example ${s.file} missing`);
  }
  for (const tag of body.matchAll(/\[option:\s*([\w-]+)\]/g)) if (!options.has(tag[1])) errors.push(`text: unknown option ${tag[1]}`);
  if (meta.hardware !== undefined && !Array.isArray(meta.hardware)) errors.push("frontmatter: hardware is a list of `- <kind>: <what>` lines; leave it out when none");
  for (const h of (Array.isArray(meta.hardware) ? meta.hardware : []).map(hardwareOf)) {
    if (!h.kind) { errors.push(`hardware ${h.text}: write it as - <kind>: <what>, with a kind from ${HARDWARE.join(", ")}`); continue; }
    if (!HARDWARE.includes(h.kind)) errors.push(`hardware ${h.kind}: not one of ${HARDWARE.join(", ")}`);
    if (!h.text) errors.push(`hardware ${h.kind}: say what it is (the device, what the build talks to, the models it was tried on)`);
    if (h.option && !options.has(h.option)) errors.push(`hardware ${h.kind}: unknown option ${h.option}`);
  }
  const tried = meta["tried-on"];
  if (tried !== undefined) {
    if (!Array.isArray(tried) || tried.some((t) => typeof t !== "string")) errors.push("frontmatter: tried-on is a list on one line, such as tried-on: [an iPad, a browser]; leave it out when it wasn't tried");
    else {
      if (tried.length > 6) errors.push(`frontmatter: tried-on takes at most 6 values, got ${tried.length}`);
      for (const t of tried) if (t.length > 40 || /^(on|in|only|tried)\b/i.test(t)) errors.push(`frontmatter: tried-on "${t}": only the name of a device or system, at most 40 characters, such as an iPad, Android or a browser`);
      if (new Set(tried.map((t) => t.toLowerCase())).size < tried.length) errors.push("frontmatter: tried-on lists a value twice");
      if (tried.length && meta.origin === "none" && !meta.verified) errors.push("frontmatter: tried-on is for software that ran, and this idea has no original and no scored rebuild. Leave it out");
    }
  }
  for (const a of meta.actions ?? []) for (const t of a.value.matchAll(/\[option:\s*([\w-]+)\]/g)) if (!options.has(t[1])) errors.push(`action: unknown option ${t[1]}`);

  if (found.includes("Acceptance")) {
    const accept = body.match(/^## Acceptance\n([\s\S]*?)(?=^## |$(?![\s\S]))/m)?.[1] ?? "";
    const statements = [...accept.matchAll(/^(\d+)\.\s+(.*)$/gm)];
    if (!statements.length) errors.push("acceptance: no numbered statements");
    for (const [, n, text] of statements) {
      if (!/\[(surface: [\w-]+|test|live)\]/.test(text)) errors.push(`acceptance ${n}: needs [surface: <id>], [test] or [live]`);
      for (const v of text.matchAll(/\[surface: ([\w-]+)\]/g)) if (!surfaces.has(v[1])) errors.push(`acceptance ${n}: surface ${v[1]} is not listed`);
    }
  }

  for (const a of meta.assets ?? []) {
    if (!inside(a.key)) errors.push(`asset ${a.key}: outside the idea`);
    else if (!existsSync(join(dir, a.key))) errors.push(`asset ${a.key}: file missing`);
    if (!a.value) errors.push(`asset ${a.key}: needs its licence`);
  }

  for (const k of ["cover", "cover-still", "card"]) if (Array.isArray(meta[k])) errors.push(`frontmatter: ${k} needs one value on its own line; leave it out when there is none`);
  const one = (k) => (typeof meta[k] === "string" ? meta[k] : null), cover = one("cover"), still = one("cover-still");
  for (const [k, path] of [["cover", cover], ["cover-still", still]]) {
    if (!path) continue;
    if (!inside(path)) errors.push(`${k}: ${path} is outside the idea`);
    else if (!existsSync(join(dir, path)) || !statSync(join(dir, path)).isFile()) errors.push(`${k}: ${path} is missing. Add the file, or leave ${k} out`);
    else if (neverPublished(path.replace(/^\.\//, ""))) errors.push(`${k}: ${path} is never published (${neverPublished(path.replace(/^\.\//, ""))}). Move it, for example to files/`);
    else { const wrong = coverProblem(path, readFileSync(join(dir, path)), { still: k === "cover-still" }); if (wrong) errors.push(`${k}: ${wrong}`); }
  }
  if (cover && isVideo(cover) && !still) errors.push(`cover: a video needs a still picture for the moment before it plays. Name one: cover-still: ${cover.replace(/\.mp4$/i, ".png")}`);
  if (still && !(cover && isVideo(cover))) errors.push("cover-still: only goes with a video as cover. For a picture, write cover: alone");
  if (/^card:.*\s#\S/m.test(md.slice(0, md.length - body.length))) errors.push('card: the sentence is cut off at " #", which starts a comment. Write it without the #');
  if (one("card")) { const wrong = sentenceProblem(one("card")); if (wrong) errors.push(wrong); }

  if (meta.sample && !inside(meta.sample)) errors.push(`sample ${meta.sample}: outside the idea`);
  else if (meta.sample) {
    const samplePath = join(dir, meta.sample);
    if (!existsSync(samplePath)) errors.push(`sample ${meta.sample}: missing`);
    else if (samplePath.endsWith(".json")) {
      const schemaPath = join(dir, "files/sample.schema.json");
      let sample;
      try { sample = JSON.parse(readFileSync(samplePath, "utf8")); } catch (e) { errors.push(`sample: not valid JSON (${e.message})`); }
      if (sample !== undefined) {
        if (!existsSync(schemaPath)) errors.push("files/sample.schema.json: a JSON sample needs a schema");
        else {
          let schema;
          try { schema = JSON.parse(readFileSync(schemaPath, "utf8")); } catch (e) { errors.push(`files/sample.schema.json: not valid JSON (${e.message})`); }
          if (schema) for (const e of validate(schema, sample)) errors.push(`sample: ${e}`);
        }
      }
    }
    const checker = join(dir, "files/sample.check.mjs");
    if (runSampleCheck && existsSync(checker)) {
      const sample = samplePath.endsWith(".json") && existsSync(samplePath) ? JSON.parse(readFileSync(samplePath, "utf8")) : samplePath;
      const { default: run } = await import(`${pathToFileURL(checker).href}?t=${statSync(checker).mtimeMs}`);
      for (const e of await run(sample, { meta, dir })) errors.push(`sample check: ${e}`);
    }
  }
  return errors;
}
