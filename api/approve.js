// Kay's one-click approval from the new sign-in email: the link opens this page, its button approves the visitor
// (30 visits over 15 days). A button rather than the link itself, because mail scanners open links on their own.
import { config, approveOk } from './_lib.js';

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const page = (title, body, status = 200) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#060b16;color:#e8eefc;font:16px/1.5 system-ui,sans-serif}
main{max-width:30rem;padding:32px}h1{font-size:1.4rem}button{padding:12px 22px;border:0;border-radius:999px;background:#4f9dff;color:#04101f;font:inherit;font-weight:700;cursor:pointer}
a{color:#7cc4ff}</style></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`,
{ status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

const bad = () => page('This link has expired', '<p>Approve them on your <a href="/admin.html">admin page</a> instead.</p>', 400);

export function GET(request) {
  const q = new URL(request.url).searchParams;
  if (!approveOk(q)) return bad();
  return page(`Approve ${q.get('m')}?`, `<p>They get the full CV for 30 visits over the next 15 days.</p>
<form method="post"><button type="submit">Approve</button></form>`);
}

export async function POST(request) {
  const q = new URL(request.url).searchParams;
  if (!approveOk(q)) return bad();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return page('Not set up yet', '<p>Add SUPABASE_SERVICE_ROLE_KEY in Vercel, or approve them on your <a href="/admin.html">admin page</a>.</p>', 500);
  const { url } = config();
  const r = await fetch(`${url}/rest/v1/cv_access?user_id=eq.${encodeURIComponent(q.get('u'))}`, {
    method: 'PATCH',
    headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}), 'content-type': 'application/json', prefer: 'return=representation' },
    body: JSON.stringify({ approved_at: new Date().toISOString(), max_uses: 30, uses: 0, expires_at: new Date(Date.now() + 15 * 864e5).toISOString() }),
  }).catch(() => null);
  const rows = r?.ok ? await r.json() : null;
  if (!rows?.length) return page('Couldn\'t approve', `<p>Something went wrong${r ? ` (${r.status})` : ''}. Try your <a href="/admin.html">admin page</a>.</p>`, 502);
  return page(`Approved ${q.get('m')}`, '<p>Their CV opens fully within a few seconds. They have 30 visits over the next 15 days.</p>');
}
