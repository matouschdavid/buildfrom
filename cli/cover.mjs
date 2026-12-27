// buildfrom cover: makes a picture or a short silent video for an idea's card, with nothing to install.
//   cover big|name|keys|lines|tree <texts…>  a drawn cover (drawn.mjs)
//   cover page <file.html | http://127.0.0.1:…>  a page of the agent's own, or the scratch copy on the sample
//   cover frames <pictures…>  pictures one after the other
// --out says which: .png or .jpg a picture, .mp4 a video with its still next to it
// (<name>.still.png), and always <name>.square.png, what a narrow card shows.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { COVER, coverProblem } from "../tools/cover.mjs";
import { HubError } from "./hub.mjs";
import { withBrowser } from "./browser.mjs";
import { drawn, DRAWN, SIZE } from "./drawn.mjs";

const FPS = 30, WIDEST = 1280, NARROWEST = 640, LONGEST = 15, USUAL = 6;
// Encoders overshoot by up to a third, and the whole has to stay below the limit for a cover.
const bits = (seconds) => Math.round(Math.min(4e6, .7 * COVER.bytes * 8 / seconds));
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const even = (n) => Math.floor(n / 2) * 2;
const nap = (ms) => new Promise((done) => setTimeout(done, ms));
// promise, or what late() makes of it after ms.
const within = (promise, ms, late) => { let timer; return Promise.race([promise, new Promise((done) => { timer = setTimeout(done, ms); }).then(late)]).finally(() => clearTimeout(timer)); };

// Only this computer: a page elsewhere could be the author's own, with their data.
function localUrl(where) {
  if (existsSync(where)) return pathToFileURL(resolve(where)).href;
  let url; try { url = new URL(where); } catch { throw new HubError(`${where} isn't there`); }
  if (!/^https?:$/.test(url.protocol) || !["127.0.0.1", "localhost"].includes(url.hostname)) throw new HubError(`${where} isn't on this computer. Record a scratch copy that runs here on the sample data`);
  return url.href;
}

const blob = ({ type, data }) => `fetch("data:${type};base64,${data}").then((r) => r.blob())`;
const base64 = "(b) => new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.readAsDataURL(b); })";

// Pictures at their times → MP4, encoded by the browser itself. frames: [{ at (seconds), data (base64), type }].
// They stay compressed until their turn: a few hundred opened ones would take gigabytes.
async function film(evaluate, frames, seconds, [w, h]) {
  await evaluate("globalThis.frames_ = []; 1");
  for (const f of frames) await evaluate(`${blob(f)}.then((b) => { frames_.push([${f.at}, b]); return 1; })`);
  const made = await evaluate(`(async () => {
    const type = ["avc1.4D401F", "avc1.42E01F", "avc1.640028"].map((c) => "video/mp4;codecs=" + c).find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return "";
    const canvas = Object.assign(document.createElement("canvas"), { width: ${w}, height: ${h} }), pen = canvas.getContext("2d", { alpha: false });
    let shown = await createImageBitmap(frames_[0][1]), at = 0, next = null, opening = false;
    const open = (t) => {
      const n = Math.max(at + 1, frames_.findLastIndex(([when]) => when <= t + .05));
      if (opening || next || n >= frames_.length) return;
      opening = true;
      createImageBitmap(frames_[n][1]).then((b) => { next = [n, b]; opening = false; });
    };
    const draw = (t) => {
      if (next && frames_[next[0]][0] <= t) { shown.close(); [at, shown] = next; next = null; }
      open(t);
      const k = Math.max(${w} / shown.width, ${h} / shown.height);
      pen.imageSmoothingQuality = "high"; pen.drawImage(shown, (${w} - shown.width * k) / 2, (${h} - shown.height * k) / 2, shown.width * k, shown.height * k);
    };
    draw(0);
    const rec = new MediaRecorder(canvas.captureStream(${FPS}), { mimeType: type, videoBitsPerSecond: ${bits(seconds)} }), parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const stopped = new Promise((done) => { rec.onstop = done; });
    rec.start();
    const from = performance.now();
    await new Promise((done) => { const tick = setInterval(() => { const t = (performance.now() - from) / 1000; if (t >= ${seconds}) { clearInterval(tick); done(); } else draw(t); }, ${1000 / FPS}); });
    rec.stop(); await stopped;
    return (${base64})(new Blob(parts));
  })()`);
  if (!made) throw new HubError("This browser can't write MP4. Make a picture instead (--out cover.png)");
  return Buffer.from(made, "base64");
}

