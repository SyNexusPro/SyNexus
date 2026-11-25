-- The Wire Phase 2: replies, quotes, reposts, follows, notifications, profile fields, polls.
-- Additive only. Preserves existing posts, likes, bookmarks, stories, wire desk, and entitlements.

-- ---------- Posts: quote / topic helpers ----------
alter table public.community_posts
  add column if not exists quote_of_id uuid references public.community_posts (id) on delete set null;

create index if not exists community_posts_quote_idx
  on public.community_posts (quote_of_id)
  where quote_of_id is not null;

create index if not exists community_posts_tags_gin
  on public.community_posts using gin (tags);

-- ---------- Comments (replies) ----------
create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  author_name text not null default 'Member',
  author_handle text,
  author_avatar text,
  status text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  created_at timestamptz not null default now()
);

create index if not exists community_comments_post_idx
  on public.community_comments (post_id, created_at asc)
  where status = 'published';

create index if not exists community_comments_author_idx
  on public.community_comments (author_id, created_at desc);

create or replace function public.community_prepare_comment()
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
  if new.body ~* '(seed|recovery|secret)\s*phrase|private\s*key|\m(send|dm)\s+me\s+your\s+(wallet|keys?)' then
    raise exception 'Replies cannot ask for or share wallet secrets.' using errcode = 'check_violation';
  end if;
  select count(*) into recent
  from public.community_comments
  where author_id = new.author_id and created_at > now() - interval '10 minutes';
  if recent >= 20 then
    raise exception 'Slow down — try replying again in a few minutes.' using errcode = 'check_violation';
  end if;
  select username, display_name, avatar_url into prof
  from public.profiles where id = new.author_id;
  new.body := btrim(new.body);
  new.author_name := coalesce(nullif(btrim(prof.display_name), ''), nullif(btrim(prof.username), ''), 'Member');
  new.author_handle := nullif(btrim(prof.username), '');
  new.author_avatar := prof.avatar_url;
  new.status := 'published';
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists community_prepare_comment on public.community_comments;
create trigger community_prepare_comment
  before insert on public.community_comments
  for each row execute function public.community_prepare_comment();

create or replace function public.community_sync_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.community_posts
      set comment_count = comment_count + 1
      where id = new.post_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.community_posts
      set comment_count = greatest(comment_count - 1, 0)
      where id = old.post_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists community_sync_comment_count on public.community_comments;
create trigger community_sync_comment_count
  after insert or delete on public.community_comments
  for each row execute function public.community_sync_comment_count();

alter table public.community_comments enable row level security;

drop policy if exists community_comments_read on public.community_comments;
create policy community_comments_read
  on public.community_comments for select to authenticated
  using (public.community_can_access() and status = 'published');

drop policy if exists community_comments_insert on public.community_comments;
create policy community_comments_insert
  on public.community_comments for insert to authenticated
  with check (author_id = auth.uid() and public.community_can_publish());

drop policy if exists community_comments_delete on public.community_comments;
create policy community_comments_delete
  on public.community_comments for delete to authenticated
  using (
    author_id = auth.uid()
    or public.community_is_staff()
  );

