begin;
create extension if not exists pg_net;
create table public.friend_devices (
 token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,150}\]$'),
 owner uuid not null default auth.uid() references public.profiles(id) on delete cascade
);
create index friend_device_owner on public.friend_devices(owner);
alter table public.friend_devices enable row level security;
revoke all on public.friend_devices from public, anon, authenticated;
grant select, insert(token), delete on public.friend_devices to authenticated;
create policy own_devices on public.friend_devices for all to authenticated
 using (owner=auth.uid()) with check (owner=auth.uid());
create function public.notify_friend_request() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform net.http_post(url:='https://exp.host/--/api/v2/push/send',
 body:=jsonb_build_object('to',token,'title','Move Together',
 'body','You have a new friend request. Open Friends to respond.',
 'sound','default','channelId','friends','ttl',3600,
 'data',jsonb_build_object('kind','friend-request')))
 from public.friend_devices where owner=new.receiver_id;
 return new;
exception when others then
 raise warning 'Friend notification unavailable';
 return new;
end;
$$;
revoke all on function public.notify_friend_request() from public,anon,authenticated;
create trigger notify_friend after insert on public.friend_requests
 for each row execute function public.notify_friend_request();
commit;
