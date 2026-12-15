// The locked CV: its markup, its script and signed links to its pictures, for a verified visitor only.
// A self sign-in waiting for its 15 minutes or for Kay's approval gets only Home and Contact (see access() in _lib.js).
// ?check answers only how much they may see, for the page to ask while they wait.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, json, visitor, access, logVisit, notify, lockedFiles, signedUrl } from './_lib.js';

// Home and Contact only: About, Journey and Skills become empty cards that show the wait, the tour button becomes the
// wait note, and the intro (which tells the whole story) goes. Throws if cv.html no longer has these pieces, so nothing leaks.
const cut = (html, from, to, put) => {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`cv.html: can't find ${from}`);
  return html.slice(0, a) + put + html.slice(b + to.length);
};
function limited(html) {
  for (const [id, title] of [['about', 'About'], ['journey', 'Journey'], ['skills', 'Skills']]) {
    html = cut(html, `<section class="screen s-${id}"`, '\n  </section>',
      `<section class="screen s-${id} s-wait" id="${id}" data-title="${title}" tabindex="-1" aria-labelledby="h-${id}">
    <div class="wrap wait-screen"><h2 class="reveal" id="h-${id}">${title}</h2><p class="wait-note reveal"></p></div>
  </section>`);
  }
  html = cut(html, '<div class="cta" data-part="cta">', '\n    </div>', '<div class="cta" data-part="cta"><p class="wait-note wait-cta"></p></div>');
  return cut(html, '<dialog id="intro"', '</dialog>', '');
}

export async function GET(request) {
  const v = await visitor(request);
  if (v.status !== 200) return json({ error: v.status === 403 ? 'expired' : 'signin' }, v.status);
  const q = new URL(request.url).searchParams;
  if (q.has('check')) return json({ access: await access(v, false) });
  const a = await access(v, !q.has('review'));
  if (!q.has('review')) await logVisit(request, v);
  if (a.new) await notify(request, v);
  let html = await readFile(path.join(ROOT, 'cv.html'), 'utf8');
  if (a.level !== 'full') html = limited(html);
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600; // picture links last 12 hours
  const files = (await lockedFiles()).filter(f => a.level === 'full' || html.includes(`assets/${f}`)); // a limited page gets only its own pictures
  const assets = Object.fromEntries(files.map(f => [f, signedUrl(f, exp)]));
  html = html.replace(/assets\/((?:img|audio)\/[\w.-]+)/g, (m, f) => (assets[f] ? assets[f].replaceAll('&', '&amp;') : m));
  const app = await readFile(path.join(ROOT, 'app.js'), 'utf8');
  return json({ html, app, assets, access: { level: a.level, unlock_at: a.unlock_at || null, approved: !!a.approved } });
}