-- ---------- Reposts ----------
create table if not exists public.community_reposts (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists community_reposts_user_idx
  on public.community_reposts (user_id, created_at desc);

alter table public.community_posts
  add column if not exists repost_count integer not null default 0 check (repost_count >= 0);

create or replace function public.community_sync_repost_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.community_posts set repost_count = repost_count + 1 where id = new.post_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.community_posts set repost_count = greatest(repost_count - 1, 0) where id = old.post_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists community_sync_repost_count on public.community_reposts;
create trigger community_sync_repost_count
  after insert or delete on public.community_reposts
  for each row execute function public.community_sync_repost_count();

alter table public.community_reposts enable row level security;

drop policy if exists community_reposts_read on public.community_reposts;
create policy community_reposts_read
  on public.community_reposts for select to authenticated
  using (public.community_can_access());

drop policy if exists community_reposts_insert on public.community_reposts;
create policy community_reposts_insert
  on public.community_reposts for insert to authenticated
  with check (user_id = auth.uid() and public.community_can_publish());

drop policy if exists community_reposts_delete on public.community_reposts;
create policy community_reposts_delete
  on public.community_reposts for delete to authenticated
  using (user_id = auth.uid());

-- ---------- Follows ----------
create table if not exists public.community_follows (
  follower_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists community_follows_following_idx
  on public.community_follows (following_id, created_at desc);

alter table public.community_follows enable row level security;

drop policy if exists community_follows_read on public.community_follows;
create policy community_follows_read
  on public.community_follows for select to authenticated
  using (public.community_can_access());

drop policy if exists community_follows_insert on public.community_follows;
create policy community_follows_insert
  on public.community_follows for insert to authenticated
  with check (follower_id = auth.uid() and public.community_can_access());

drop policy if exists community_follows_delete on public.community_follows;
create policy community_follows_delete
  on public.community_follows for delete to authenticated
  using (follower_id = auth.uid());

-- ---------- Notifications ----------
create table if not exists public.community_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('like', 'reply', 'follow', 'repost', 'quote', 'mention')),
  post_id uuid references public.community_posts (id) on delete cascade,
  comment_id uuid references public.community_comments (id) on delete cascade,
  actor_name text not null default 'Member',
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists community_notifications_user_idx
  on public.community_notifications (user_id, created_at desc);

alter table public.community_notifications enable row level security;

drop policy if exists community_notifications_read on public.community_notifications;
create policy community_notifications_read
  on public.community_notifications for select to authenticated
  using (user_id = auth.uid() and public.community_can_access());

drop policy if exists community_notifications_update on public.community_notifications;
create policy community_notifications_update
  on public.community_notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Service-style inserts via security definer helper (members cannot forge notifications for others).
create or replace function public.community_notify(
  target_user uuid,
  actor uuid,
  notify_kind text,
  target_post uuid default null,
  target_comment uuid default null,
  actor_label text default 'Member',
  note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if target_user is null or actor is null or target_user = actor then
    return;
  end if;
  insert into public.community_notifications (
    user_id, actor_id, kind, post_id, comment_id, actor_name, body
  ) values (
    target_user, actor, notify_kind, target_post, target_comment, actor_label, note
  );
end;
$$;

revoke all on function public.community_notify(uuid, uuid, text, uuid, uuid, text, text) from public;
grant execute on function public.community_notify(uuid, uuid, text, uuid, uuid, text, text) to authenticated;

create or replace function public.community_notify_on_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
  actor_label text;
begin
  select author_id into post_author from public.community_posts where id = new.post_id;
  select coalesce(nullif(btrim(display_name), ''), nullif(btrim(username), ''), 'Member')
    into actor_label from public.profiles where id = new.user_id;
  perform public.community_notify(post_author, new.user_id, 'like', new.post_id, null, actor_label, null);
  return new;
end;
$$;

drop trigger if exists community_notify_on_like on public.community_post_likes;
create trigger community_notify_on_like
  after insert on public.community_post_likes
  for each row execute function public.community_notify_on_like();

create or replace function public.community_notify_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
begin
  select author_id into post_author from public.community_posts where id = new.post_id;
  perform public.community_notify(
    post_author, new.author_id, 'reply', new.post_id, new.id, new.author_name, left(new.body, 140)
  );
  return new;
end;
$$;

drop trigger if exists community_notify_on_comment on public.community_comments;
create trigger community_notify_on_comment
  after insert on public.community_comments
  for each row execute function public.community_notify_on_comment();

create or replace function public.community_notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_label text;
begin
  select coalesce(nullif(btrim(display_name), ''), nullif(btrim(username), ''), 'Member')
    into actor_label from public.profiles where id = new.follower_id;
  perform public.community_notify(new.following_id, new.follower_id, 'follow', null, null, actor_label, null);
  return new;
end;
$$;

drop trigger if exists community_notify_on_follow on public.community_follows;
create trigger community_notify_on_follow
  after insert on public.community_follows
  for each row execute function public.community_notify_on_follow();

create or replace function public.community_notify_on_repost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
  actor_label text;
begin
  select author_id into post_author from public.community_posts where id = new.post_id;
  select coalesce(nullif(btrim(display_name), ''), nullif(btrim(username), ''), 'Member')
    into actor_label from public.profiles where id = new.user_id;
  perform public.community_notify(post_author, new.user_id, 'repost', new.post_id, null, actor_label, null);
  return new;
end;
$$;

drop trigger if exists community_notify_on_repost on public.community_reposts;
create trigger community_notify_on_repost
  after insert on public.community_reposts
  for each row execute function public.community_notify_on_repost();

-- ---------- Profile extras ----------
alter table public.community_profiles
  add column if not exists bio text check (bio is null or char_length(bio) <= 280),
  add column if not exists banner_url text,
  add column if not exists website text check (website is null or char_length(website) <= 200);

-- ---------- Polls ----------
create table if not exists public.community_polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.community_posts (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 200),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.community_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.community_polls (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  sort_order smallint not null default 0,
  vote_count integer not null default 0 check (vote_count >= 0),
  unique (poll_id, sort_order)
);

create table if not exists public.community_poll_votes (
  poll_id uuid not null references public.community_polls (id) on delete cascade,
  option_id uuid not null references public.community_poll_options (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create or replace function public.community_sync_poll_vote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.community_poll_options set vote_count = vote_count + 1 where id = new.option_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.community_poll_options set vote_count = greatest(vote_count - 1, 0) where id = old.option_id;
    return old;
  elsif tg_op = 'UPDATE' then
    if old.option_id is distinct from new.option_id then
      update public.community_poll_options set vote_count = greatest(vote_count - 1, 0) where id = old.option_id;
      update public.community_poll_options set vote_count = vote_count + 1 where id = new.option_id;
    end if;
    return new;
  end if;
  return null;
end;
$$;

drop trigger if exists community_sync_poll_vote on public.community_poll_votes;
create trigger community_sync_poll_vote
  after insert or delete or update on public.community_poll_votes
  for each row execute function public.community_sync_poll_vote();

alter table public.community_polls enable row level security;
alter table public.community_poll_options enable row level security;
alter table public.community_poll_votes enable row level security;

drop policy if exists community_polls_read on public.community_polls;
create policy community_polls_read
  on public.community_polls for select to authenticated
  using (public.community_can_access());

drop policy if exists community_polls_insert on public.community_polls;
create policy community_polls_insert
  on public.community_polls for insert to authenticated
  with check (
    public.community_can_publish()
    and exists (
      select 1 from public.community_posts p
      where p.id = post_id and p.author_id = auth.uid()
    )
  );

drop policy if exists community_poll_options_read on public.community_poll_options;
create policy community_poll_options_read
  on public.community_poll_options for select to authenticated
  using (public.community_can_access());

drop policy if exists community_poll_options_insert on public.community_poll_options;
create policy community_poll_options_insert
  on public.community_poll_options for insert to authenticated
  with check (
    public.community_can_publish()
    and exists (
      select 1
      from public.community_polls pl
      join public.community_posts p on p.id = pl.post_id
      where pl.id = poll_id and p.author_id = auth.uid()
    )
  );

drop policy if exists community_poll_votes_read on public.community_poll_votes;
create policy community_poll_votes_read
  on public.community_poll_votes for select to authenticated
  using (public.community_can_access());

drop policy if exists community_poll_votes_insert on public.community_poll_votes;
create policy community_poll_votes_insert
  on public.community_poll_votes for insert to authenticated
  with check (user_id = auth.uid() and public.community_can_access());

drop policy if exists community_poll_votes_update on public.community_poll_votes;
create policy community_poll_votes_update
  on public.community_poll_votes for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists community_poll_votes_delete on public.community_poll_votes;
create policy community_poll_votes_delete
  on public.community_poll_votes for delete to authenticated
  using (user_id = auth.uid());

comment on table public.community_comments is 'The Wire replies. Does not mint or deploy tokens.';
comment on table public.community_reposts is 'The Wire reposts. Quotes use community_posts.quote_of_id.';
comment on table public.community_follows is 'The Wire follow graph for Pantheon members.';
comment on table public.community_notifications is 'In-app Wire notifications for likes, replies, follows, and reposts.';
comment on table public.community_polls is 'Optional polls attached to Wire posts. Not gambling.';
