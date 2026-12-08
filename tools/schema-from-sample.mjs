#!/usr/bin/env node
// Drafts files/sample.schema.json from a sample: types, required fields, item shapes, and enums for short
// string fields with few values. The distiller then tightens it by hand (ranges, patterns, optional fields).
// Usage: node tools/schema-from-sample.mjs <sample.json> [--enum-max 6] > files/sample.schema.json
import { readFileSync } from "node:fs";

const [path, flag, n] = process.argv.slice(2);
if (!path) { console.error("usage: schema-from-sample.mjs <sample.json> [--enum-max 6]"); process.exit(2); }
const ENUM_MAX = flag === "--enum-max" ? Number(n) : 6;
const sample = JSON.parse(readFileSync(path, "utf8"));

const kind = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : Number.isInteger(v) ? "integer" : typeof v);

// Merge every value seen at one path into one schema.
function infer(values, key = "") {
  const kinds = [...new Set(values.map(kind))];
  const schema = {};
  const nonNull = kinds.filter((k) => k !== "null");
  const types = nonNull.includes("number") ? nonNull.filter((k) => k !== "integer") : nonNull;
  schema.type = kinds.includes("null") ? [...types, "null"] : types.length === 1 ? types[0] : types;
  const objs = values.filter((v) => kind(v) === "object");
  if (objs.length) {
    // Objects keyed by ids (byPlace, shares, ships) become additionalProperties maps.
    const keys = [...new Set(objs.flatMap(Object.keys))];
    const mapLike = /^(byPlace|shares|ships|districts)$/.test(key) || (keys.length > 3 && keys.every((k) => /^[a-z][\w-]*$/.test(k)) && objs.every((o) => new Set(Object.values(o).map(kind)).size === 1) && /s$|Place$/.test(key));
    if (mapLike) {
      schema.additionalProperties = infer(objs.flatMap(Object.values));
    } else {
      schema.properties = Object.fromEntries(keys.map((k) => [k, infer(objs.filter((o) => k in o).map((o) => o[k]), k)]));
      schema.required = keys.filter((k) => objs.every((o) => k in o));
    }
  }
  const arrs = values.filter((v) => kind(v) === "array");
  if (arrs.length) {
    const items = arrs.flat();
    if (items.length) schema.items = infer(items, key);
  }
  const strs = values.filter((v) => typeof v === "string");
  if (strs.length && strs.every((s) => /^\d{4}-\d{2}-\d{2}T/.test(s))) schema.pattern = "^\\d{4}-\\d{2}-\\d{2}T";
  else if (strs.length >= 3) {
    const distinct = [...new Set(strs)];
    if (distinct.length <= ENUM_MAX && distinct.every((s) => s.length <= 20 && !/\s/.test(s))) schema.enum = [...distinct, ...(kinds.includes("null") ? [null] : [])];
  }
  return schema;
}

process.stdout.write(`${JSON.stringify({ $comment: "Drafted by tools/schema-from-sample.mjs; tighten by hand.", ...infer([sample]) }, null, 1)}\n`);
