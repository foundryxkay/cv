-- Kay's CV: activity log, passcodes and invites. Run all of it in Supabase → SQL Editor → New query.
-- Safe to run again. The owner email is in is_owner().

create or replace function public.is_owner() returns boolean language sql stable
  as $$ select coalesce(auth.jwt() ->> 'email', '') = 'kay@foundryx.my' $$;

-- activity log: visits, time on each screen, clicks
create table if not exists public.cv_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  email text, -- the visitor's email, or 'Passcode CODE' for a passcode guest (set by the trigger below)
  kind text not null check (kind in ('visit', 'view', 'click')),
  screen text, x real, y real, target text, ms integer,
  signin boolean, method text, device text, country text, city text, ua text
);
alter table public.cv_events alter column email drop not null;
alter table public.cv_events enable row level security;
alter table public.cv_events alter column email drop default;
drop policy if exists "add own events" on public.cv_events;
create policy "add own events" on public.cv_events for insert to authenticated with check (user_id = auth.uid()); -- email: trigger below
drop policy if exists "owner reads" on public.cv_events;
create policy "owner reads" on public.cv_events for select to authenticated using (public.is_owner());

-- passcodes (the owner's, and visitors' one-use invites)
create table if not exists public.cv_codes (
  code text primary key check (code = upper(code) and length(code) between 4 and 40),
  max_uses integer not null default 1 check (max_uses > 0),
  uses integer not null default 0,
  expires_at timestamptz not null,
  note text,
  created_by text not null default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
alter table public.cv_codes enable row level security;
drop policy if exists "owner manages codes" on public.cv_codes;
create policy "owner manages codes" on public.cv_codes for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

create table if not exists public.cv_redemptions (
  user_id uuid primary key references auth.users on delete cascade,
  code text not null references public.cv_codes on delete cascade,
  at timestamptz not null default now()
);
alter table public.cv_redemptions enable row level security;
drop policy if exists "owner reads redemptions" on public.cv_redemptions;
create policy "owner reads redemptions" on public.cv_redemptions for select to authenticated using (public.is_owner());

-- each event's email comes from the sign-in, never from the visitor: their email, or the passcode a guest used
create or replace function public.cv_event_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email := coalesce(nullif(auth.jwt() ->> 'email', ''),
    (select 'Passcode ' || code from cv_redemptions where user_id = new.user_id));
  return new;
end $$;
drop trigger if exists cv_event_email on public.cv_events;
create trigger cv_event_email before insert on public.cv_events for each row execute function public.cv_event_email();
-- name passcode guests in rows recorded before this trigger existed
update public.cv_events e set email = 'Passcode ' || r.code from public.cv_redemptions r where e.email is null and r.user_id = e.user_id;

create table if not exists public.cv_code_tries (user_id uuid not null, at timestamptz not null default now());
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

notify pgrst, 'reload schema';

-- should list cv_code_tries, cv_codes, cv_events, cv_redemptions
select table_name from information_schema.tables where table_schema = 'public' and table_name like 'cv_%' order by 1;
