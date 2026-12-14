// The Supabase project the page signs visitors in with. The anon key is meant to be public; access is decided in api/content.js.
import { config, json } from './_lib.js';

export function GET() {
  return json(config());
}
