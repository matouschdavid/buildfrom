// buildfrom login: the terminal shows a code, you allow it in the browser where you're signed in
// with GitHub, the terminal gets its own token. Nothing to copy.
import { spawn } from "node:child_process";
import { platform } from "node:os";
import { api, saveCredentials, credentials, HubError } from "./hub.mjs";
import { c } from "./ask.mjs";

// On Windows not explorer.exe: it can drop the ?code= part, and the page then asks for the code.
const openBrowser = (url) => {
  const [cmd, ...args] = platform() === "darwin" ? ["open"] : platform() === "win32" ? ["rundll32", "url.dll,FileProtocolHandler"] : ["xdg-open"];
  try { spawn(cmd, [...args, url], { stdio: "ignore", detached: true }).on("error", () => {}).unref(); } catch {}
};

export async function login(hub, { quiet = false } = {}) {
  const res = await api(hub, "/api/device", { method: "POST", body: { label: `buildfrom (${platform()})` } });
  if (!res.ok) throw new HubError(`${hub} doesn't offer terminal sign-in (${res.status})`);
  const d = await res.json();
  console.log(`\nOpen ${c.bold(d.verification_uri_complete)} and allow this code:  ${c.bold(d.user_code)}`);
  if (!process.env.IDEAHUB_NO_BROWSER) { console.log(c.dim("(opening your browser…)")); openBrowser(d.verification_uri_complete); }
  const until = Date.now() + d.expires_in * 1000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, d.interval * 1000));
    const r = await api(hub, "/api/device/token", { method: "POST", body: { device_code: d.device_code } });
    if (r.status === 428) continue;
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new HubError(body.error ?? `sign-in failed (${r.status})`);
    const file = saveCredentials(hub, { token: body.token, handle: body.handle });
    if (!quiet) console.log(`${c.green("✔")} Signed in as ${c.bold(body.handle)}. Token saved to ${file} (readable by you only).`);
    else console.log(`${c.green("✔")} Signed in as ${c.bold(body.handle)}.`);
    return { token: body.token, handle: body.handle };
  }
  throw new HubError("The code expired. Run buildfrom login again.");
}

// The saved sign-in if it still works, otherwise a new one.
export async function signedIn(hub) {
  const saved = credentials(hub);
  if (saved?.token) {
    const r = await api(hub, "/api/me", { token: saved.token });
    if (r.ok) return { token: saved.token, handle: (await r.json()).handle };
    if (process.env.IDEAHUB_TOKEN) throw new HubError("IDEAHUB_TOKEN isn't valid on this hub");
  }
  console.log("You're not signed in to " + hub + " yet.");
  return login(hub, { quiet: true });
}
