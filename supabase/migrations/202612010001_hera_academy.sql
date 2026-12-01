-- Hera Academy progress. A member can read and write only their own row.

create table if not exists public.hera_academy_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  experience_level text not null default 'beginner',
  completed_lessons text[] not null default '{}',
  awakening_completed boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint hera_academy_progress_level_check
    check (experience_level in ('beginner', 'intermediate', 'advanced'))
);

alter table public.hera_academy_progress enable row level security;

revoke all on table public.hera_academy_progress from anon;
grant select, insert, update on table public.hera_academy_progress to authenticated;

drop policy if exists hera_academy_progress_select_own on public.hera_academy_progress;
create policy hera_academy_progress_select_own
  on public.hera_academy_progress
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists hera_academy_progress_insert_own on public.hera_academy_progress;
create policy hera_academy_progress_insert_own
  on public.hera_academy_progress
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists hera_academy_progress_update_own on public.hera_academy_progress;
create policy hera_academy_progress_update_own
  on public.hera_academy_progress
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
