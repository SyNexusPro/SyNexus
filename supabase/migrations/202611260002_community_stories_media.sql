-- Community Phase 3: media on posts + 24h Stories (IG-style strip).
-- Additive. Depends on community foundation + posts migrations.

-- ---------- Post media ----------
alter table public.community_posts
  add column if not exists media_url text,
  add column if not exists media_kind text;

alter table public.community_posts
  drop constraint if exists community_posts_media_kind_check;

alter table public.community_posts
  add constraint community_posts_media_kind_check
  check (media_kind is null or media_kind in ('image', 'video'));

alter table public.community_posts
  drop constraint if exists community_posts_body_check;

alter table public.community_posts
  add constraint community_posts_body_or_media_check
  check (
    (
      char_length(btrim(coalesce(body, ''))) between 1 and 2000
      or (media_url is not null and length(btrim(media_url)) > 0)
    )
    and char_length(coalesce(body, '')) <= 2000
    and (
      media_url is null
      or (
        length(btrim(media_url)) between 8 and 2048
        and media_url ~* '^https?://'
        and media_kind is not null
      )
    )
  );

create or replace function public.community_prepare_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  prof record;
  recent integer;
  body_text text;
begin
  new.author_id := auth.uid();
  if new.author_id is null then
    raise exception 'authentication required';
  end if;

  body_text := btrim(coalesce(new.body, ''));
  if body_text ~* '(seed|recovery|secret)\s*phrase|private\s*key|\m(send|dm)\s+me\s+your\s+(wallet|keys?)' then
    raise exception 'Posts cannot ask for or share wallet secrets.' using errcode = 'check_violation';
  end if;

  select count(*) into recent
  from public.community_posts
  where author_id = new.author_id and created_at > now() - interval '10 minutes';
  if recent >= 5 then
    raise exception 'Slow down — try posting again in a few minutes.' using errcode = 'check_violation';
  end if;

  select username, display_name, avatar_url into prof
  from public.profiles where id = new.author_id;

  new.body := body_text;
  if new.media_url is not null then
    new.media_url := btrim(new.media_url);
  end if;
  if new.media_url is null or new.media_url = '' then
    new.media_url := null;
    new.media_kind := null;
  end if;

  new.author_name := coalesce(nullif(btrim(prof.display_name), ''), nullif(btrim(prof.username), ''), 'Member');
  new.author_handle := nullif(btrim(prof.username), '');
  new.author_avatar := prof.avatar_url;
  new.like_count := 0;
  new.comment_count := 0;
  new.status := 'published';
  new.created_at := now();
  return new;
end;
$$;

-- ---------- Stories (expire after 24h) ----------
create table if not exists public.community_stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  media_url text not null check (
    length(btrim(media_url)) between 8 and 2048
    and media_url ~* '^https?://'
  ),
  media_kind text not null check (media_kind in ('image', 'video')),
  caption text not null default '' check (char_length(caption) <= 280),
  author_name text not null default 'Member',
  author_handle text,
  author_avatar text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create table if not exists public.community_story_views (
  story_id uuid not null references public.community_stories (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, user_id)
);

create index if not exists community_stories_live_idx
  on public.community_stories (expires_at desc, created_at desc);

create index if not exists community_stories_author_idx
  on public.community_stories (author_id, created_at desc);

create or replace function public.community_prepare_story()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  prof record;
  recent integer;
begin
  new.author_id := auth.uid();
  if new.author_id is null then
    raise exception 'authentication required';
  end if;

  select count(*) into recent
  from public.community_stories
  where author_id = new.author_id and created_at > now() - interval '1 hour';
  if recent >= 12 then
    raise exception 'Slow down — try adding another story later.' using errcode = 'check_violation';
  end if;

  select username, display_name, avatar_url into prof
  from public.profiles where id = new.author_id;

  new.media_url := btrim(new.media_url);
  new.caption := btrim(coalesce(new.caption, ''));
  new.author_name := coalesce(nullif(btrim(prof.display_name), ''), nullif(btrim(prof.username), ''), 'Member');
  new.author_handle := nullif(btrim(prof.username), '');
  new.author_avatar := prof.avatar_url;
  new.created_at := now();
  new.expires_at := now() + interval '24 hours';
  return new;
end;
$$;

drop trigger if exists community_prepare_story on public.community_stories;
create trigger community_prepare_story
  before insert on public.community_stories
  for each row execute function public.community_prepare_story();

alter table public.community_stories enable row level security;
alter table public.community_story_views enable row level security;

drop policy if exists community_stories_read_live on public.community_stories;
create policy community_stories_read_live
  on public.community_stories for select to authenticated
  using (
    public.community_can_access()
    and (expires_at > now() or author_id = auth.uid() or public.community_is_staff())
  );

drop policy if exists community_stories_insert_member on public.community_stories;
create policy community_stories_insert_member
  on public.community_stories for insert to authenticated
  with check (author_id = auth.uid() and public.community_can_publish());

drop policy if exists community_stories_delete_own_or_staff on public.community_stories;
create policy community_stories_delete_own_or_staff
  on public.community_stories for delete to authenticated
  using (author_id = auth.uid() or public.community_is_staff());

drop policy if exists community_story_views_read_own on public.community_story_views;
create policy community_story_views_read_own
  on public.community_story_views for select to authenticated
  using (user_id = auth.uid() and public.community_can_access());

drop policy if exists community_story_views_insert_own on public.community_story_views;
create policy community_story_views_insert_own
  on public.community_story_views for insert to authenticated
  with check (user_id = auth.uid() and public.community_can_access());

-- ---------- Storage bucket for community images/video ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-media',
  'community-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists community_media_read on storage.objects;
create policy community_media_read
  on storage.objects for select to public
  using (bucket_id = 'community-media');

drop policy if exists community_media_insert_member on storage.objects;
create policy community_media_insert_member
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'community-media'
    and public.community_can_publish()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists community_media_delete_own on storage.objects;
create policy community_media_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

revoke all on function public.community_prepare_story() from public;

comment on table public.community_stories is
  '24-hour Stories for the members-only social strip. Media must be https URLs.';