// A picture drawn again at a size, cut around its centre: as PNG, or as JPEG when that is too big for a cover.
async function redraw(evaluate, picture, w, h) {
  const [type, data] = await evaluate(`(async () => {
    const b = await createImageBitmap(await ${blob(picture)}), canvas = Object.assign(document.createElement("canvas"), { width: ${w}, height: ${h} }), pen = canvas.getContext("2d"), k = Math.max(${w} / b.width, ${h} / b.height);
    pen.imageSmoothingQuality = "high"; pen.drawImage(b, (${w} - b.width * k) / 2, (${h} - b.height * k) / 2, b.width * k, b.height * k);
    let out = await new Promise((done) => canvas.toBlob(done, "image/png"));
    if (out.size > ${COVER.bytes}) out = await new Promise((done) => canvas.toBlob(done, "image/jpeg", .9));
    return [out.type, await (${base64})(out)];
  })()`);
  return { type, data };
}

export async function cover(kind, words, flags = {}) {
  const usage = `usage: buildfrom cover ${[...DRAWN, "page", "frames"].join("|")} <texts, page or pictures> --out <file.png|file.jpg|file.mp4>`;
  if (![...DRAWN, "page", "frames"].includes(kind) || !words.length || !flags.out) throw new HubError(usage);
  const out = resolve(flags.out), ext = extname(out).toLowerCase(), video = ext === ".mp4", named = (end) => out.replace(/\.\w+$/, end);
  if (!video && ![".png", ".jpg", ".jpeg"].includes(ext)) throw new HubError("--out needs .png, .jpg or .mp4");
  if (kind === "frames" && !video) throw new HubError("frames makes a video: --out <file>.mp4");
  if (!existsSync(dirname(out))) throw new HubError(`${dirname(out)} isn't there`);
  if (kind !== "page" && flags.size) throw new HubError("--size goes with page: drawn covers have one size, and frames take their first picture's");
  if (kind !== "page" && flags.run) throw new HubError("--run goes with page");
  if (kind !== "page" && words.some((w) => [out, named(".square.png"), named(".still.png"), named(".still.jpg")].includes(resolve(w)))) throw new HubError("--out would replace one of the pictures it's made from. Give it another name");
  const [width, height] = flags.size ? String(flags.size).split("x").map(Number) : SIZE;
  if (![width, height].every((n) => Number.isInteger(n) && n >= 200 && n <= 2000)) throw new HubError("--size takes a width and a height, like 1280x800");
  const run = flags.run && readFileSync(resolve(flags.run), "utf8");

  const art = DRAWN.includes(kind) ? drawn(kind, words, { colour: flags.colour, moving: video }) : null;
  if (art?.problem) throw new HubError(art.problem);
  const least = art && video ? Math.ceil(art.lasts) : 1;
  let seconds = Number(flags.seconds ?? Math.max(USUAL, least + 1));
  if (!(seconds >= least && seconds <= LONGEST)) throw new HubError(`--seconds takes ${least} to ${LONGEST} here; 5 to 10 are best`);
  const url = kind === "page" ? localUrl(words[0]) : null;
  const pictures = kind === "frames" ? words.map((p) => {
    const type = MIME[extname(p).toLowerCase()];
    if (!type || !existsSync(p)) throw new HubError(`${p} ${type ? "isn't there" : "isn't a PNG, JPEG or WebP picture"}`);
    return { type, data: readFileSync(p).toString("base64") };
  }) : null;

  const made = await withBrowser(async ({ send, evaluate, on }) => {
    const blank = () => send("Page.navigate", { url: "about:blank" }); // the page's own rules would hold for what comes after
    const shoot = async (more = { format: "png" }) => ({ type: `image/${more.format}`, data: (await send("Page.captureScreenshot", more)).data });
    await send("Page.enable");
    on("Page.javascriptDialogOpening", () => { send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {}); });

    let frames, size, last;
    if (pictures) {
      const [w, h] = await evaluate(`${blob(pictures[0])}.then(createImageBitmap).then((b) => [b.width, b.height])`), k = Math.min(1, WIDEST / w);
      size = [even(w * k), even(h * k)];
      frames = pictures.map((p, n) => ({ ...p, at: n * seconds / pictures.length })); last = pictures.at(-1);
    } else {
      // Finer than the page's own size, for sharp text on sharp screens; a video only up to the widest a card needs.
      const fine = video ? Math.max(1, Math.min(2, WIDEST / width)) : 2, k = Math.min(1, WIDEST / (width * fine));
      size = [even(width * fine * k), even(height * fine * k)];
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: fine, mobile: false });
      if (art) await evaluate(`document.open(); document.write(${JSON.stringify(art.html)}); document.close(); 1`);
      else {
        const loaded = new Promise((done) => on("Page.loadEventFired", done)), went = await send("Page.navigate", { url });
        if (went.errorText) throw new HubError(`${words[0]} didn't open (${went.errorText})`);
        await within(loaded, 15e3, () => {});
      }
      const from = Date.now() / 1000;
      if (video) {
        frames = [];
        on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
          send("Page.screencastFrameAck", { sessionId }).catch(() => {});
          const at = Math.max(0, metadata.timestamp - from);
          if (!frames.length || at - frames.at(-1).at > .9 / FPS) frames.push({ at, data, type: "image/jpeg" });
        });
        await send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: WIDEST, maxHeight: 2 * WIDEST });
        if (art) await evaluate("document.getAnimations().forEach((a) => { a.currentTime = 0; }); 1");
      }
      const tooLong = () => { throw new HubError(`The script for the page takes longer than ${LONGEST} seconds. Show less`); };
      const acted = run ? within(evaluate(`(async () => { ${run}\n})()`), LONGEST * 1000, tooLong) : null;
      if (video) {
        await Promise.all([nap(seconds * 1000), acted]);
        // A script that took longer: the video goes on to its end, and a moment more.
        const took = Date.now() / 1000 - from;
        if (took > seconds + .5) { await nap(700); seconds = Math.min(LONGEST, Math.ceil(took + .7)); }
        await send("Page.stopScreencast");
        last = await shoot();
        if (!frames.length) frames.push({ ...last, at: 0 });
      } else { await acted; await nap(300); last = await shoot(ext === ".png" ? undefined : { format: "jpeg", quality: 90 }); }
      await blank();
      await send("Emulation.clearDeviceMetricsOverride");
    }
    let data = video ? await film(evaluate, frames, seconds, size) : Buffer.from(last.data, "base64");
    // Encoders don't keep to the rate when everything moves: again, smaller.
    for (let i = 0; video && data.length > COVER.bytes && size[0] > NARROWEST && i < 2; i++) {
      const k = Math.max(NARROWEST / size[0], .75 * Math.sqrt(COVER.bytes / data.length));
      size = size.map((n) => even(n * k));
      data = await film(evaluate, frames, seconds, size);
    }
    return { data, still: video ? await redraw(evaluate, last, ...size) : null, square: await redraw(evaluate, last, 381, 381) };
  });

  const still = made.still && { path: named(made.still.type === "image/png" ? ".still.png" : ".still.jpg"), data: Buffer.from(made.still.data, "base64") };
  const wrong = coverProblem(out, made.data) ?? (still && coverProblem(still.path, still.data, { still: true }));
  if (wrong) throw new HubError(`${wrong}${/ MB, at most/.test(wrong) && ext === ".png" ? ", for example as .jpg" : ""}`);
  writeFileSync(out, made.data);
  if (still) writeFileSync(still.path, still.data);
  writeFileSync(named(".square.png"), Buffer.from(made.square.data, "base64"));
  console.log(`Made ${out}${still ? ` (${seconds} seconds)\nIts still: ${still.path}` : ""}
On a narrow card: ${named(".square.png")}
Open ${still ? "the still and the square" : "both pictures"} before you suggest it: not empty, readable at this size, only made-up data.`);
}
