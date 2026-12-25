#!/usr/bin/env node
// Publishes an idea folder to a buildfrom hub.
// Usage: BUILDFROM_TOKEN=ih_… node tools/publish.mjs <idea dir> [--hub http://localhost:4280] [--dry-run] [--yes]
// Runs the format's checks, leaves out what never goes out (neverPublished in idea.mjs), and stops when text files
// contain paths from this machine or email addresses (--yes publishes anyway).
import { readFileSync } from "node:fs";
import { join, resolve, extname, basename } from "node:path";
import { homedir } from "node:os";
import { check, parse, publishedFiles, warnings, TEXT } from "./idea.mjs";

// /Users/ana, /home/ana, C:\Users\ana, also as JSON escapes it (C:\\Users\\ana) or with slashes (C:/Users/ana).
const LOCAL_PATH = /(?:[A-Za-z]:(?:\\{1,2}|\/)[Uu]sers(?:\\{1,2}|\/)|\/(?:Users|home)\/)[A-Za-z0-9._-]+/g;

// Bounded, so a long run without an "@" (hex, base64url) doesn't take quadratic time.
const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// LICENSE, OFL.txt, and one named after what it covers: VT323-OFL.txt, Inter-LICENSE.txt.
const LICENCE = /^(?:(?:.+-)?(?:licen[cs]e|copying|ofl)|.+_ofl)(?:\.(?:md|txt|rst))?$/i;

// Strings that usually mean something private slipped into an idea.
export function privacyFindings(dir, files) {
  const home = homedir();
  const rules = [
    [LOCAL_PATH, "a path on someone's machine"],
    [EMAIL, "an email address"],
    [/\b(?:sk-ant-|ghp_|gho_|github_pat_|xox[bp]-|AKIA)[A-Za-z0-9_-]{8,}/g, "something that looks like a secret"],
  ];
  const allowed = /(?:@example\.(?:com|org|net)|noreply@|@users\.noreply\.github\.com)/i;
  const out = [];
  for (const f of files) {
    const data = readFileSync(join(dir, f));
    const utf16 = data[0] === 0xff && data[1] === 0xfe ? "utf-16le" : data[0] === 0xfe && data[1] === 0xff ? "utf-16be" : null;
    // Binary. Without an extension it's still read: a compiled program holds the paths it was built from.
    if (!utf16 && extname(f) && !TEXT.test(f) && data.includes(0)) continue;
    const licence = LICENCE.test(basename(f)); // names its authors, often with an email address
    const lines = new TextDecoder(utf16 ?? "utf-8").decode(data).split("\n");
    lines.forEach((line, i) => {
      if (line.includes(home)) out.push(`${f}:${i + 1}: your home folder`);
      for (const [re, what] of rules) if (!(licence && re === EMAIL)) for (const m of line.matchAll(re)) if (!allowed.test(m[0])) out.push(`${f}:${i + 1}: ${what} (${m[0].slice(0, 60)})`);
    });
  }
  return [...new Set(out)];
}

// What `buildfrom check` warns about while an idea is being written: local paths in the files that go out.
export const pathWarnings = (dir) => privacyFindings(dir, publishedFiles(dir))
  .filter((f) => f.includes(": a path on someone's machine ("))
  .map((f) => `${f}: write it relative to the project`);

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const flag = (n) => args.includes(n);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const dirArg = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--hub");
  if (!dirArg) { console.error("usage: node tools/publish.mjs <idea dir> [--hub <url>] [--dry-run] [--yes]"); process.exit(2); }
  const dir = resolve(dirArg);
  const hub = (opt("--hub") ?? process.env.BUILDFROM_URL ?? process.env.IDEAHUB_URL ?? "http://localhost:4280").replace(/\/$/, "");

  const errors = await check(dir);
  if (errors.length) { console.error("The idea fails its checks:"); for (const e of errors) console.error(`- ${e}`); process.exit(1); }
  const { meta, body } = parse(readFileSync(join(dir, "IDEA.md"), "utf8"));
  for (const w of warnings(meta, body)) console.error(`warning: ${w}`);
  const files = publishedFiles(dir);
  const findings = privacyFindings(dir, files);
  const bytes = files.reduce((n, f) => n + readFileSync(join(dir, f)).length, 0);
  console.log(`${meta.id}@${meta.version} (${meta.level}, ${meta.origin}): ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB → ${hub}`);
  if (findings.length) {
    console.error(`\nPossibly private, check before publishing (${findings.length}):`);
    for (const f of findings.slice(0, 40)) console.error(`- ${f}`);
    if (findings.length > 40) console.error(`- … and ${findings.length - 40} more`);
    if (!flag("--yes")) { console.error("\nFix them, or publish anyway with --yes."); process.exit(1); }
  }
  if (flag("--dry-run")) { for (const f of files) console.log(`  ${f}`); console.log("Dry run: nothing published."); process.exit(0); }

  const token = process.env.BUILDFROM_TOKEN ?? process.env.IDEAHUB_TOKEN;
  if (!token) { console.error(`No BUILDFROM_TOKEN. Create one at ${hub}/account.`); process.exit(1); }
  const res = await fetch(`${hub}/api/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ files: files.map((f) => ({ path: f, data: readFileSync(join(dir, f)).toString("base64") })) }),
  }).catch((e) => { console.error(`Can't reach ${hub}: ${e.cause?.code ?? e.message}`); process.exit(1); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Not published (${res.status}): ${data.error ?? res.statusText}`);
    for (const e of data.errors ?? []) console.error(`- ${e}`);
    process.exit(1);
  }
  console.log(`Published ${data.ref}\n${data.url}`);
}
