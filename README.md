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

## Edit

Text is in `content/cv.html` (and the hero in `public/index.html`); interactions in `content/app.js`.
Each `data-part` in `cv.html` replaces the placeholder with the same `data-slot` in `public/index.html`.
Previewing needs the API, so run `vercel dev` with the variables above.
