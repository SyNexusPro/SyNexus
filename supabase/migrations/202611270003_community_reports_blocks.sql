-- Hera Shield Phase 4: member reports, blocks, and moderation appeals.

create table if not exists public.community_blocks (
  blocker_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  target_user_id uuid references auth.users (id) on delete set null,
  post_id uuid references public.community_posts (id) on delete cascade,
  comment_id uuid references public.community_comments (id) on delete cascade,
  reason text not null check (reason in (
    'spam', 'phishing', 'impersonation', 'adult', 'harassment', 'scam_promo', 'other'
  )),
  detail text check (detail is null or char_length(detail) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

create table if not exists public.community_appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  report_id uuid references public.community_reports (id) on delete set null,
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'accepted', 'denied')),
  staff_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists community_reports_status_idx
  on public.community_reports (status, created_at desc);

alter table public.community_blocks enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_appeals enable row level security;

drop policy if exists community_blocks_read on public.community_blocks;
create policy community_blocks_read
  on public.community_blocks for select to authenticated
  using (blocker_id = auth.uid() or public.community_is_staff());

drop policy if exists community_blocks_insert on public.community_blocks;
create policy community_blocks_insert
  on public.community_blocks for insert to authenticated
  with check (blocker_id = auth.uid() and public.community_can_access());

drop policy if exists community_blocks_delete on public.community_blocks;
create policy community_blocks_delete
  on public.community_blocks for delete to authenticated
  using (blocker_id = auth.uid());

drop policy if exists community_reports_insert on public.community_reports;
create policy community_reports_insert
  on public.community_reports for insert to authenticated
  with check (reporter_id = auth.uid() and public.community_can_access());

drop policy if exists community_reports_read on public.community_reports;
create policy community_reports_read
  on public.community_reports for select to authenticated
  using (reporter_id = auth.uid() or public.community_is_staff());

drop policy if exists community_reports_staff_update on public.community_reports;
create policy community_reports_staff_update
  on public.community_reports for update to authenticated
  using (public.community_is_staff())
  with check (public.community_is_staff());

drop policy if exists community_appeals_insert on public.community_appeals;
create policy community_appeals_insert
  on public.community_appeals for insert to authenticated
  with check (user_id = auth.uid() and public.community_can_access());

drop policy if exists community_appeals_read on public.community_appeals;
create policy community_appeals_read
  on public.community_appeals for select to authenticated
  using (user_id = auth.uid() or public.community_is_staff());

drop policy if exists community_appeals_staff_update on public.community_appeals;
create policy community_appeals_staff_update
  on public.community_appeals for update to authenticated
  using (public.community_is_staff())
  with check (public.community_is_staff());

comment on table public.community_reports is 'Member reports for Hera Shield / staff review.';
comment on table public.community_blocks is 'Member block list on The Wire.';
comment on table public.community_appeals is 'Moderation appeals for restricted accounts.';
