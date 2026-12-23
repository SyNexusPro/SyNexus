-- Rollback for 20261216_mfa_aal2_rls_hardening.sql
-- Restores looser own-row policies without AAL2 write gates.
-- Does NOT drop jwt_aal() (other migrations may depend on it).

do $$
begin
  if to_regclass('public.watchlists') is not null then
    execute 'drop policy if exists "watchlists_write_own_aal2" on public.watchlists';
    execute 'drop policy if exists "watchlists_select_own" on public.watchlists';
    execute 'create policy "watchlists_select_own" on public.watchlists for select using (auth.uid() = user_id)';
    execute 'create policy "watchlists_write_own" on public.watchlists for all using (auth.uid() = user_id) with check (auth.uid() = user_id)';
  end if;

  if to_regclass('public.watchlist_tokens') is not null then
    execute 'drop policy if exists "watchlist_tokens_insert_own" on public.watchlist_tokens';
    execute 'drop policy if exists "watchlist_tokens_delete_own" on public.watchlist_tokens';
    execute 'drop policy if exists "watchlist_tokens_select_own" on public.watchlist_tokens';
    execute 'create policy "watchlist_tokens_select_own" on public.watchlist_tokens for select using (exists (select 1 from public.watchlists w where w.id = watchlist_id and w.user_id = auth.uid()))';
    execute 'create policy "watchlist_tokens_insert_own" on public.watchlist_tokens for insert with check (exists (select 1 from public.watchlists w where w.id = watchlist_id and w.user_id = auth.uid()))';
    execute 'create policy "watchlist_tokens_delete_own" on public.watchlist_tokens for delete using (exists (select 1 from public.watchlists w where w.id = watchlist_id and w.user_id = auth.uid()))';
  end if;

  if to_regclass('public.profiles') is not null then
    execute 'drop policy if exists "profiles_update_own" on public.profiles';
    execute 'create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id)';
  end if;
end $$;
