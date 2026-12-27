// The browser that is already on the author's computer, run without a window to draw covers. It gets an empty
// profile of its own, deleted afterwards, so none of the author's sign-ins or pages are in it, and it reaches
// nothing but this computer: only the agent's own pages and the scratch copy with sample data open in it.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { homedir, platform, tmpdir } from "node:os";
import { HubError, env } from "./hub.mjs";

function candidates() {
  if (platform() === "darwin") return ["Google Chrome", "Microsoft Edge", "Chromium"].flatMap((n) => ["/Applications", join(homedir(), "Applications")].map((d) => join(d, `${n}.app`, "Contents", "MacOS", n)));
  if (platform() === "win32") return ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe"].flatMap((n) => [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean).map((d) => join(d, n)));
  const path = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  // Not a snap: it has a /tmp of its own, where its profile would stay.
  const snap = (p) => /\/snap(\/|$)/.test(realpathSync(p)) || (statSync(p).size < 1e5 && readFileSync(p, "utf8").includes("/snap/bin/"));
  return ["google-chrome", "google-chrome-stable", "microsoft-edge", "chromium", "chromium-browser"].flatMap((n) => path.map((d) => join(d, n))).filter((p) => existsSync(p) && !snap(p));
}
export const findBrowser = () => env("CHROME") ?? candidates().find((p) => existsSync(p)) ?? null;

const START = 20e3, nap = (ms) => new Promise((done) => setTimeout(done, ms));

// Runs work({ send, on, evaluate }) in a page of its own. send: a Chrome DevTools command.
export async function withBrowser(work, bin = findBrowser()) {
  if (!bin) throw new HubError("No Chrome or Edge on this computer. Take the picture with your own browser tool instead; don't install one without the author's yes");
  const profile = mkdtempSync(join(tmpdir(), "buildfrom-browser-"));
  const child = spawn(bin, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--disable-background-networking", "--disable-component-update", "--disable-breakpad", "--disable-crash-reporter", "--use-mock-keychain", "--password-store=basic", "--hide-scrollbars", "--mute-audio",
    "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost", "about:blank"], { stdio: "ignore", windowsHide: true });
  const gone = new Promise((done) => { child.on("exit", done); child.on("error", done); });
  // Helpers of the browser can outlive it and write once more, so until it's really gone.
  const tidy = async () => {
    child.kill(); await gone;
    for (let i = 0; existsSync(profile) && i < 50; i++) { try { rmSync(profile, { recursive: true, force: true }); } catch {} await nap(100); }
    if (existsSync(profile)) console.log(`The browser's empty profile couldn't be deleted yet: ${profile}`);
  };
  const halted = (signal) => { tidy().then(() => process.exit(signal === "SIGINT" ? 130 : 143)); };
  process.once("SIGINT", halted); process.once("SIGTERM", halted);
  let socket;
  try {
    // Read from its profile, not from its output: a helper that lives on would keep that open, and this command with it.
    let port = null, dead = false;
    gone.then(() => { dead = true; });
    for (const until = Date.now() + START; !port && !dead && Date.now() < until; await nap(50)) try { port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").match(/^\d+(?=\n)/)?.[0]; } catch {}
    if (!port) throw new HubError(`${bin} didn't start. Take the picture with your own browser tool instead`);
    let tab;
    for (let i = 0; !tab && i < 50; i++) { // the address is there a moment before the first tab
      tab = (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => [])).find((t) => t.type === "page");
      if (!tab) await nap(100);
    }
    if (!tab) throw new HubError(`${bin} opened no page. Take the picture with your own browser tool instead`);
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new HubError(`${bin} closed the connection`)); });
    const waiting = new Map(), hear = new Map();
    let id = 0, stopped = false;
    const stop = () => { stopped = true; for (const { fail } of waiting.values()) fail(new HubError("The browser stopped")); waiting.clear(); };
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.method === "Inspector.targetCrashed") return stop();
      if (!m.id) return hear.get(m.method)?.(m.params);
      if (!waiting.has(m.id)) return;
      const { done, fail } = waiting.get(m.id); waiting.delete(m.id);
      if (m.error) fail(new HubError(`The browser refused: ${m.error.message}`)); else done(m.result);
    };
    socket.onclose = stop;
    const send = (method, params = {}) => new Promise((done, fail) => { if (stopped) return fail(new HubError("The browser stopped")); waiting.set(++id, { done, fail }); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new HubError(`The page reports: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };
    return await work({ send, evaluate, on: (event, f) => hear.set(event, f) });
  } finally {
    process.off("SIGINT", halted); process.off("SIGTERM", halted);
    socket?.close();
    await tidy();
  }
}
