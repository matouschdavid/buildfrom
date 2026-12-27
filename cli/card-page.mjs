// The page on which an author picks their card (card.mjs starts it as a process of its own, so it outlives
// the command). Only for this computer: it listens on 127.0.0.1, on a random port, under an address with a
// random key, answers only requests that name exactly that host, and serves the suggestions read at the
// start, by number. It ends when a choice is made, or after an hour in which nothing was done.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { load, choose, GRACE } from "./card.mjs";
import { HubError } from "./hub.mjs";
import { COVER } from "../tools/cover.mjs";

const HTML = readFileSync(new URL("card.html", import.meta.url), "utf8");
const TYPE = { ".mp4": "video/mp4", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
const BODY = 4096, ASK = 300, AWAY = 90e3; // a tab in the background asks for news only once a minute

// { url, agent, ended }: the author's address, the command's, and a promise for when it has stopped.
export async function serve(dir, { idle = 3600e3, grace = GRACE } = {}) {
  let from = load(dir), seen = 0, ending = null, waiting = new Set(), wishes = [], timer; // wishes: asked for while no agent was waiting, for the next that does
  const key = randomBytes(24).toString("base64url"), agentKey = randomBytes(24).toString("base64url");
  const server = createServer((req, res) => { answer(req, res).catch(() => { if (!res.headersSent) res.statusCode = 500; res.end(); }); });
  const ended = new Promise((done) => server.on("close", done));
  const tell = (news) => { for (const res of waiting) json(res, 200, news); waiting.clear(); };
  const end = () => { clearTimeout(timer); clearTimeout(ending); tell({ ended: true }); server.close(); server.closeAllConnections(); };
  const busy = () => { clearTimeout(timer); timer = setTimeout(end, idle); };

  const json = (res, status, body) => { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
  const shown = () => ({
    title: from.title, sentence: from.sentence, max: COVER.sentence, tone: from.tone, bare: !!from.bare, current: from.current, waiting: waiting.size > 0, wish: wishes.length > 0,
    items: from.items.map((i) => ({ name: i.name, why: i.why, file: !!i.file, video: !!i.still })), key: from.key,
  });
  const send = (req, res, file) => {
    if (!file) return json(res, 404, {});
    const size = file.data.length, [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "") ?? [];
    res.setHeader("Content-Type", TYPE[file.ext]); res.setHeader("Accept-Ranges", "bytes");
    if (!a && !b) return res.end(file.data);
    const first = a ? +a : Math.max(0, size - b), last = a && b ? Math.min(+b, size - 1) : size - 1; // Safari plays no video without ranges
    if (first > last) { res.statusCode = 416; res.setHeader("Content-Range", `bytes */${size}`); return res.end(); }
    res.statusCode = 206; res.setHeader("Content-Range", `bytes ${first}-${last}/${size}`);
    res.end(file.data.subarray(first, last + 1));
  };
  const bodyOf = async (req) => {
    let text = "";
    for await (const chunk of req) { text += chunk; if (text.length > BODY) return null; }
    try { return JSON.parse(text); } catch { return null; }
  };

  async function answer(req, res) {
    const host = `127.0.0.1:${server.address().port}`, nonce = randomBytes(16).toString("base64");
    for (const [k, v] of Object.entries({
      "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "Cross-Origin-Opener-Policy": "same-origin",
      "Content-Security-Policy": `default-src 'none'; img-src 'self'; media-src 'self'; connect-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    })) res.setHeader(k, v);
    const [, given, what = "", number, part] = new URL(req.url, "http://x").pathname.split("/");
    // The Host check keeps out other sites whose name was pointed at this computer.
    if (req.headers.host !== host || ![key, agentKey].includes(given)) return json(res, 404, {});

    if (given === agentKey) {
      if (what === "look") { // Not while nothing changed: the numbers on the open page stay what they were.
        try { const now = load(dir); if (now.key !== from.key) from = now; } catch {} return json(res, 200, { opened: Date.now() - seen < AWAY, chosen: !!ending }); }
      if (what === "end") { json(res, 200, {}); return setImmediate(end); }
      if (what !== "next") return json(res, 404, {});
      busy();
      if (wishes.length && !ending) return json(res, 200, { asked: wishes.splice(0).join(" / "), late: true });
      waiting.add(res);
      return res.on("close", () => waiting.delete(res));
    }

    if (req.method === "GET") {
      if (what === "") { seen = Date.now(); busy(); res.setHeader("Content-Type", "text/html; charset=utf-8"); return res.end(HTML.replaceAll("NONCE", nonce)); }
      if (what === "state") { seen = Date.now(); if (new URL(req.url, "http://x").search === "?busy") busy(); return json(res, 200, shown()); }
      if (what === "bare") return send(req, res, from.bare);
      if (what === "file") return send(req, res, from.items[+number - 1]?.[part === "still" ? "still" : "file"]);
      return json(res, 404, {});
    }
    if (req.method !== "POST" || req.headers.origin !== `http://${host}`) return json(res, 403, {});
    if (what === "left") { seen = 0; return json(res, 200, {}); }
    const body = await bodyOf(req);
    if (!body) return json(res, 400, { error: "That didn't arrive. Try again." });
    busy();
    if (what === "choose") {
      // The list the author saw: another one may have loaded since, with other numbers.
      if (body.key !== from.key) return json(res, 409, { error: "There are new suggestions. Choose again." });
      try { choose(dir, from, Number(body.number), body.sentence); } catch (e) { return json(res, 422, { error: e instanceof HubError ? `${e.message}.` : "Your card couldn't be saved. Tell your agent." }); }
      clearTimeout(ending); wishes = [];
      ending = setTimeout(() => { tell({ chosen: true }); end(); }, grace);
      return json(res, 200, { grace });
    }
    if (what === "change") { if (!ending) return json(res, 409, {}); clearTimeout(ending); ending = null; return json(res, 200, {}); }
    if (what === "ask") {
      const text = String(body.text ?? "").replace(/\s+/g, " ").trim().slice(0, ASK);
      if (!text) return json(res, 422, {});
      const heard = waiting.size > 0;
      if (heard) tell({ asked: text }); else wishes = [...wishes, text].slice(-5);
      return json(res, 200, { heard });
    }
    return json(res, 404, {});
  }

  await new Promise((done, fail) => { server.on("error", fail); server.listen(0, "127.0.0.1", done); });
  busy();
  const at = `http://127.0.0.1:${server.address().port}`;
  return { url: `${at}/${key}/`, agent: `${at}/${agentKey}`, ended, end };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2], file = join(`${dir}.work`, "card", "page.json"), page = await serve(dir);
  mkdirSync(join(`${dir}.work`, "card"), { recursive: true });
  rmSync(file, { force: true });
  writeFileSync(file, JSON.stringify({ url: page.url, agent: page.agent }), { mode: 0o600 });
  process.stdout.write(`${JSON.stringify({ url: page.url, agent: page.agent })}\n`);
  await page.ended;
  try { if (JSON.parse(readFileSync(file, "utf8")).url === page.url) rmSync(file); } catch {}
}
