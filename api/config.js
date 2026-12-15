// The Supabase project the page signs visitors in with, and the CAPTCHA site key if Supabase's CAPTCHA protection is on.
// The anon key and site key are meant to be public; access is decided in api/content.js.
import { config, json } from './_lib.js';

export function GET() {
  return json({ ...config(), captcha: process.env.CAPTCHA_SITE_KEY || null });
}
