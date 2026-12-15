import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const OPERATOR_TOKEN_SUFFIX = '28091997';

export function generateOperatorToken(): string {
  return crypto.randomBytes(16).toString('hex') + OPERATOR_TOKEN_SUFFIX;
}

function readPrivateToken(file: string): string {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 ||
        (typeof process.getuid === 'function' && stat.uid !== process.getuid()) || stat.size > 256) {
      throw new Error('Operator token file must be a private regular file owned by the process user.');
    }
    const token = fs.readFileSync(fd, 'utf8').trim();
    if (!/^[a-f0-9]{32}28091997$/.test(token)) {
      throw new Error('Invalid stored operator token; repair or rotate it privately before startup.');
    }
    return token;
  } finally { fs.closeSync(fd); }
}

export function resolveOperatorToken(
  env: NodeJS.ProcessEnv = process.env,
  dataDir = path.resolve(process.cwd(), 'data')
): string {
  const configured = env.SVL_TOKEN_OPERATOR?.trim() || env.SHADOW_ADMIN_TOKEN?.trim();
  if (configured) return configured;
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const dir = fs.lstatSync(dataDir);
  if (!dir.isDirectory() || (typeof process.getuid === 'function' && dir.uid !== process.getuid())) {
    throw new Error('Operator token directory must be owned by the process user and must not be a symlink.');
  }
  const file = path.join(dataDir, 'Linux_Shadow_operator-token');
  try { return readPrivateToken(file); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const token = generateOperatorToken();
  try {
    fs.writeFileSync(file, token + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return readPrivateToken(file);
    throw error;
  }
  return readPrivateToken(file);
}
