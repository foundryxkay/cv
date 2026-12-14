# Kay Choon Yip — Interactive CV

A private one-page CV. Anyone can see the hero (name, title, tagline, quote, photo); the rest stays blurred,
scrambled placeholder text until the visitor signs in with an email link. The real content is never in the
public page, so it can't be uncovered by editing the page in the browser.

- `public/` — what everyone gets: `index.html` (hero + placeholders + sign-in dialog), `assets/style.css`,
  `assets/gate.js` (the lock), the portrait and background
- `content/` — the locked CV: `cv.html` (markup), `app.js` (interactions), `img/`, `audio/`. Only the API serves it.
- `api/` — Vercel functions: `config` (Supabase project), `content` (the locked CV, for a verified visitor),
  `asset` (one picture or audio file, through a signed link that lasts 12 hours)

## How access works

1. A visitor clicks anywhere, then signs in with Google or enters their email. Supabase Auth emails a sign-in link
   (sent from your Google account).
2. Finishing the Google sign-in, or opening the link, signs in that browser. `api/content` checks the session with Supabase and that the link was
   opened under 14 days ago, then sends the CV.
3. After 14 days that device asks again, and a new link is sent, even for an email used before.
   A new device always needs its own link. Every email that has signed in is listed under
   Supabase → Authentication → Users.

## Set up (once)

**Google** (the account the links are sent from): turn on 2-Step Verification, then create an app password at
myaccount.google.com/apppasswords. Google caps sending at about 500 emails a day (2,000 on Google Workspace).

**Supabase** (supabase.com): create a project, then
- Authentication → Sign In / Providers: Email on, "Allow new users to sign up" on, "Confirm email" on.
- Authentication → Emails → SMTP Settings: enable custom SMTP. Host `smtp.gmail.com`, port `465`,
  username = your full Google email, password = the 16-letter app password (no spaces),
  sender email = that same Google email (Gmail rewrites any other sender to it), sender name `Kay Choon Yip`.
- Authentication → Rate Limits: raise "emails sent per hour" (the default is very low).
- Authentication → URL Configuration: Site URL and Redirect URLs = your site address, e.g. `https://kaycv.vercel.app`.
- Authentication → Sign In / Providers → Google: turn on, paste the Client ID and Client Secret from Google Cloud
  (below), and copy the Callback URL it shows (`https://<project>.supabase.co/auth/v1/callback`).
- Optional: edit the Magic Link and Confirm signup email templates to say what the link is for.
- Copy Project URL and the anon (public) key from Project Settings → API.

**Google Cloud** (console.cloud.google.com), for "Continue with Google": create a project, then
- Google Auth Platform → Branding: app name (e.g. "Kay Choon Yip CV"), support email; Audience: External,
  then **Publish app** (while it says "Testing", only test users you list can sign in).
- Clients → Create client → Web application. Authorized redirect URI = the Supabase Callback URL above.
  Copy the Client ID and Client Secret into Supabase.

**Vercel** (vercel.com): import this GitHub repo (no framework, no build command; `vercel.json` sets the rest) and
add these environment variables, then deploy:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL, e.g. `https://abcd.supabase.co` |
| `SUPABASE_ANON_KEY` | the anon public key |
| `ASSET_SECRET` | any long random string, e.g. from `openssl rand -base64 32` |

Changing `ASSET_SECRET` makes every picture link already handed out stop working.

## Activity log

Each unlock records who signed in (or came back), when, how (Google or email link), the device and the city/country.
While the CV is open it records the time spent on each screen and where people click. To review:

- **`/admin.html`** on your site: people, every sign-in and visit, time per screen and the most clicked things.
  It uses your sign-in from the CV page, so sign in there first with the owner email.
- **`/?heatmap`**: the CV with everyone's clicks glowing over each screen, for your window's device type
  (open it on a phone, or a narrow window, to see phone clicks). Your own reviewing isn't recorded.

Set up once: Supabase → SQL Editor → New query, paste this with **your own email** in the last policy, and Run.

```sql
create table public.cv_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  email text not null default (auth.jwt() ->> 'email'),
  kind text not null check (kind in ('visit', 'view', 'click')),
  screen text, x real, y real, target text, ms integer,
  signin boolean, method text, device text, country text, city text, ua text
);
alter table public.cv_events enable row level security;
-- visitors can only add rows as themselves
create policy "add own events" on public.cv_events for insert to authenticated
  with check (user_id = auth.uid() and email = auth.jwt() ->> 'email');
-- only the owner can read them (put your email here)
create policy "owner reads" on public.cv_events for select to authenticated
  using (auth.jwt() ->> 'email' = 'you@example.com');
```

Deleting a user in Supabase also deletes their activity.

## Edit

Text is in `content/cv.html` (and the hero in `public/index.html`); interactions in `content/app.js`.
Each `data-part` in `cv.html` replaces the placeholder with the same `data-slot` in `public/index.html`.
Previewing needs the API, so run `vercel dev` with the variables above.
