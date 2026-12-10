// Which hub, and the token for it: ~/.config/buildfrom/credentials.json, readable by you only.
import { readFileSync, writeFileSync, mkdirSync, chmodSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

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
export async function api(hub, path, { method = "GET", token, body } = {}) {
  const res = await fetch(hub + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch((e) => { throw new HubError(`Can't reach ${hub}: ${e.cause?.code ?? e.message}`); });
  return res;
}
