-- Body measurements belong to the signed-in owner, never the public profile.
begin;
create table if not exists public.body_measurements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  weight_kg numeric(5,2) not null check (weight_kg between 1 and 999),
  height_cm numeric(5,2) not null check (height_cm between 1 and 300)
);
alter table public.body_measurements enable row level security;
revoke all on public.body_measurements from public, anon, authenticated;
grant select, insert, update on public.body_measurements to authenticated;
drop policy if exists "Only the owner can access measurements" on public.body_measurements;
create policy "Only the owner can access measurements" on public.body_measurements
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
commit;
