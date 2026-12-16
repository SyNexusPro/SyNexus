-- MFA / AAL2 + customer isolation hardening (forward from 192ed96 security baseline).
-- Safe to re-run. Does not store secrets. Service role bypasses RLS by design.

-- ── jwt_aal helper ──────────────────────────────────────────────────────────
create or replace function public.jwt_aal()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1');
$$;

-- ── security_events columns + RLS ───────────────────────────────────────────
do $$
begin
  if to_regclass('public.security_events') is not null then
    execute 'alter table public.security_events add column if not exists success boolean';
    execute 'alter table public.security_events add column if not exists device_description text';
    execute $c$comment on column public.security_events.success is 'Outcome only — never store codes, tokens, or biometrics'$c$;
    execute $c$comment on column public.security_events.device_description is 'Coarse device label (Android/Web). No fingerprint data.'$c$;
    execute 'alter table public.security_events enable row level security';
    -- Drop legacy permissive policies (Postgres ORs policies; keep only hardened set).
    execute 'drop policy if exists "Users insert own security events" on public.security_events';
    execute 'drop policy if exists "Users read own security events" on public.security_events';
    execute 'drop policy if exists "security_events_select_own" on public.security_events';
    execute 'create policy "security_events_select_own" on public.security_events for select using (auth.uid() = user_id)';
    execute 'drop policy if exists "security_events_insert_own" on public.security_events';
    execute 'create policy "security_events_insert_own" on public.security_events for insert with check (auth.uid() = user_id)';
    execute 'drop policy if exists "security_events_update_own" on public.security_events';
    execute 'drop policy if exists "security_events_delete_own" on public.security_events';
    -- No client update/delete of audit rows.
    execute 'drop policy if exists "security_events_no_client_mutate" on public.security_events';
    execute 'drop policy if exists "security_events_no_client_delete" on public.security_events';
    execute 'create policy "security_events_no_client_mutate" on public.security_events for update using (false)';
    execute 'create policy "security_events_no_client_delete" on public.security_events for delete using (false)';
  end if;
end $$;

-- ── watchlists: own-row select; AAL2 for writes ──────────────────────────────
do $$
begin
  if to_regclass('public.watchlists') is not null then
    execute 'alter table public.watchlists enable row level security';
    execute 'drop policy if exists "watchlists_all_own" on public.watchlists';
    execute 'drop policy if exists "watchlists_select_own" on public.watchlists';
    execute 'drop policy if exists "watchlists_write_own_aal2" on public.watchlists';
    execute 'create policy "watchlists_select_own" on public.watchlists for select using (auth.uid() = user_id)';
    execute 'create policy "watchlists_write_own_aal2" on public.watchlists for all using (auth.uid() = user_id and public.jwt_aal() = ''aal2'') with check (auth.uid() = user_id and public.jwt_aal() = ''aal2'')';
  end if;
end $$;

do $$
begin
  if to_regclass('public.watchlist_tokens') is not null then
    execute 'alter table public.watchlist_tokens enable row level security';
    execute 'drop policy if exists "watchlist_tokens_insert_own" on public.watchlist_tokens';
    execute 'drop policy if exists "watchlist_tokens_delete_own" on public.watchlist_tokens';
    execute 'drop policy if exists "watchlist_tokens_select_own" on public.watchlist_tokens';
    execute 'create policy "watchlist_tokens_select_own" on public.watchlist_tokens for select using (exists (select 1 from public.watchlists w where w.id = watchlist_id and w.user_id = auth.uid()))';
    execute 'create policy "watchlist_tokens_insert_own" on public.watchlist_tokens for insert with check (public.jwt_aal() = ''aal2'' and exists (select 1 from public.watchlists w where w.id = watchlist_id and w.user_id = auth.uid()))';
    execute 'create policy "watchlist_tokens_delete_own" on public.watchlist_tokens for delete using (public.jwt_aal() = ''aal2'' and exists (select 1 from public.watchlists w where w.id = watchlist_id and w.user_id = auth.uid()))';
  end if;
end $$;

-- ── profiles: own row; AAL2 for updates ──────────────────────────────────────
do $$
begin
  if to_regclass('public.profiles') is not null then
    execute 'alter table public.profiles enable row level security';
    execute 'drop policy if exists "profiles_select_own" on public.profiles';
    execute 'drop policy if exists "profiles_update_own" on public.profiles';
    execute 'create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id)';
    execute 'create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id and public.jwt_aal() = ''aal2'') with check (auth.uid() = id and public.jwt_aal() = ''aal2'')';
  end if;
end $$;

-- ── push subscriptions: own rows only ───────────────────────────────────────
do $$
begin
  if to_regclass('public.push_subscriptions') is not null then
    execute 'alter table public.push_subscriptions enable row level security';
    execute 'drop policy if exists "push_subscriptions_own" on public.push_subscriptions';
    execute 'create policy "push_subscriptions_own" on public.push_subscriptions for all using (auth.uid() = user_id) with check (auth.uid() = user_id)';
  end if;
end $$;
