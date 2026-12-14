// The locked CV: its markup, its script and signed links to its pictures, for a verified visitor only.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, json, visitor, logVisit, lockedFiles, signedUrl } from './_lib.js';

export async function GET(request) {
  const v = await visitor(request);
  if (v.status !== 200) return json({ error: v.status === 403 ? 'expired' : 'signin' }, v.status);
  if (!new URL(request.url).searchParams.has('review')) await logVisit(request, v);
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600; // picture links last 12 hours
  const assets = Object.fromEntries((await lockedFiles()).map(f => [f, signedUrl(f, exp)]));
  const html = (await readFile(path.join(ROOT, 'cv.html'), 'utf8'))
    .replace(/assets\/((?:img|audio)\/[\w.-]+)/g, (m, f) => (assets[f] ? assets[f].replaceAll('&', '&amp;') : m));
  const app = await readFile(path.join(ROOT, 'app.js'), 'utf8');
  return json({ html, app, assets });
}
