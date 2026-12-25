#!/usr/bin/env node
// Checks an idea folder against the format (v0.6; v0.5 still passes). Usage: node tools/check-idea.mjs <idea dir>
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { check, warnings, parse } from "./idea.mjs";
import { pathWarnings } from "./publish.mjs";

const dir = process.argv[2];
if (!dir) { console.error("usage: node tools/check-idea.mjs <idea dir>"); process.exit(2); }
const errors = await check(resolve(dir));
if (errors.length) {
  console.error(`${errors.length} problem${errors.length === 1 ? "" : "s"}:`);
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}
const { meta, body } = parse(readFileSync(join(resolve(dir), "IDEA.md"), "utf8"));
for (const w of [...warnings(meta, body), ...pathWarnings(resolve(dir))]) console.log(`warning: ${w}`);
console.log("ok");
