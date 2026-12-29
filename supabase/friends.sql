begin;
create table public.friend_requests (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.profiles(id) on delete cascade,
 receiver_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'pending' check (status in ('pending','accepted')),
 created_at timestamptz not null default now(),
 check (sender_id <> receiver_id)
);
create unique index friend_pair on public.friend_requests
 (least(sender_id,receiver_id), greatest(sender_id,receiver_id));
create index friend_inbox on public.friend_requests(receiver_id);
create index friend_outbox on public.friend_requests(sender_id);
alter table public.friend_requests enable row level security;
revoke all on public.friend_requests from public, anon, authenticated;
grant select,insert(sender_id,receiver_id),update(status),delete on public.friend_requests to authenticated;
create policy participants on public.friend_requests for select to authenticated
 using (auth.uid() in (sender_id,receiver_id));
create policy invite on public.friend_requests for insert to authenticated
 with check (auth.uid()=sender_id and status='pending');
create policy accept on public.friend_requests for update to authenticated
 using (auth.uid()=receiver_id and status='pending')
 with check (auth.uid()=receiver_id and status='accepted');
create policy decline on public.friend_requests for delete to authenticated
 using (auth.uid()=receiver_id and status='pending');
alter publication supabase_realtime add table public.friend_requests;
commit;
