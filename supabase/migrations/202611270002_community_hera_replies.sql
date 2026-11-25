-- The Wire Phase 3: persisted @Hera answers on posts.
-- Hera remains the single centralized identity via /api/titan/chat.
-- These rows store Q&A transcripts; they are not a second Hera account.

create table if not exists public.community_hera_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  asked_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 2000),
  answer text not null check (char_length(btrim(answer)) between 1 and 8000),
  created_at timestamptz not null default now()
);

create index if not exists community_hera_replies_post_idx
  on public.community_hera_replies (post_id, created_at asc);

alter table public.community_hera_replies enable row level security;

drop policy if exists community_hera_replies_read on public.community_hera_replies;
create policy community_hera_replies_read
  on public.community_hera_replies for select to authenticated
  using (public.community_can_access());

drop policy if exists community_hera_replies_insert on public.community_hera_replies;
create policy community_hera_replies_insert
  on public.community_hera_replies for insert to authenticated
  with check (asked_by = auth.uid() and public.community_can_publish());

comment on table public.community_hera_replies is
  'Transcripts of Hera answers on The Wire. Never a duplicate Hera identity or owner-capability bridge.';
