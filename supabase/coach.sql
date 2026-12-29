-- Rate-limit signed-in users across Edge Function workers. No messages or audio are stored.
begin;
create table if not exists public.coach_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (endpoint in ('chat','dictate','speak')),
  calls timestamptz[] not null default '{}',
  primary key (user_id, endpoint)
);
alter table public.coach_usage enable row level security;
revoke all on public.coach_usage from public, anon, authenticated;

create or replace function public.consume_coach_quota(endpoint_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  stamp timestamptz := statement_timestamp();
  counted boolean;
begin
  if uid is null or endpoint_name is null or endpoint_name not in ('chat','dictate','speak')
    or not exists (
      select 1 from auth.users u join auth.sessions s on s.user_id = u.id
      where u.id = uid and s.id = (auth.jwt()->>'session_id')::uuid
        and u.deleted_at is null and not coalesce(u.is_anonymous, false)
        and (u.banned_until is null or u.banned_until < stamp)
        and (s.not_after is null or s.not_after > stamp)
    ) then
    raise insufficient_privilege using message = 'Sign in required';
  end if;

  insert into public.coach_usage(user_id, endpoint) values (uid, endpoint_name)
    on conflict do nothing;
  -- Lock the row first so parallel requests cannot all take the last available slot.
  perform 1 from public.coach_usage where user_id = uid and endpoint = endpoint_name for update;
  update public.coach_usage q
     set calls = array(select x from unnest(q.calls) x where x > stamp - interval '24 hours') || array[stamp]
   where q.user_id = uid and q.endpoint = endpoint_name
     and (select count(*) from unnest(q.calls) x where x > stamp - interval '1 minute') < 5
     and (select count(*) from unnest(q.calls) x where x > stamp - interval '24 hours') < 30
  returning true into counted;
  return coalesce(counted, false);
end;
$$;

revoke all on function public.consume_coach_quota(text) from public, anon, authenticated;
grant execute on function public.consume_coach_quota(text) to authenticated;
notify pgrst, 'reload schema';
commit;
