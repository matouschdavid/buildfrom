#!/usr/bin/env node
// buildfrom: build your own version of someone's software from their idea on buildfrom.dev; share yours.
import { readFileSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { hubUrl, credentials, HubError } from "../cli/hub.mjs";
import { state, close } from "../cli/ask.mjs";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const HELP = `buildfrom: build your own version of someone's software from their idea on buildfrom.dev.

  buildfrom <author/name>[@version]       answer the idea's questions, start building (also: get)
  buildfrom distill                       install the distill-idea skill for your coding agents
  buildfrom publish [idea folder]         publish an idea (signs you in if needed)
  buildfrom login                         sign this terminal in (no token to copy)
  buildfrom whoami

For the distill skill:
  buildfrom card <idea folder>            show the author suggestions for the idea's card, to pick one
  buildfrom cover <kind> <texts>          make a picture or video for the card (without texts: how)
  buildfrom check <idea folder>           does the idea follow the format?
  buildfrom prompt <idea folder>          the prompt a builder's agent gets
  buildfrom schema <sample.json>          draft a JSON schema for a sample
  buildfrom format                        print the idea format (FORMAT.md)

Options: --hub <url> (or BUILDFROM_URL; default ${hubUrl()}), --yes (take every default),
  get: --dir <folder>, --existing, --param key=value, --option key=on|off, --no-start,
    --core get|have|skip (a part: get the core it extends too, the project has it, or neither)
  publish: --dry-run, --version x.y.z, --changes "what changed"
  distill: --no-start
  card: --wait, --again, --pick <number>, --sentence "for the card"
  cover: --out <file.png|jpg|mp4>, --colour, --seconds, --size 1280x800, --run <script for the page>
  get and distill: --agent claude|codex|vibe (the coding agent to start; default claude)`;

const argv = process.argv.slice(2);
const flags = { params: {}, options: {} };
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const val = () => argv[++i];
  if (a === "--hub") flags.hub = val();
  else if (a === "--dir") flags.dir = val();
  else if (a === "--agent") flags.agent = val();
  else if (a === "--changes") flags.changes = val();
  else if (a === "--core") flags.core = val();
  else if (a === "--version" && pos.length) flags.version = val();
  else if (a === "--param") { const [k, ...v] = val().split("="); flags.params[k] = v.join("="); }
  else if (a === "--option") { const [k, v] = val().split("="); flags.options[k] = /^(on|yes|true|1)$/i.test(v); }
  else if (a === "--yes" || a === "-y") state.yes = true;
  else if (a === "--dry-run") flags.dryRun = true;
  else if (a === "--pick") flags.pick = val();
  else if (a === "--sentence") flags.sentence = val();
  else if (["--out", "--colour", "--seconds", "--size", "--run"].includes(a)) flags[a.slice(2)] = val();
  else if (a === "--wait") flags.wait = true;
  else if (a === "--again") flags.again = true;
  else if (a === "--existing") flags.existing = true;
  else if (a === "--no-start") flags.start = false;
  else if (a === "--help" || a === "-h") pos.unshift("help");
  else if (a === "--version" || a === "-v") pos.unshift("version");
  else pos.push(a);
}
// buildfrom <author/name> is short for buildfrom get <author/name>
if (/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*(@\d+\.\d+\.\d+)?$/.test(pos[0] ?? "")) pos.unshift("get");
const [cmd, ...rest] = pos;
const hub = hubUrl(flags.hub);
const fail = (msg, code = 1) => { close(); console.error(msg); process.exit(code); };

try {
  switch (cmd) {
    case "get": await (await import("../cli/get.mjs")).get(hub, rest[0], flags); break;
    case "publish": await (await import("../cli/publish.mjs")).publish(hub, rest[0], flags); break;
    case "distill": await (await import("../cli/distill.mjs")).distill({ ...flags, hub }); break;
    case "login": await (await import("../cli/login.mjs")).login(hub); break;
    case "whoami": {
      const saved = credentials(hub);
      if (!saved) fail(`Not signed in to ${hub}. Run: buildfrom login`);
      const me = await (await import("../cli/login.mjs")).signedIn(hub);
      console.log(`${me.handle} on ${hub}`);
      break;
    }
    case "card": {
      if (!rest[0]) fail("usage: buildfrom card <idea folder>", 2);
      await (await import("../cli/card.mjs")).card(resolve(rest[0]), flags);
      break;
    }
    case "cover": await (await import("../cli/cover.mjs")).cover(rest[0], rest.slice(1), flags); break;
    case "check": {
      if (!rest[0]) fail("usage: buildfrom check <idea folder>", 2);
      const { check, warnings, parse } = await import("../tools/idea.mjs");
      const { pathWarnings } = await import("../tools/publish.mjs");
      const errors = await check(resolve(rest[0]));
      if (errors.length) fail(`${errors.length} problem${errors.length === 1 ? "" : "s"}:\n${errors.map((e) => `- ${e}`).join("\n")}`);
      const { meta, body } = parse(readFileSync(join(resolve(rest[0]), "IDEA.md"), "utf8"));
      for (const w of [...warnings(meta, body), ...pathWarnings(resolve(rest[0]))]) console.log(`warning: ${w}`);
      console.log("ok");
      break;
    }
    case "prompt": {
      if (!rest[0]) fail("usage: buildfrom prompt <idea folder>", 2);
      const r = spawnSync(process.execPath, [join(PKG, "compose.mjs"), resolve(rest[0])], { stdio: "inherit" });
      process.exit(r.status ?? 1);
    }
    case "schema": {
      const r = spawnSync(process.execPath, [join(PKG, "tools", "schema-from-sample.mjs"), ...rest], { stdio: "inherit" });
      process.exit(r.status ?? 1);
    }
    case "format": process.stdout.write(readFileSync(join(PKG, "FORMAT.md"))); break;
    case "version": console.log(JSON.parse(readFileSync(join(PKG, "package.json"), "utf8")).version); break;
    case undefined: case "help": console.log(HELP); break;
    default: {
      // A typo of a command, or a word meant as an idea (npx buildfrom Twig): say which, not the whole help.
      const { closest, didYouMean, self } = await import("../cli/suggest.mjs");
      const COMMANDS = ["get", "distill", "publish", "login", "whoami", "card", "cover", "check", "prompt", "schema", "format", "version", "help"];
      const near = !cmd.includes("/") && closest(cmd, COMMANDS);
      if (near) fail(`${cmd} isn't a command. Did you mean:  ${self()} ${near}`, 2);
      fail(`${cmd} isn't a command or an idea (ideas are author/name).\n${await didYouMean(hub, cmd)}\nAll commands:  ${self()} --help`, 2);
    }
  }
  close();
} catch (e) {
  if (e instanceof HubError) fail(e.message);
  close();
  throw e;
}
