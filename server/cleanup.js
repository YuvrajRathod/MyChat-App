// Only retire legacy MyChat listeners from this project or its known earlier workspace.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const folders = new Set([
  root,
  join(homedir(), 'Documents/Codex/2026-12-24/new-chat/MyChat_App'),
  join(homedir(), 'This Mac/PROJECT/MyChat_App'),
]);
function lsof(...args) {
  return execFileSync('/usr/sbin/lsof', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 2500,
  }).trim();
}
function legacy(port) {
  const pid = lsof('-nP', '-t', '-iTCP:' + port, '-sTCP:LISTEN');
  if (!/^\d+$/.test(pid)) return;
  const cwd = lsof('-a', '-p', pid, '-d', 'cwd', '-Fn')
    .split('\n')
    .find((v) => v.startsWith('n'))
    ?.slice(1);
  if (
    !folders.has(cwd) ||
    !existsSync(join(cwd, 'server/google-keys.js')) ||
    !/^n.*\/node$/m.test(lsof('-a', '-p', pid, '-d', 'txt', '-Fn'))
  )
    return;
  return Number(pid);
}
async function config(port) {
  const r = await fetch('http://127.0.0.1:' + port + '/config', {
    redirect: 'error',
    signal: AbortSignal.timeout(2000),
  });
  if (!r.ok) throw Error('Not MyChat');
  return r.json();
}
export async function cleanup(dryRun = false) {
  if (process.platform !== 'darwin') return;
  const current = await config(3001);
  if (!current.client || !Array.isArray(current.ice)) return;
  for (const port of [3000, 3002]) {
    let pid;
    try {
      pid = legacy(port);
      if (!pid) continue;
      const other = await config(port);
      if (other.client !== current.client || !Array.isArray(other.ice) || legacy(port) !== pid) continue;
      if (!dryRun) process.kill(pid, 'SIGTERM');
      console.log(dryRun ? 'Verified legacy MyChat' : 'Stopped legacy MyChat', port, pid);
    } catch (e) {
      if (pid) console.warn('Could not stop legacy MyChat', port, e.code || e.name);
    }
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  cleanup(process.argv.includes('--check')).catch(() =>
    console.warn('Could not verify MyChat on port 3001'),
  );
