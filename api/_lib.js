// Shared by the API routes (Vercel skips files starting with _ when it makes routes).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

export const ROOT = path.join(process.cwd(), 'content'); // the locked files, bundled with the functions (vercel.json includeFiles)
export const DAYS = 14; // a sign-in link keeps its device unlocked this long
export const OWNER = 'kay@foundryx.my'; // always sees the full CV, and gets an email for each new self sign-in (also in supabase/setup.sql)

const env = k => {
  if (!process.env[k]) throw new Error(`Missing environment variable ${k}`);
  return process.env[k];
};
export const config = () => ({ url: env('SUPABASE_URL'), anon: env('SUPABASE_ANON_KEY') });

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } });

// Who is asking. status: 200 for a valid Supabase session whose sign-in (email link, Google or passcode) was under 14 days ago,
// 403 when that sign-in is older, or its passcode has since expired (the visitor signs in again), 401 for anything else.
export async function visitor(request) {
  const token = (request.headers.get('authorization') || '').match(/^Bearer (\S+)$/)?.[1];
  if (!token) return { status: 401 };
  const { url, anon } = config();
  const r = await fetch(`${url}/auth/v1/user`, { headers: { authorization: `Bearer ${token}`, apikey: anon } }); // Supabase checks signature and expiry
  if (!r.ok) return { status: 401 };
  const user = await r.json();
  if (user.is_anonymous) { // a passcode visitor: a guest session that traded a passcode (README: redeem_code)
    const a = await fetch(`${url}/rest/v1/rpc/code_access`, {
      method: 'POST', body: '{}', headers: { authorization: `Bearer ${token}`, apikey: anon, 'content-type': 'application/json' },
    });
    const access = a.ok ? await a.json() : 'none';
    if (access !== 'ok') return { status: access === 'expired' ? 403 : 401 };
  }
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  // amr: how this session signed in, with the time; it stays the same when the session refreshes, so it marks when the sign-in happened
  const amr = (claims.amr || []).reduce((a, b) => ((b.timestamp || 0) > (a.timestamp || 0) ? b : a), {});
  const age = Date.now() / 1000 - (amr.timestamp || 0);
  return { status: age > DAYS * 86400 ? 403 : 200, token, method: amr.method, fresh: age < 300,
    id: user.id, email: user.email, guest: !!user.is_anonymous };
}

// One row in cv_events per unlock: who (filled in by the database from the session), device and place (from Vercel).
// Written with the visitor's own session, which the table's rules allow only for their own rows. A failure never blocks the CV.
export async function logVisit(request, v) {
  const h = request.headers, { url, anon } = config();
  const ua = h.get('user-agent') || '';
  const row = {
    kind: 'visit',
    signin: v.fresh, // a sign-in in the last 5 minutes, rather than a return visit
    method: { oauth: 'google', otp: 'email', anonymous: 'passcode' }[v.method] || v.method,
    device: /Mobi|Android|iPhone|iPad/.test(ua) ? 'phone' : 'desktop',
    country: h.get('x-vercel-ip-country'),
    city: h.get('x-vercel-ip-city') && decodeURIComponent(h.get('x-vercel-ip-city')),
    ua: ua.slice(0, 300),
  };
  try {
    await fetch(`${url}/rest/v1/cv_events`, {
      method: 'POST', body: JSON.stringify(row),
      headers: { apikey: anon, authorization: `Bearer ${v.token}`, 'content-type': 'application/json', prefer: 'return=minimal' },
    });
  } catch { /* the table may not exist yet */ }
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

// How much of the CV a visitor gets (README: cv_visit). Passcode guests and the owner get it all; a self sign-in gets
// Home and Contact until 15 minutes after their first sign-in or Kay's approval. count: this request is a visit.
export async function access(v, count) {
  if (v.guest || v.email === OWNER) return { level: 'full', approved: !v.guest };
  const { url, anon } = config();
  try {
    const r = await fetch(`${url}/rest/v1/rpc/cv_visit`, {
      method: 'POST', body: JSON.stringify({ p_count: count }),
      headers: { authorization: `Bearer ${v.token}`, apikey: anon, 'content-type': 'application/json' },
    });
    if (r.ok) return await r.json();
  } catch { /* below */ }
  return { level: 'waiting' }; // the table isn't there yet, or Supabase is down: show only Home and Contact
}

// Approve links in Kay's email: signed, so only that email can approve that visitor; valid 7 days
export const approveLink = (origin, v) => {
  const exp = Math.floor(Date.now() / 1000) + 7 * 86400, what = `approve\n${v.id}\n${v.email}`;
  return `${origin}/api/approve?u=${v.id}&m=${encodeURIComponent(v.email)}&e=${exp}&s=${sign(what, exp)}`;
};
export const approveOk = q => signatureOk(`approve\n${q.get('u')}\n${q.get('m')}`, q.get('e'), q.get('s'));

// Email Kay about a new self sign-in (Gmail with an app password: GMAIL_USER, GMAIL_APP_PASSWORD). A failure never blocks the CV.
export async function notify(request, v) {
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return;
  const h = request.headers, origin = new URL(request.url).origin;
  const place = [h.get('x-vercel-ip-city') && decodeURIComponent(h.get('x-vercel-ip-city')), h.get('x-vercel-ip-country')].filter(Boolean).join(', ');
  const how = { oauth: 'Google', otp: 'an email link' }[v.method] || v.method;
  const link = approveLink(origin, v), esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const lines = [`${v.email} signed in to your CV with ${how}${place ? ` from ${place}` : ''}.`,
    'They see Home and Contact now, and the rest after 15 minutes, for this one visit.'];
  try {
    const { default: mail } = await import('nodemailer');
    await mail.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } }).sendMail({
      from: `Kay's CV <${process.env.GMAIL_USER}>`, to: OWNER, subject: `CV sign-in: ${v.email}`,
      text: `${lines.join('\n')}\n\nApprove (30 visits over 15 days): ${link}`,
      html: `<p>${lines.map(esc).join('<br>')}</p><p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#4f9dff;color:#04101f;font-weight:700;text-decoration:none">Approve: 30 visits over 15 days</a></p>`,
    });
  } catch (e) { console.error('notify failed', e.message); }
}
