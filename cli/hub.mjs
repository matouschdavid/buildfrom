// Which hub, and the token for it: ~/.config/buildfrom/credentials.json, readable by you only.
import { readFileSync, writeFileSync, mkdirSync, chmodSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { request as http } from "node:http";
import { request as https } from "node:https";

export const DEFAULT_HUB = "https://buildfrom.dev";
const DIR = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "buildfrom");
const FILE = join(DIR, "credentials.json");

// BUILDFROM_URL, BUILDFROM_TOKEN, BUILDFROM_NO_BROWSER; the IDEAHUB_* names from before the rename still work.
export const envVar = (name) => process.env[`BUILDFROM_${name}`] ? `BUILDFROM_${name}` : process.env[`IDEAHUB_${name}`] ? `IDEAHUB_${name}` : null;
export const env = (name) => { const v = envVar(name); return v ? process.env[v] : undefined; };

export const hubUrl = (opt) => (opt || env("URL") || DEFAULT_HUB).replace(/\/$/, "");

const readAll = () => { try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return {}; } };
const OLD_HUB = "https://ideahub-8df7a.web.app"; // the address before buildfrom.dev; it serves the same accounts
export function credentials(hub) {
  if (env("TOKEN")) return { token: env("TOKEN") };
  const all = readAll();
  return all[hub] ?? (hub === DEFAULT_HUB ? all[OLD_HUB] : undefined);
}
export function saveCredentials(hub, value) {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const all = readAll();
  all[hub] = value;
  writeFileSync(FILE, JSON.stringify(all, null, 2) + "\n", { mode: 0o600 });
  chmodSync(FILE, 0o600);
  return FILE;
}
export const credentialsFile = () => (existsSync(FILE) ? FILE : null);

export class HubError extends Error {}
const unreachable = (hub, e) => new HubError(`Can't reach ${hub}: ${e.cause?.code ?? e.code ?? e.message}`);
export async function api(hub, path, { method = "GET", token, body } = {}) {
  const res = await fetch(hub + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch((e) => { throw unreachable(hub, e); });
  return res;
}

// Posts JSON and calls onSent(bytes) as the connection takes them, which fetch can't tell. Resolves to { status, data }.
export async function send(hub, path, { token, body, onSent, patience = 300e3 }) {
  const url = new URL(hub + path), req = (url.protocol === "https:" ? https : http)(url, {
    method: "POST", headers: { "Content-Type": "application/json", "Content-Length": body.length, Authorization: `Bearer ${token}` },
  });
  req.setTimeout(patience, () => req.destroy(new Error("no answer"))); // nothing moved for that long
  let over = false;
  const answer = new Promise((done, fail) => { req.on("response", done); req.on("error", fail); }).finally(() => { over = true; });
  answer.catch(() => {});
  try {
    // A refusal can come before everything is sent.
    for (let at = 0; at < body.length && !over; at += 65536) {
      const part = body.subarray(at, at + 65536);
      await Promise.race([new Promise((next) => req.write(part, next)), answer]);
      if (!over) onSent(at + part.length);
    }
    if (!over) req.end();
    const res = await answer;
    let text = "";
    for await (const chunk of res.setEncoding("utf8")) text += chunk;
    let data = {};
    try { data = JSON.parse(text); } catch {}
    return { status: res.statusCode, data };
  } catch (e) { throw unreachable(hub, e); } finally { req.destroy(); }
}
