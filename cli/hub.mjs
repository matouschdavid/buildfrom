// Which hub, and the token for it: ~/.config/buildfrom/credentials.json, readable by you only.
import { readFileSync, writeFileSync, mkdirSync, chmodSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

export const DEFAULT_HUB = "https://ideahub-8df7a.web.app";
const DIR = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "buildfrom");
const FILE = join(DIR, "credentials.json");

export const hubUrl = (opt) => (opt || process.env.IDEAHUB_URL || DEFAULT_HUB).replace(/\/$/, "");

const readAll = () => { try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return {}; } };
export function credentials(hub) {
  if (process.env.IDEAHUB_TOKEN) return { token: process.env.IDEAHUB_TOKEN };
  return readAll()[hub];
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
