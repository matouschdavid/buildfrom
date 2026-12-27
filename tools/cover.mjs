// The cover of an idea's card: a short silent video with a still picture, or a picture, and one sentence
// (FORMAT.md, "The card"). Read from the files' own bytes, so a hub can check an upload the same way.
import { extname } from "node:path";

export const COVER = { bytes: 3 * 1024 * 1024, sentence: 60 };

const PICTURES = {
  ".png": (d) => d.length > 24 && d.readUInt32BE(0) === 0x89504e47,
  ".jpg": (d) => d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff,
  ".webp": (d) => d.toString("latin1", 0, 4) === "RIFF" && d.toString("latin1", 8, 12) === "WEBP",
};
PICTURES[".jpeg"] = PICTURES[".jpg"];
const NAMES = "a PNG, JPEG or WebP picture";
export const isVideo = (path) => extname(String(path)).toLowerCase() === ".mp4";

// Animated PNG and WebP: like a GIF, they'd move for people who asked for less motion.
const moves = (ext, d) => (ext === ".webp" ? d.toString("latin1", 12, 16) === "VP8X" && (d[20] & 2) > 0
  : ext === ".png" && d.subarray(0, d.indexOf("IDAT")).includes("acTL"));

// The complete boxes of an MP4 between two positions, as [{ type, from, to }] of their contents.
function boxes(d, from, to) {
  const out = [];
  while (from + 8 <= to) {
    let size = d.readUInt32BE(from), head = 8;
    if (size === 1 && from + 16 <= to) { size = Number(d.readBigUInt64BE(from + 8)); head = 16; }
    if (size === 0) size = to - from;
    if (size < head || from + size > to) break;
    out.push({ type: d.toString("latin1", from + 4, from + 8), from: from + head, to: from + size });
    from += size;
  }
  return out;
}

// What keeps an MP4 from playing silently in every browser, or null.
function videoProblem(d) {
  const inside = (box, type) => (box ? boxes(d, box.from, box.to).find((b) => b.type === type) : undefined);
  const top = boxes(d, 0, d.length), moov = top.find((b) => b.type === "moov");
  if (top[0]?.type !== "ftyp" || !moov || !top.some((b) => b.type === "mdat" && b.to > b.from)) return "isn't a complete MP4 video. Export it again as MP4 (H.264)";
  const tracks = boxes(d, moov.from, moov.to).filter((b) => b.type === "trak").map((t) => inside(t, "mdia")).map((mdia) => {
    const hdlr = inside(mdia, "hdlr"), stsd = inside(inside(inside(mdia, "minf"), "stbl"), "stsd");
    return { kind: hdlr && d.toString("latin1", hdlr.from + 8, hdlr.from + 12), entry: stsd && boxes(d, stsd.from + 8, stsd.to)[0] };
  });
  if (tracks.some((t) => t.kind === "soun")) return "has a sound track. Covers are silent: take it out (ffmpeg -i in.mp4 -an -c:v copy out.mp4)";
  const video = tracks.find((t) => t.kind === "vide")?.entry;
  const encode = "Encode it again: ffmpeg -i in.mp4 -an -c:v libx264 -pix_fmt yuv420p -vf \"scale=trunc(iw/2)*2:trunc(ih/2)*2\" out.mp4";
  if (!video || !/^avc[13]$/.test(video.type)) return `isn't H.264 video, which every browser plays. ${encode}`;
  // Baseline, Main, Extended and High hold 8-bit 4:2:0; Safari can't play the profiles above.
  const avcC = boxes(d, video.from + 78, video.to).find((b) => b.type === "avcC");
  if (![66, 77, 88, 100].includes(avcC && d[avcC.from + 1])) return `is H.264 in a colour format Safari can't play. ${encode}`;
  return null;
}

// What is wrong with a cover file, as one sentence starting with its path, or null.
// still: it is the picture shown before a video, so it can't be a video itself.
export function coverProblem(path, data, { still = false } = {}) {
  const ext = extname(path).toLowerCase(), video = isVideo(path) && !still;
  if (ext === ".gif") return `${path} is a GIF, which moves for people who asked for less motion. Use ${still ? NAMES : `an MP4 video, or ${NAMES}`}`;
  if (!video && !Object.hasOwn(PICTURES, ext)) return `${path} can't be ${still ? "the still" : "a cover"}. Use ${still ? NAMES : `an MP4 video, or ${NAMES}`}`;
  if (data.length > COVER.bytes) return `${path} is ${(Math.ceil(data.length / 1024 / 102.4) / 10).toFixed(1)} MB, at most ${COVER.bytes / 1048576} MB is allowed. Make it ${video ? "shorter or smaller" : "smaller"}`;
  if (video) { const wrong = videoProblem(data); return wrong && `${path} ${wrong}`; }
  if (!PICTURES[ext](data)) return `${path} isn't the ${ext.slice(1).toUpperCase()} picture its name says. Save it again as ${NAMES}`;
  if (moves(ext, data)) return `${path} is an animated picture, which moves for people who asked for less motion. Use a still picture${still ? "" : " or an MP4 video"}`;
  return null;
}

// What is wrong with the card's sentence, or null.
export function sentenceProblem(text) {
  const n = [...String(text)].length;
  return n > COVER.sentence ? `card is ${n} characters, at most ${COVER.sentence} fit on a card. Say the one thing the software does` : null;
}

// What an author must know before a cover goes out, or null when none of these paths is one.
export const coverNote = (meta, paths) => {
  const files = [meta.cover, meta["cover-still"]].filter((f) => typeof f === "string").map((f) => f.replace(/^\.\//, "")).filter((f) => paths.includes(f));
  return files.length ? `${files.join(" and ")} ${files.length > 1 ? "go" : "goes"} out as the cover, the first thing people see of this idea. The privacy check can't read pictures or videos: look at ${files.length > 1 ? "them" : "it"} yourself for names and real data.` : null;
};
