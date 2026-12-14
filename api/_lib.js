// Shared by the API routes (Vercel skips files starting with _ when it makes routes).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

export const ROOT = path.join(process.cwd(), 'content'); // the locked files, bundled with the functions (vercel.json includeFiles)
export const DAYS = 14; // a sign-in link keeps its device unlocked this long

const env = k => {
  if (!process.env[k]) throw new Error(`Missing environment variable ${k}`);
  return process.env[k];
};
export const config = () => ({ url: env('SUPABASE_URL'), anon: env('SUPABASE_ANON_KEY') });

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } });

// Who is asking: 200 for a valid Supabase session whose sign-in link was opened under 14 days ago,
// 403 when that sign-in is older (the visitor verifies again), 401 for anything else.
export async function visitor(request) {
  const token = (request.headers.get('authorization') || '').match(/^Bearer (\S+)$/)?.[1];
  if (!token) return 401;
  const { url, anon } = config();
  const r = await fetch(`${url}/auth/v1/user`, { headers: { authorization: `Bearer ${token}`, apikey: anon } }); // Supabase checks signature and expiry
  if (!r.ok) return 401;
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  // amr: how this session signed in, with the time; it stays the same when the session refreshes, so it marks when the link was opened
  const signedIn = Math.max(0, ...(claims.amr || []).map(a => a.timestamp || 0));
  return Date.now() / 1000 - signedIn > DAYS * 86400 ? 403 : 200;
}

// Signed links to the locked pictures and audio, so <img> and <audio> can load them without the session token
const sign = (f, exp) => createHmac('sha256', env('ASSET_SECRET')).update(`${f}\n${exp}`).digest('base64url');
export const signedUrl = (f, exp) => `/api/asset?f=${encodeURIComponent(f)}&e=${exp}&s=${sign(f, exp)}`;
export const signatureOk = (f, exp, s) => {
  if (!(Number(exp) > Date.now() / 1000)) return false;
  const a = Buffer.from(sign(f, exp)), b = Buffer.from(String(s || ''));
  return a.length === b.length && timingSafeEqual(a, b);
};
export const FILE = /^(img|audio)\/[\w-]+\.(webp|mp3)$/;
export const lockedFiles = async () =>
  (await Promise.all(['img', 'audio'].map(async d => (await readdir(path.join(ROOT, d))).map(n => `${d}/${n}`)))).flat().filter(f => FILE.test(f));
