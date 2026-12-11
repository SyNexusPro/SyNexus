-- Explicit deny policies for tables that are server-only.
-- Service role continues to bypass row level security.
-- Anonymous and authenticated clients receive no rows.

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'alchemy_webhook_events' and policyname = 'alchemy_webhook_events_no_client'
  ) then
    create policy alchemy_webhook_events_no_client
      on public.alchemy_webhook_events
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'alchemy_watchlist_addresses' and policyname = 'alchemy_watchlist_no_client'
  ) then
    create policy alchemy_watchlist_no_client
      on public.alchemy_watchlist_addresses
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'olympus_control' and policyname = 'olympus_control_no_client'
  ) then
    create policy olympus_control_no_client
      on public.olympus_control
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'olympus_tasks' and policyname = 'olympus_tasks_no_client'
  ) then
    create policy olympus_tasks_no_client
      on public.olympus_tasks
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'referrals' and policyname = 'referrals_no_client'
  ) then
    create policy referrals_no_client
      on public.referrals
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;
end $$;
