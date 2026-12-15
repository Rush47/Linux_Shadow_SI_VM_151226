import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function owned(st: fs.Stats): boolean {
  return typeof process.getuid !== 'function' || st.uid === process.getuid();
}

export function ensurePrivateDataDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || !owned(stat) || (stat.mode & 0o022) !== 0) {
    throw new Error('Data directory must be owned by the process user and not writable by others.');
  }
  // Tighten an existing owner-controlled directory created by older releases.
  fs.chmodSync(dir, 0o700);
}

export function readPrivateState(file: string): string | null {
  ensurePrivateDataDir(path.dirname(file));
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = fs.fstatSync(fd);
    if (!st.isFile() || !owned(st) || st.nlink !== 1 || (st.mode & 0o022) !== 0 || st.size > 128 * 1024) {
      throw new Error('Unsafe state file.');
    }
    fs.fchmodSync(fd, 0o600);
    return fs.readFileSync(fd, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}

export function writePrivateState(file: string, value: unknown): void {
  const dir = path.dirname(file);
  ensurePrivateDataDir(dir);
  const bytes = JSON.stringify(value, null, 2) + '\n';
  if (Buffer.byteLength(bytes) > 128 * 1024) throw new Error('State exceeds size limit.');
  // Refuse to replace an unsafe existing file, including symlinks.
  readPrivateState(file);
  const temp = path.join(dir, '.Linux_Shadow_state-' + crypto.randomUUID());
  let fd: number | undefined;
  try {
    fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    fs.writeFileSync(fd, bytes);
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = undefined;
    fs.renameSync(temp, file);
    const directoryFd = fs.openSync(dir, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
    try { fs.fsyncSync(directoryFd); } finally { fs.closeSync(directoryFd); }
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
}
