// One locked picture or audio file, for a link signed by api/content.js that hasn't expired.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, FILE, signatureOk } from './_lib.js';

const TYPES = { webp: 'image/webp', mp3: 'audio/mpeg' };

export async function GET(request) {
  const q = new URL(request.url).searchParams, f = q.get('f') || '';
  if (!FILE.test(f) || !signatureOk(f, q.get('e'), q.get('s'))) return new Response('Not found', { status: 404 });
  try {
    const body = await readFile(path.join(ROOT, f));
    return new Response(body, { headers: { 'content-type': TYPES[f.split('.').pop()], 'cache-control': 'private, max-age=43200' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
