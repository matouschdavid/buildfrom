// The drawn covers: one strong thing, very large. Browse cuts a cover around its centre, to a square on
// narrow cards, so everything that matters stays in the middle square of 1200 × 630, with space around it
// and below the label that can sit at the top left. Pages for the browser (browser.mjs), never covers themselves.
export const SIZE = [1200, 630];
const SAFE = 540; // px wide, of the 630 every card shows
const HIGH = 450;
// The hub's colours for name cards (.tone-0 to .tone-7 in its style.css).
export const COLOURS = {
  green: ["#3ddc84", "#0c2a19"], purple: ["#2b1766", "#e9e2ff"], coral: ["#ff7a59", "#35110a"], yellow: ["#ffd23f", "#33270a"],
  teal: ["#0f4c5c", "#d8f4f4"], blue: ["#9ecbff", "#0e2742"], pink: ["#f7b4d0", "#45132b"], dark: ["#17231c", "#3ddc84"],
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// words → { css, html }. delay(n) puts the nth thing's entrance in order.
const delay = (n) => `style="--n:${n}"`;
const KINDS = {
  name: { words: [1, 1], colour: "green", draw: ([name]) => ({ html: `<b class="fit" data-max="300">${esc(name.trim()).replace(/\s+/g, '<i> </i>')}</b>`, css: ".more i{display:block;height:0;overflow:hidden}" }) },
  big: { words: [1, 2], colour: "yellow", draw: ([what, unit]) => ({ html: `<b class="fit" data-max="330">${esc(what)}</b>${unit ? `<span class="fit" data-max="76">${esc(unit)}</span>` : ""}`, css: "main{gap:14px}span{font-weight:650;letter-spacing:-.03em}" }) },
  keys: { words: [1, 3], colour: "blue", draw: (keys) => ({
    html: `<div class="keys fit" data-max="150">${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join("")}</div>`,
    css: ".keys{display:flex;gap:.22em}.keys.more{flex-direction:column}kbd{font:inherit;font-weight:700;letter-spacing:-.03em;background:#fff;color:#15171c;border-radius:.2em;padding:.32em .42em;box-shadow:0 .09em 0 var(--on)}",
  }) },
  lines: { words: [1, 6], colour: "dark", moves: true, draw: (lines) => ({
    lasts: .7 * lines.length + .4,
    html: `<div class="lines fit" data-max="54">${lines.map((l, n) => `<p ${delay(n)}${l.startsWith("$") ? ' class="typed"' : ""}>${esc(l)}</p>`).join("")}</div>`,
    css: `.lines{font-family:ui-monospace,"SF Mono",Menlo,Consolas,"DejaVu Sans Mono",monospace;font-weight:600;letter-spacing:-.02em;line-height:1.75;text-align:left}p{margin:0;white-space:pre}.typed{color:#fff;opacity:.72}
.go p{animation:in .3s both;animation-delay:calc(var(--n)*.7s + .4s)}@keyframes in{from{opacity:0;translate:0 .4em}}`,
  }) },
  // "Root" "Child: Leaf, Leaf" "Child": grows from the bottom.
  tree: { words: [2, 4], colour: "dark", moves: true, draw: ([root, ...rest]) => {
    const kids = rest.map((r) => { const [name, leaves = ""] = r.split(/:\s*/, 2); return { name, leaves: leaves.split(/\s*,\s*/).filter(Boolean) }; });
    const leaves = kids.flatMap((k) => k.leaves), mid = SIZE[0] / 2, wide = SAFE / 2;
    if (leaves.length > 4) return { problem: "A tree has room for four leaves" };
    const row = (n, i) => mid - wide + (2 * wide / n) * (i + .5);
    // Leaves above their own branch, moved along only as far as the row needs.
    const slot = 2 * wide / Math.max(leaves.length, 3), places = kids.flatMap((k, i) => k.leaves.map((_, j) => row(kids.length, i) + slot * (j - (k.leaves.length - 1) / 2)));
    places.forEach((x, i) => { places[i] = Math.max(x, i ? places[i - 1] + slot : mid - wide + slot / 2); });
    for (let i = places.length - 1, most = mid + wide - slot / 2; i >= 0; i--, most = places[i + 1] - slot) places[i] = Math.min(places[i], most);
    // The script below measures the words: one size for a row, so that its longest fits its room.
    const node = (x, y, text, row, n) => `<g class="${row}" ${delay(n)}><rect/><text x="${x}" y="${y}">${esc(text)}</text></g>`;
    const rows = { root: [2 * wide, 46], middle: [2 * wide / kids.length - 14, 38], top: [slot - 14, 34] };
    const limb = (x, y, X, Y, n) => `<path pathLength="1" ${delay(n)} d="M${x} ${y}C${x} ${(y + Y) / 2} ${X} ${(y + Y) / 2} ${X} ${Y}"/>`;
    const [bottom, middle, top] = leaves.length ? [505, 335, 165] : [450, 230, 0], paths = [], nodes = [node(mid, bottom, root, "root", 0)];
    let seen = 0;
    kids.forEach((k, i) => {
      const x = row(kids.length, i), n = 1 + i;
      paths.push(limb(mid, bottom, x, middle, n)); nodes.push(node(x, middle, k.name, "middle", n + .5));
      for (const leaf of k.leaves) { const X = places[seen++], m = kids.length + 1 + seen * .5; paths.push(limb(x, middle, X, top, m)); nodes.push(node(X, top, leaf, "top", m + .5)); }
    });
    return {
      lasts: (kids.length + leaves.length / 2 + 1.5) * .45 + .8,
      script: `for(const [row,[room,max]] of Object.entries(${JSON.stringify(rows)})){const all=[...document.querySelectorAll("."+row)];let size=max;
for(const g of all){const t=g.lastChild;t.setAttribute("font-size",max);size=Math.min(size,max*(room-34)/t.getComputedTextLength())}
for(const g of all){const [r,t]=g.children;t.setAttribute("font-size",size);const w=t.getComputedTextLength()+34,h=size*2;for(const [k,v] of Object.entries({x:t.getAttribute("x")-w/2,y:t.getAttribute("y")-h/2,width:w,height:h,rx:h*.28}))r.setAttribute(k,v)}}`,
      html: `<svg viewBox="0 0 ${SIZE.join(" ")}">${paths.join("")}${nodes.join("")}</svg>`,
      css: `main{width:auto}svg{position:absolute;inset:0;width:100%;height:100%}path{fill:none;stroke:var(--on);stroke-width:8;stroke-linecap:round;stroke-dasharray:1}rect{fill:#f4fbf6}text{font-weight:700;letter-spacing:-.02em;fill:#15171c;text-anchor:middle;dominant-baseline:central}.root rect{fill:var(--on)}.root text{fill:var(--bg)}
.go path{animation:draw .5s both ease-out;animation-delay:calc(var(--n)*.45s + .3s)}.go g{transform-box:fill-box;transform-origin:center;animation:pop .45s both cubic-bezier(.3,1.5,.5,1);animation-delay:calc(var(--n)*.45s + .3s)}
@keyframes draw{from{stroke-dashoffset:1;opacity:0}1%{opacity:1}}@keyframes pop{from{opacity:0;scale:.5}}`,
    };
  } },
};
export const DRAWN = Object.keys(KINDS);

// The page for a drawn cover and how many seconds its entrances take, or { problem }. moving: things come in one after the other.
export function drawn(kind, words, { colour, moving = false } = {}) {
  const k = KINDS[kind], [least, most] = k.words;
  if (words.length < least || words.length > most || words.some((w) => !w.trim())) return { problem: `${kind} takes ${least === most ? least : `${least} to ${most}`} ${most === 1 ? "text" : "texts"}` };
  if (moving && !k.moves) return { problem: `${kind} doesn't move. Write a .png, or use ${DRAWN.filter((d) => KINDS[d].moves).join(" or ")} for a video` };
  if (colour && !Object.hasOwn(COLOURS, colour)) return { problem: `${colour} isn't one of the colours: ${Object.keys(COLOURS).join(", ")}` };
  const { html, css = "", script = "", lasts = 0, problem } = k.draw(words), [bg, on] = COLOURS[colour ?? k.colour];
  if (problem) return { problem };
  return { lasts, html: `<!doctype html><html${moving ? ' class="go"' : ""}><meta charset="utf-8"><style>
:root{--bg:${bg};--on:${on}}*{box-sizing:border-box}html,body{margin:0;height:100%}
body{background:var(--bg);color:var(--on);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;display:grid;place-items:center;overflow:hidden;-webkit-font-smoothing:antialiased}
main{width:${SAFE}px;display:flex;flex-direction:column;align-items:center;text-align:center}
.fit{white-space:nowrap;width:max-content}b{font-weight:800;letter-spacing:-.06em;line-height:1}${css}</style>
<main>${html}</main>
<script>for(const e of document.querySelectorAll(".fit")){const max=+e.dataset.max,fits=(c)=>{e.className=c;e.style.fontSize=max+"px";return Math.min(max,max*${SAFE}/e.offsetWidth,max*${HIGH}/e.offsetHeight)};
const was=e.className,one=fits(was),more=fits(was+" more");e.className=more>one*1.15?was+" more":was;e.style.fontSize=(more>one*1.15?more:one)+"px"}${script}</script></html>` };
}
