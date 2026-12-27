// ============================================================
// A small zip reader, as much as an EPUB needs: the list of files from the end
// of the archive, then one file at a time. Nothing is written to disk, so a
// name inside the archive never becomes a path.
// ============================================================
import { inflateRawSync } from 'node:zlib';

const MAX_FILE = 60e6, MAX_ALL = 400e6;   // unpacked: a few kilobytes can be made to unpack into gigabytes

/** { names, read(name) → Buffer or null } ; throws a sentence when the archive is damaged */
export function openZip(buf) {
  const damaged = () => new Error('The file is damaged: it can’t be unpacked.');
  // the end record: 22 bytes, then a comment of 65,535 at most
  let end = buf.length - 22;
  while (end >= 0 && end >= buf.length - 22 - 0xffff && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || buf.readUInt32LE(end) !== 0x06054b50) throw damaged();
  const files = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let left = buf.readUInt16LE(end + 10); left > 0; left--) {
    if (at + 46 > end || buf.readUInt32LE(at) !== 0x02014b50) throw damaged();
    const [name, extra, comment] = [28, 30, 32].map((k) => buf.readUInt16LE(at + k));
    files.set(buf.toString('utf8', at + 46, at + 46 + name), {
      locked: buf.readUInt16LE(at + 8) & 1, method: buf.readUInt16LE(at + 10), packed: buf.readUInt32LE(at + 20), start: buf.readUInt32LE(at + 42),
    });
    at += 46 + name + extra + comment;
  }
  let room = MAX_ALL;
  return {
    names: [...files.keys()],
    read(name) {
      const f = files.get(name);
      if (!f) return null;
      if (f.locked) throw new Error('The file is locked with a password.');
      if (f.start + 30 > buf.length || buf.readUInt32LE(f.start) !== 0x04034b50) throw damaged();
      const from = f.start + 30 + buf.readUInt16LE(f.start + 26) + buf.readUInt16LE(f.start + 28);
      const packed = buf.subarray(from, from + f.packed);
      let out;
      try {
        out = f.method === 0 ? packed : f.method === 8 ? inflateRawSync(packed, { maxOutputLength: Math.min(MAX_FILE, room) }) : null;
      } catch (e) {
        throw e.code === 'ERR_BUFFER_TOO_LARGE' ? new Error('The file unpacks to more than a book should hold, so it was left out.') : damaged();
      }
      if (!out) throw damaged();
      room -= out.length;
      return out;
    },
  };
}
