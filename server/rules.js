import { createPublicKey, verify } from 'node:crypto';
export function check(ok, message = 'Access denied', status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export function clean(value, max = 4000) {
  check(
    typeof value === 'string' && value.trim() && value.trim().length <= max,
    'Enter 1–' + max + ' characters',
    400,
  );
  return value.trim();
}
export function member(room, id) {
  check(room?.members.includes(id));
  return room;
}
export function permitted(room, people) {
  if (!room.group)
    check(
      !people.some((p) => room.members.some((id) => p.blocked?.includes(id))),
      'Messaging unavailable',
    );
}
export function fileType(b) {
  const starts = (...a) => a.every((v, i) => b[i] === v);
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return 'image/png';
  if (starts(255, 216, 255)) return 'image/jpeg';
  if (b.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (starts(26, 69, 223, 163)) return 'audio/webm';
  if (b.subarray(4, 8).toString() === 'ftyp') return 'audio/mp4';
  check(false, 'Use PNG, JPG, PDF or a recorded voice message', 400);
}
import { prepareGoogleKeys } from './google-keys.js';
export async function google(token, client) {
  const [a, b, s, ...extra] = clean(token, 10000).split('.');
  const decode = (x) => JSON.parse(Buffer.from(x, 'base64url'));
  const header = decode(a);
  check(!extra.length && header.alg === 'RS256');
  check(typeof header.kid === 'string');
  const { keys } = await prepareGoogleKeys(header.kid);
  const key = keys.find((k) => k.kid === header.kid);
  check(
    key &&
      verify(
        'RSA-SHA256',
        Buffer.from(a + '.' + b),
        createPublicKey({ key, format: 'jwk' }),
        Buffer.from(s, 'base64url'),
      ),
    'Google could not verify this sign-in. Select your account and try again.',
    403,
  );
  const data = decode(b);
  check(
    Number.isFinite(data.exp) && data.exp > Date.now() / 1000,
    'Google sign-in expired. Choose your account again.',
    401,
  );
  check(
    data.aud === client,
    'Google sign-in is configured for a different app. Open http://localhost:3001 and retry.',
    403,
  );
  check(
    ['https://accounts.google.com', 'accounts.google.com'].includes(data.iss) &&
      data.email_verified === true &&
      /^\d+$/.test(data.sub),
  );
  return { id: data.sub, name: data.name || data.given_name || 'Member', picture: data.picture };
}
export function rank(texts, vectors) {
  const [q, ...rows] = vectors;
  const norm = (x) => Math.hypot(...x) || 1;
  return rows
    .map((v, i) => ({
      text: texts[i],
      score: v.reduce((n, x, j) => n + x * q[j], 0) / (norm(q) * norm(v)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((r) => r.text)
    .join('\n\n');
}
