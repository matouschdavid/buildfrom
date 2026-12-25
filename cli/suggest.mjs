// What to say instead of an error: the landing page's made-up example (example/*), an idea that
// isn't there, a word that isn't a command.
import { api } from "./hub.mjs";

// How the user ran us, so a suggested command can be copied as is.
export const self = () => (process.env.npm_command === "exec" ? "npx buildfrom" : "buildfrom");

export function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// The ref (author/name) closest to word, case ignored: a bare word is compared with each name, a
// ref also whole (another author's idea of the same name counts one more). null when none is close
// enough to be a typo.
export function closest(word, refs) {
  const w = String(word).toLowerCase(), ref = w.includes("/"), wName = w.split("/").pop();
  const score = (r) => { const lr = r.toLowerCase(), name = lr.split("/").pop(); return ref ? Math.min(distance(w, lr), distance(wName, name) + 1) : distance(w, name); };
  let best = null, bestD = Infinity;
  for (const r of refs) { const d = score(r); if (d < bestD) { best = r; bestD = d; } }
  return best && bestD <= Math.max(1, Math.floor(wName.length / 3)) + (ref ? 1 : 0) ? best : null;
}

const ideas = async (hub) => {
  try {
    const r = await api(hub, "/api/ideas");
    const list = r.ok ? await r.json() : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
};
const browse = (hub, word) => `${hub}/browse${word ? `?q=${encodeURIComponent(word)}` : ""}`;

// example/<anything>: the made-up idea on the landing page. Points to three real ones.
export async function example(hub, ref) {
  const all = await ideas(hub);
  const three = [...all.filter((i) => i.verified), ...all.filter((i) => !i.verified)].slice(0, 3);
  const lines = [`${ref} is the made-up example from the ${new URL(hub).host} landing page. It isn't a real idea, so there's nothing to build.`];
  if (three.length) {
    lines.push("", "Try a real one:");
    const width = Math.max(...three.map((i) => i.id.length));
    for (const i of three) lines.push(`  ${self()} ${i.id.padEnd(width)}   ${i.title}${i.verified ? " · Author-verified" : ""}`);
  }
  lines.push("", `All ideas: ${browse(hub)}`);
  return lines.join("\n");
}

// The idea the user probably meant by word (a ref or a bare name), and where to search for it.
export async function didYouMean(hub, word) {
  const ref = closest(word, (await ideas(hub)).map((i) => i.id));
  const q = String(word).split("/").pop();
  return [ref ? `Did you mean:  ${self()} ${ref}` : null, `Search:        ${browse(hub, q)}`].filter(Boolean).join("\n");
}
