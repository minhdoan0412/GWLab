-- GWLab accounts and Premium. Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again: it drops and recreates its own functions and policies, and keeps existing rows.

-- ---------- profiles: one row per signed-in user ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text,
  name          text,
  created_at    timestamptz not null default now(),
  trial_ends_at timestamptz not null default now() + interval '7 days',  -- free Premium trial
  premium_until timestamptz,                                             -- set when someone pays (or by you, by hand)
  suggest_gws   int[]   not null default '{}',  -- gameweeks whose suggested squad a free user has opened (2 allowed)
  is_admin      boolean not null default false, -- admins can publish the weekly suggestion from the site
  waitlist      boolean not null default false, -- asked to be told when payments open
  alerts_email  boolean not null default false, -- wants price-change emails (Premium)
  last_alert    date,
  lang          text    not null default 'en',
  source        text,                           -- where they heard about GWLab
  team          jsonb,                          -- their saved squad, synced across devices
  watchlist     int[]   not null default '{}'   -- extra players to get price alerts for
);

alter table public.profiles enable row level security;
drop policy if exists "profiles: read own" on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: read own"   on public.profiles for select to authenticated using (auth.uid() = id);
create policy "profiles: update own" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
-- Users may change only these columns; trial, Premium, admin and the suggestion counter are server-only.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (waitlist, alerts_email, lang, source, team, watchlist) on public.profiles to authenticated;

-- A profile is created automatically when someone signs in for the first time.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Premium check ----------
create or replace function public.is_premium() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(premium_until > now(), false) or trial_ends_at > now()
                   from public.profiles where id = auth.uid()), false);
$$;

-- ---------- premium content (the weekly suggested squad) ----------
-- No policies on purpose: nobody can read this table directly, only through get_suggestion().
create table if not exists public.premium_content (
  key        text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.premium_content enable row level security;
revoke all on public.premium_content from anon, authenticated;

-- Returns {status: ok|locked|signin|none, data, left, premium}.
-- Premium and trial users always get it; free users may open 2 different gameweeks' suggestions.
create or replace function public.get_suggestion() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
  s jsonb;
  g int;
  free_left constant int := 2;
begin
  if auth.uid() is null then return jsonb_build_object('status', 'signin'); end if;
  select * into p from public.profiles where id = auth.uid() for update;
  if not found then return jsonb_build_object('status', 'signin'); end if;
  select data into s from public.premium_content where key = 'suggestion';
  if s is null then return jsonb_build_object('status', 'none'); end if;
  if coalesce(p.premium_until > now(), false) or p.trial_ends_at > now() then
    return jsonb_build_object('status', 'ok', 'data', s, 'premium', true);
  end if;
  g := (s->>'gw')::int;
  if g = any(p.suggest_gws) then
    return jsonb_build_object('status', 'ok', 'data', s, 'left', greatest(0, free_left - cardinality(p.suggest_gws)));
  end if;
  if cardinality(p.suggest_gws) >= free_left then return jsonb_build_object('status', 'locked'); end if;
  update public.profiles set suggest_gws = array_append(suggest_gws, g) where id = p.id;
  return jsonb_build_object('status', 'ok', 'data', s, 'left', free_left - cardinality(p.suggest_gws) - 1);
end $$;

-- Admins publish the suggestion straight from the team planner.
create or replace function public.set_suggestion(d jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'not allowed';
  end if;
  if jsonb_array_length(d->'squad') <> 15 or jsonb_array_length(d->'xi') <> 11 then
    raise exception 'a suggestion needs 15 players and an XI of 11';
  end if;
  insert into public.premium_content (key, data, updated_at) values ('suggestion', d, now())
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;

-- Lets a user delete their own account and everything stored about them.
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.get_suggestion(), public.set_suggestion(jsonb), public.delete_me(), public.is_premium() from public, anon;
grant execute on function public.get_suggestion(), public.set_suggestion(jsonb), public.delete_me(), public.is_premium() to authenticated;

-- ---------- this week's suggestion (GW16), so the feature works straight away ----------
insert into public.premium_content (key, data) values ('suggestion', $json${"gw":16,"updated":"2026-12-16","squad":[109,572,115,4,566,334,539,124,68,15,480,183,411,346,79],"xi":[109,115,4,566,124,68,15,480,411,346,79],"cap":411,"vc":115,"sources":[{"title":"Fantasy Football Scout – GW16 early Scout Picks","url":"https://www.fantasyfootballscout.co.uk/2026/12/14/fpl-gameweek-16-early-scout-picks-three-double-ups"},{"title":"Fantasy Football Scout – When to Free Hit","url":"https://www.fantasyfootballscout.co.uk/2026/12/15/when-to-free-hit-in-fpl-gameweek-16-17-18-or-19"},{"title":"RotoWire – FPL GW16 rankings","url":"https://www.rotowire.com/soccer/article/fpl-gameweek-16-rankings-best-players-captain-picks-gw16-151695"},{"title":"MyFootballFacts – GW16 Team of the Week","url":"https://www.myfootballfacts.com/fantasy-premier-league/"},{"title":"FPL Copilot – Best FPL team GW16","url":"https://fplcopilot.com/blog/fpl-team-gw16"}]}$json$::jsonb) on conflict (key) do nothing;

-- After your first sign-in, make yourself an admin (use your own email):
--   update public.profiles set is_admin = true where email = 'you@example.com';
-- Give someone Premium by hand (e.g. a partner), 90 days:
--   update public.profiles set premium_until = now() + interval '90 days' where email = 'them@example.com';
-- People waiting for payments to open:
--   select email, created_at from public.profiles where waitlist order by created_at;
