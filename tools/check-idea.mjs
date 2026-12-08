#!/usr/bin/env node
// Checks an idea folder against the format (v0.5). Usage: node tools/check-idea.mjs <idea dir>
import { resolve } from "node:path";
import { check } from "./idea.mjs";

const dir = process.argv[2];
if (!dir) { console.error("usage: node tools/check-idea.mjs <idea dir>"); process.exit(2); }
const errors = await check(resolve(dir));
if (errors.length) {
  console.error(`${errors.length} problem${errors.length === 1 ? "" : "s"}:`);
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}
console.log("ok");
