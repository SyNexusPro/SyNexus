-- The Wire desk: five bots that publish crypto + world event updates into the members feed.

create table if not exists public.community_wire_bots (
  slug text primary key check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  display_name text not null check (char_length(display_name) between 2 and 60),
  handle text not null check (handle ~ '^[A-Za-z0-9_]{2,32}$'),
  avatar text,
  beat text not null default '' check (char_length(beat) <= 200),
  created_at timestamptz not null default now()
);

insert into public.community_wire_bots (slug, display_name, handle, beat) values
  ('pulse-wire', 'Pulse Wire', 'PulseWire', 'Live crypto market movers and price heat'),
  ('chain-wire', 'Chain Wire', 'ChainWire', 'Protocol, launch, and crypto headline intake'),
  ('globe-wire', 'Globe Wire', 'GlobeWire', 'Major world events that move markets or risk'),
  ('macro-wire', 'Macro Wire', 'MacroWire', 'Rates, policy, ETF, and macro crypto drivers'),
  ('shield-wire', 'Shield Wire', 'ShieldWire', 'Exploits, hacks, and security alerts')
on conflict (slug) do update
set
  display_name = excluded.display_name,
  handle = excluded.handle,
  beat = excluded.beat;

create table if not exists public.community_wire_items (
  id uuid primary key default gen_random_uuid(),
  bot_slug text not null references public.community_wire_bots (slug) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  tags text[] not null default '{}' check (cardinality(tags) <= 5),
  source_url text check (source_url is null or source_url ~* '^https?://'),
  fingerprint text not null,
  author_name text not null,
  author_handle text not null,
  author_avatar text,
  status text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  created_at timestamptz not null default now(),
  unique (fingerprint)
);

create index if not exists community_wire_items_feed_idx
  on public.community_wire_items (status, created_at desc);

create index if not exists community_wire_items_bot_idx
  on public.community_wire_items (bot_slug, created_at desc);

create or replace function public.publish_wire_update(
  p_bot_slug text,
  p_body text,
  p_tags text[] default '{}'::text[],
  p_fingerprint text default null,
  p_source_url text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  bot record;
  body_text text;
  print text;
  new_id uuid;
  tags text[];
begin
  body_text := btrim(coalesce(p_body, ''));
  if char_length(body_text) < 1 then
    raise exception 'empty wire update';
  end if;
  if char_length(body_text) > 2000 then
    body_text := left(body_text, 2000);
  end if;

  select * into bot from public.community_wire_bots where slug = p_bot_slug;
  if not found then
    raise exception 'unknown wire bot';
  end if;

  print := nullif(btrim(coalesce(p_fingerprint, '')), '');
  if print is null then
    print := encode(sha256(convert_to(p_bot_slug || ':' || body_text, 'utf8')), 'hex');
  end if;

  if exists (select 1 from public.community_wire_items where fingerprint = print) then
    return null;
  end if;

  tags := (coalesce(p_tags, '{}'::text[]))[1:5];

  insert into public.community_wire_items (
    bot_slug, body, tags, source_url, fingerprint,
    author_name, author_handle, author_avatar, status
  )
  values (
    bot.slug, body_text, tags, nullif(btrim(coalesce(p_source_url, '')), ''), print,
    bot.display_name, bot.handle, bot.avatar, 'published'
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.publish_wire_update(text, text, text[], text, text) from public;
revoke all on function public.publish_wire_update(text, text, text[], text, text) from anon;
revoke all on function public.publish_wire_update(text, text, text[], text, text) from authenticated;
grant execute on function public.publish_wire_update(text, text, text[], text, text) to service_role;
grant execute on function public.publish_wire_update(text, text, text[], text, text) to postgres;

alter table public.community_wire_bots enable row level security;
alter table public.community_wire_items enable row level security;

drop policy if exists community_wire_bots_read on public.community_wire_bots;
create policy community_wire_bots_read
  on public.community_wire_bots for select to authenticated
  using (public.community_can_access());

drop policy if exists community_wire_items_read on public.community_wire_items;
create policy community_wire_items_read
  on public.community_wire_items for select to authenticated
  using (public.community_can_access() and status = 'published');

comment on table public.community_wire_items is
  'The Wire desk bot updates. Written by publish_wire_update (service role); readable by community members.';
