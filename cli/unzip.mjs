// Reads the zips the hub serves (stored, not compressed): [{ name, data }].
export function unzip(buf) {
  const out = [];
  let i = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8), size = buf.readUInt32LE(i + 18), nameLen = buf.readUInt16LE(i + 26), extraLen = buf.readUInt16LE(i + 28);
    if (method !== 0) throw new Error("unexpected compressed entry");
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString("utf8");
    const start = i + 30 + nameLen + extraLen;
    out.push({ name, data: buf.subarray(start, start + size) });
    i = start + size;
  }
  return out;
}
