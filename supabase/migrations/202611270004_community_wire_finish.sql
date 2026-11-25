-- The Wire finish pass: preserve quote_of_id, notify on quotes, harden prepare_post.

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
  if tg_op = 'INSERT' then
    new.repost_count := 0;
  end if;
  -- quote_of_id is preserved from the insert payload when present.
  new.status := 'published';
  new.created_at := now();
  return new;
end;
$$;

create or replace function public.community_notify_on_quote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  quoted_author uuid;
begin
  if new.quote_of_id is null then
    return new;
  end if;
  select author_id into quoted_author from public.community_posts where id = new.quote_of_id;
  perform public.community_notify(
    quoted_author,
    new.author_id,
    'quote',
    new.id,
    null,
    new.author_name,
    left(new.body, 140)
  );
  return new;
end;
$$;

drop trigger if exists community_notify_on_quote on public.community_posts;
create trigger community_notify_on_quote
  after insert on public.community_posts
  for each row execute function public.community_notify_on_quote();
