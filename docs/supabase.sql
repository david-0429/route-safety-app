create table public.favorites (
 user_id uuid not null references auth.users(id) on delete cascade,
 place text not null check (char_length(place) between 1 and 300),
 created_at timestamptz not null default now(),
 primary key (user_id, place)
);
alter table public.favorites enable row level security;
revoke all on public.favorites from anon, authenticated;
grant select, insert, delete on public.favorites to authenticated;
create policy favorites_read on public.favorites for select to authenticated using ((select auth.uid()) = user_id);
create policy favorites_add on public.favorites for insert to authenticated with check ((select auth.uid()) = user_id);
create policy favorites_remove on public.favorites for delete to authenticated using ((select auth.uid()) = user_id);
