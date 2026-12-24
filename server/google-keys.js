import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises';
import { randomUUID, createPublicKey } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = fileURLToPath(new URL('../.local/', import.meta.url));
export function googleKeys(dir = directory) {
  let cache,
    loading,
    lastAttempt = 0;
  const file = join(dir, 'google-public-keys.json');
  const valid = (entry) =>
    entry?.until > Date.now() &&
    Array.isArray(entry.keys) &&
    entry.keys.length > 0 &&
    entry.keys.every(
      (k) =>
        k.kty === 'RSA' &&
        k.alg === 'RS256' &&
        k.use === 'sig' &&
        typeof k.kid === 'string' &&
        createPublicKey({ key: k, format: 'jwk' }).asymmetricKeyType === 'rsa',
    );
  async function read() {
    try {
      const info = await stat(file);
      if (info.uid !== process.getuid() || info.mode & 0o077) return;
      const entry = JSON.parse(await readFile(file, 'utf8'));
      if (valid(entry)) return entry;
    } catch {}
  }
  async function save(entry) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const tmp = file + '.' + randomUUID();
    await writeFile(tmp, JSON.stringify(entry), { mode: 0o600, flag: 'wx' });
    await rename(tmp, file);
  }
  async function load(force) {
    if (!force) {
      const entry = await read();
      if (entry) return entry;
    }
    lastAttempt = Date.now();
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((resolve) => setTimeout(resolve, i * 350));
      try {
        const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
          signal: AbortSignal.timeout(6000),
          redirect: 'error',
        });
        if (!r.ok) throw Error('HTTP ' + r.status);
        const directives = r.headers.get('cache-control') || '';
        const lifetime = Number(directives.match(/max-age=(\d+)/i)?.[1] ?? 0);
        const remaining = lifetime - Number(r.headers.get('age') || 0);
        const entry = { keys: (await r.json()).keys, until: Date.now() + remaining * 1000 };
        if (!valid(entry)) throw Error('Invalid key response');
        if (!/no-store|no-cache/i.test(directives))
          await save(entry).catch(() => console.warn('Public key cache unavailable'));
        return entry;
      } catch (e) {
        console.warn('Google key fetch failed:', e.cause?.code || e.name);
      }
    }
    throw Object.assign(
      Error(
        'MyChat could not refresh Google verification keys after 3 attempts. Check the server connection and retry sign-in.',
      ),
      { status: 503 },
    );
  }
  return async function prepare(kid, refresh = false) {
    const fresh = cache?.until > Date.now();
    if (
      !refresh &&
      fresh &&
      (!kid || cache.keys.some((k) => k.kid === kid) || Date.now() - lastAttempt < 60000)
    )
      return cache;
    if (!loading)
      loading = load(refresh || fresh)
        .then((entry) => (cache = entry))
        .finally(() => {
          loading = undefined;
        });
    const entry = await loading;
    if (kid && !entry.keys.some((k) => k.kid === kid) && Date.now() - lastAttempt >= 60000)
      return prepare(kid, true);
    return entry;
  };
}
export const prepareGoogleKeys = googleKeys();
