grant update (place) on public.favorites to authenticated;
create policy favorites_edit on public.favorites for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
