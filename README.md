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
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | the Gmail address and app password that email you about new sign-ins (can be the same as Supabase's SMTP) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API keys → the **secret** / service_role key; lets the email's Approve button work. Never share it. |
| `CAPTCHA_SITE_KEY` | only if CAPTCHA protection is on in Supabase (below): the provider's **site key** |

Changing `ASSET_SECRET` makes every picture link already handed out stop working.

**CAPTCHA (optional).** If Supabase → Authentication → Attack Protection → **Enable CAPTCHA protection** is on, every
email link and passcode sign-in needs a human check, so the page must show one:
1. In the provider (Cloudflare Turnstile or hCaptcha), add `k.foundryx.my` (and any other domain the site runs on) to the widget's domains.
2. Put the **secret key** in Supabase Attack Protection, and the **site key** in Vercel as `CAPTCHA_SITE_KEY`, then redeploy.
   A key starting with `0x` is used as Turnstile; anything else as hCaptcha. It must be the same provider chosen in Supabase.

Google sign-in does not need the check.

## Self sign-ins and approval

Someone who signs in with an email link or Google (other than you) gets **one visit**: Home and Contact at once, and the rest
of the CV 15 minutes after their first sign-in. A visit ends after 30 minutes without activity. You get an email for each new
sign-in; its **Approve** button (or Approve on `/admin.html` → Self sign-ins) gives them **30 visits over 15 days**, and their open
page unlocks within seconds. When those run out, Home and Contact remain until you Extend. Passcode visitors are not affected.
Only approved visitors can make invite links. Needs `supabase/setup.sql` and the Vercel variables above.

## Activity log

Each unlock records who signed in (or came back), when, how (Google or email link), the device and the city/country.
While the CV is open it records the time spent on each screen and where people click. To review:

- **`/admin.html`** on your site: people, every sign-in and visit, time per screen and the most clicked things.
  It uses your sign-in from the CV page, so sign in there first with the owner email.
- **`/?heatmap`**: the CV with everyone's clicks glowing over each screen, for your window's device type
  (open it on a phone, or a narrow window, to see phone clicks). Your own reviewing isn't recorded.

Set up once: run [`supabase/setup.sql`](supabase/setup.sql) (see Passcodes and invites below; it sets up both).

Deleting a user in Supabase also deletes their activity.

## Passcodes and invites

Besides the email link and Google, a visitor can enter a **passcode**, or open an **invite link** (`/#invite=CODE`),
which fills it in for them. A passcode works a set number of times until its expiry date; each device that uses it
stays unlocked for 14 days, or until the passcode expires, whichever comes first.

- **You** (the owner email) make passcodes on `/admin.html` → Passcodes: code, how many times, expiry, a note.
  Adding one copies its invite link. Each row's note, allowed uses and expiry can be edited in place (Save appears once
  something changes). "Deactivate" ends it now, and anyone who got in with it loses access; a later expiry turns it back on
  (they enter the code again).
- **Share** (top bar, far right) is there for everyone. A visitor you have approved (or you) gets a one-use invite link,
  valid 7 days, up to 5 a day; their invites appear in your Passcodes list with their email under "Made by". A visitor still
  waiting for approval gets the plain address, so whoever opens it signs in and waits too. Anyone not signed in with their own
  email or Google (including passcode visitors) is asked to sign in first.
- Passcode visitors show in the activity log as "Passcode CODE", which is also what `cv_events.email` holds for them.

Set up once:
1. Supabase → Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**
   (a passcode visitor gets a guest session, which only works once it has traded a valid passcode).
2. Supabase → SQL Editor → New query, paste all of [`supabase/setup.sql`](supabase/setup.sql) and Run. It ends by listing
   the four `cv_` tables; it is safe to run again. The owner email is in `is_owner`.

## Edit

Text is in `content/cv.html` (and the hero in `public/index.html`); interactions in `content/app.js`.
Each `data-part` in `cv.html` replaces the placeholder with the same `data-slot` in `public/index.html`.
Previewing needs the API, so run `vercel dev` with the variables above.
