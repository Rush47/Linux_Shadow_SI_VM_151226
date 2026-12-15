import fs from 'node:fs';
import path from 'node:path';

type Asset = { type: string; bytes: Buffer };
const LIMIT_FILE = 16 * 1024 * 1024;
const LIMIT_TOTAL = 32 * 1024 * 1024;
const MAX_FILES = 256;

export function loadPreviewAssets(directory: string): ReadonlyMap<string, Asset> {
  const root = path.resolve(directory);
  if (!fs.lstatSync(root).isDirectory() || fs.realpathSync(root) !== root) {
    throw new Error('Unsafe dist directory.');
  }
  const map = new Map<string, Asset>();
  let total = 0;
  const add = (file: string, url: string, type: string) => {
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || st.size > LIMIT_FILE || st.size === 0 || fs.realpathSync(file) !== file) {
        throw new Error('Unsafe preview asset.');
      }
      if (map.size >= MAX_FILES || total + st.size > LIMIT_TOTAL) throw new Error('Preview exceeds publication limits.');
      // Read at most the initial verified file size, not a potentially growing file.
      const bytes = Buffer.alloc(st.size);
      let offset = 0;
      while (offset < bytes.length) {
        const n = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
        if (!n) throw new Error('Preview asset changed during startup.');
        offset += n;
      }
      if (fs.fstatSync(fd).size !== st.size) throw new Error('Preview asset changed during startup.');
      total += bytes.length;
      map.set(url, { type, bytes });
    } finally { fs.closeSync(fd); }
  };
  add(path.join(root, 'index.html'), '/', 'text/html');
  const dir = path.join(root, 'assets');
  if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync(dir) !== dir) throw new Error('Unsafe assets directory.');
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:js|css)$/.test(entry.name)) continue;
    if (!entry.isFile()) continue;
    add(path.join(dir, entry.name), '/assets/' + entry.name, entry.name.endsWith('.css') ? 'text/css' : 'text/javascript');
  }
  if (map.size === 1) throw new Error('No built JS/CSS assets. Run npm run build.');
  return map;
}
