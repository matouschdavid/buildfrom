// The coding agents buildfrom can start, picked with --agent (default claude). Each starts its
// interactive session with a first prompt as its only argument. Codex mentions a skill with $,
// Claude Code and Vibe with /.
import { spawn, spawnSync } from "node:child_process";
import { HubError } from "./hub.mjs";

export const AGENTS = {
  claude: { name: "Claude Code", bin: "claude", skill: (s) => `/${s}` },
  codex: { name: "Codex", bin: "codex", skill: (s) => `$${s}` },
  vibe: { name: "Mistral Vibe", bin: "vibe", skill: (s) => `/${s}` },
};

export function agentOf(id = "claude") {
  const agent = AGENTS[id];
  if (!agent) throw new HubError(`Unknown agent "${id}". Pick one of: ${Object.keys(AGENTS).join(", ")}`);
  return agent;
}

export const installed = (agent) => spawnSync(agent.bin, ["--version"], { stdio: "ignore" }).status === 0;

// The command to type later. Single quotes keep a shell from expanding Codex's $skill.
export const commandLine = (agent, prompt) => `${agent.bin} ${prompt.includes("$") ? `'${prompt}'` : `"${prompt}"`}`;

export const start = (agent, prompt, cwd) =>
  new Promise((r) => spawn(agent.bin, [prompt], { cwd, stdio: "inherit" }).on("exit", r));
