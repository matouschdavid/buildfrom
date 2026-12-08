// On a pull request: if it changes a file the npm package ships, package.json must carry a higher
// version than the base branch, so the next release (publish.yml) publishes it. README.md alone doesn't count: a docs
// change reaches npm with the next release. Usage: node check-version.mjs <base ref>
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "origin/main";
const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const changed = run("git", ["diff", "--name-only", `${base}...HEAD`]).split("\n").filter(Boolean);
const shipped = new Set(JSON.parse(run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"]))[0].files.map((f) => f.path));
const hits = changed.filter((f) => shipped.has(f) && f !== "README.md");
if (!hits.length) {
  console.log("No file the package ships changed: no new version needed.");
  process.exit(0);
}
const parts = (v) => v.split(".").map(Number);
const newer = (a, b) => { const [x, y] = [parts(a), parts(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const was = JSON.parse(run("git", ["show", `${base}:package.json`])).version;
const now = JSON.parse(readFileSync("package.json", "utf8")).version;
if (!newer(now, was)) {
  console.log(`::error::This PR changes what the package ships (${hits.join(", ")}) but package.json says ${now}, not higher than ${was}. ` +
    `Raise it: npm version patch|minor|major --no-git-tag-version`);
  process.exit(1);
}
console.log(`Ships ${hits.length} changed file${hits.length === 1 ? "" : "s"}; ${was} → ${now} is published with the next release.`);
