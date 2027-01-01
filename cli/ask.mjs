// Terminal questions. With --yes, or when stdin isn't a terminal, every question takes its default,
// so agents and scripts can run the same commands.
import { createInterface } from "node:readline/promises";

let rl = null;
export const state = { yes: false };
const interactive = () => !state.yes && process.stdin.isTTY;
const line = async (q) => {
  rl ??= createInterface({ input: process.stdin, output: process.stdout });
  return (await rl.question(q)).trim();
};
export const close = () => { rl?.close(); rl = null; };

export const c = {
  bold: (s) => (process.stdout.isTTY ? `\x1b[1m${s}\x1b[22m` : s),
  dim: (s) => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[22m` : s),
  green: (s) => (process.stdout.isTTY ? `\x1b[32m${s}\x1b[39m` : s),
  yellow: (s) => (process.stdout.isTTY ? `\x1b[33m${s}\x1b[39m` : s),
};

// One line that is drawn over, in a terminal only: everything else gets the plain lines its caller prints.
export const live = () => !!process.stdout.isTTY && process.env.TERM !== "dumb";
export const draw = (s = "") => process.stdout.write(`\r\x1b[2K${s.slice(0, (process.stdout.columns || 80) - 1).replace(/█+/, c.green)}`);

export async function text(question, def = "") {
  if (!interactive()) return def;
  const a = await line(`? ${question}${def ? c.dim(` (${def})`) : ""} `);
  return a || def;
}

export async function confirm(question, def = true) {
  if (!interactive()) return def;
  for (;;) {
    const a = (await line(`? ${question} ${c.dim(def ? "(Y/n)" : "(y/N)")} `)).toLowerCase();
    if (!a) return def;
    if (["y", "yes"].includes(a)) return true;
    if (["n", "no"].includes(a)) return false;
  }
}

// choices: [{ label, value }]; returns the value.
export async function choose(question, choices, def = 0) {
  if (!interactive()) return choices[def].value;
  console.log(`? ${question}`);
  choices.forEach((ch, i) => console.log(`  ${i + 1}. ${ch.label}${i === def ? c.dim("  (default)") : ""}`));
  for (;;) {
    const a = await line(c.dim("  number: "));
    if (!a) return choices[def].value;
    const n = Number(a);
    if (Number.isInteger(n) && n >= 1 && n <= choices.length) return choices[n - 1].value;
  }
}
