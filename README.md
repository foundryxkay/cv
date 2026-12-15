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
| `CAPTCHA_SITE_KEY` | only if CAPTCHA protection is on in Supabase (below): the provider's **site key** |

Changing `ASSET_SECRET` makes every picture link already handed out stop working.

**CAPTCHA (optional).** If Supabase → Authentication → Attack Protection → **Enable CAPTCHA protection** is on, every
email link and passcode sign-in needs a human check, so the page must show one:
1. In the provider (Cloudflare Turnstile or hCaptcha), add `k.foundryx.my` (and any other domain the site runs on) to the widget's domains.
2. Put the **secret key** in Supabase Attack Protection, and the **site key** in Vercel as `CAPTCHA_SITE_KEY`, then redeploy.
   A key starting with `0x` is used as Turnstile; anything else as hCaptcha. It must be the same provider chosen in Supabase.

Google sign-in does not need the check.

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

## Passcodes and invites

Besides the email link and Google, a visitor can enter a **passcode**, or open an **invite link** (`/#invite=CODE`),
which fills it in for them. A passcode works a set number of times until its expiry date; each device that uses it
stays unlocked for 14 days, or until the passcode expires, whichever comes first.

- **You** (the owner email) make passcodes on `/admin.html` → Passcodes: code, how many times, expiry, a note.
  Adding one copies its invite link. "Expire now" ends it, and anyone who got in with it loses access.
- **Anyone signed in with email or Google** gets "Invite someone to see this CV" on the Contact screen: a one-use link,
  valid 7 days, up to 5 a day. Their invites appear in your Passcodes list with their email under "Made by".
- Passcode visitors show in the activity log as "Passcode CODE".

Set up once:
1. Supabase → Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**
   (a passcode visitor gets a guest session, which only works once it has traded a valid passcode).
2. Supabase → SQL Editor → New query, paste this and Run (after the activity log SQL above). The owner email is in `is_owner`.

```sql
create or replace function public.is_owner() returns boolean language sql stable
  as $$ select coalesce(auth.jwt() ->> 'email', '') = 'kay@foundryx.my' $$;

create table public.cv_codes (
  code text primary key check (code = upper(code) and length(code) between 4 and 40),
  max_uses integer not null default 1 check (max_uses > 0),
  uses integer not null default 0,
  expires_at timestamptz not null,
  note text,
  created_by text not null default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
alter table public.cv_codes enable row level security;
create policy "owner manages codes" on public.cv_codes for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

create table public.cv_redemptions (
  user_id uuid primary key references auth.users on delete cascade,
  code text not null references public.cv_codes on delete cascade,
  at timestamptz not null default now()
);
alter table public.cv_redemptions enable row level security;
create policy "owner reads redemptions" on public.cv_redemptions for select to authenticated using (public.is_owner());

create table public.cv_code_tries (user_id uuid not null, at timestamptz not null default now());
alter table public.cv_code_tries enable row level security; -- no policies: only the functions below use it

-- a guest trades a passcode for access: 'ok', 'invalid', 'used up', 'expired' or 'too many' (10 wrong tries an hour)
create or replace function public.redeem_code(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c cv_codes;
begin
  if auth.uid() is null then return 'invalid'; end if;
  if (select count(*) from cv_code_tries where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then return 'too many'; end if;
  select * into c from cv_codes where code = upper(trim(p_code)) for update;
  if not found then insert into cv_code_tries (user_id) values (auth.uid()); return 'invalid'; end if;
  if c.expires_at <= now() then return 'expired'; end if;
  if exists (select 1 from cv_redemptions where user_id = auth.uid()) then return 'ok'; end if;
  if c.uses >= c.max_uses then return 'used up'; end if;
  update cv_codes set uses = uses + 1 where code = c.code;
  insert into cv_redemptions (user_id, code) values (auth.uid(), c.code);
  return 'ok';
end $$;

-- asked by the site for a guest: 'ok', 'expired' (its passcode has expired) or 'none'
create or replace function public.code_access() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select case when c.expires_at > now() then 'ok' else 'expired' end
    from cv_redemptions r join cv_codes c using (code) where r.user_id = auth.uid()), 'none')
$$;

-- a visitor signed in with email or Google makes a one-use invite, valid 7 days (5 a day; no limit for the owner)
create or replace function public.create_invite() returns text
language plpgsql security definer set search_path = public as $$
declare me text := auth.jwt() ->> 'email'; k text;
begin
  if coalesce(me, '') = '' or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then return null; end if;
  if not is_owner() and (select count(*) from cv_codes where created_by = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'invite limit reached';
  end if;
  k := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into cv_codes (code, max_uses, expires_at, note, created_by) values (k, 1, now() + interval '7 days', 'invite', me);
  return k;
end $$;

revoke execute on function public.redeem_code(text), public.code_access(), public.create_invite() from public, anon;
grant execute on function public.redeem_code(text), public.code_access(), public.create_invite() to authenticated;

-- guests have no email: let the activity log take their rows, and let only the owner read it
alter table public.cv_events alter column email drop not null;
drop policy "add own events" on public.cv_events;
create policy "add own events" on public.cv_events for insert to authenticated
  with check (user_id = auth.uid() and email is not distinct from auth.jwt() ->> 'email');
drop policy "owner reads" on public.cv_events;
create policy "owner reads" on public.cv_events for select to authenticated using (public.is_owner());
```

## Edit

Text is in `content/cv.html` (and the hero in `public/index.html`); interactions in `content/app.js`.
Each `data-part` in `cv.html` replaces the placeholder with the same `data-slot` in `public/index.html`.
Previewing needs the API, so run `vercel dev` with the variables above.
