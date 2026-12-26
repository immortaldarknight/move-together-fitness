-- Run in Supabase Dashboard → SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  public_code text not null unique,
  name text not null default '',
  bio text not null default '',
  avatar_url text,
  instagram_url text not null default '',
  x_url text not null default '',
  interests text[] not null default '{}',
  stat_points integer not null default 0 check (stat_points between 0 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.make_public_code()
returns trigger language plpgsql as $$
declare candidate text;
begin
  if tg_op = 'UPDATE' and old.public_code is distinct from new.public_code then
    new.public_code := old.public_code;
  elsif new.public_code is null or new.public_code = '' then
    loop
      candidate := 'MT-' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8));
      exit when not exists (select 1 from public.profiles where public_code = candidate);
    end loop;
    new.public_code := candidate;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_make_public_code on public.profiles;
create trigger profiles_make_public_code
before insert or update on public.profiles
for each row execute function public.make_public_code();

alter table public.profiles enable row level security;
-- The Data API needs grants as well as the ownership policies below.
grant select, insert (id, name),
  update (name, bio, avatar_url, instagram_url, x_url, interests, stat_points)
  on public.profiles to authenticated;

drop policy if exists "Profiles are visible to everyone" on public.profiles;
create policy "Profiles are visible to everyone" on public.profiles
for select using (true);
drop policy if exists "Users create their profile" on public.profiles;
create policy "Users create their profile" on public.profiles
for insert to authenticated with check (auth.uid() = id);
drop policy if exists "Users update their profile" on public.profiles;
create policy "Users update their profile" on public.profiles
for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Anyone can view profile photos" on storage.objects;
create policy "Anyone can view profile photos" on storage.objects
for select using (bucket_id = 'profile-photos');
drop policy if exists "Users upload their own profile photo" on storage.objects;
create policy "Users upload their own profile photo" on storage.objects
for insert to authenticated with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users update their own profile photo" on storage.objects;
create policy "Users update their own profile photo" on storage.objects
for update to authenticated using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Workouts are private, separate from the searchable profile.
create table if not exists public.workouts (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  activity jsonb not null check (jsonb_typeof(activity) = 'object' and activity ? 'id' and activity->>'id' = id),
  primary key (user_id, id)
);
alter table public.workouts enable row level security;
revoke all on public.workouts from anon, authenticated, public;
grant select, insert on public.workouts to authenticated;
drop policy if exists "Read own workouts" on public.workouts;
create policy "Read own workouts" on public.workouts
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Save own workouts" on public.workouts;
create policy "Save own workouts" on public.workouts
  for insert to authenticated with check ((select auth.uid()) = user_id);
