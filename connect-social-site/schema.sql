-- Run this whole file in Supabase Dashboard -> SQL Editor -> New query.
-- Connect: profiles, private messages, group chats, and the shared world chat.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 24),
  display_name text not null check (char_length(display_name) between 2 and 50),
  bio text not null default '' check (char_length(bio) <= 160),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-zA-Z0-9_]+$')
);

-- Bring an existing profiles table up to date; CREATE TABLE IF NOT EXISTS
-- does not add columns when the table already exists.
alter table public.profiles
  add column if not exists display_name text,
  add column if not exists bio text,
  add column if not exists avatar_url text,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.profiles
set display_name = 'New member'
where display_name is null
   or char_length(btrim(display_name)) < 2
   or char_length(display_name) > 50;

update public.profiles
set bio = ''
where bio is null;

update public.profiles
set created_at = now()
where created_at is null;

update public.profiles
set updated_at = coalesce(created_at, now())
where updated_at is null;

alter table public.profiles
  alter column display_name set default 'New member',
  alter column display_name set not null,
  alter column bio set default '',
  alter column bio set not null,
  alter column created_at set default now(),
  alter column created_at set not null,
  alter column updated_at set default now(),
  alter column updated_at set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_display_name_check'
  ) then
    alter table public.profiles
      add constraint profiles_display_name_check
      check (char_length(display_name) between 2 and 50);
  end if;
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_bio_check'
  ) then
    alter table public.profiles
      add constraint profiles_bio_check
      check (char_length(bio) <= 160);
  end if;
end;
$$;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_one_id uuid not null references auth.users(id) on delete cascade,
  user_two_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_distinct_users check (user_one_id <> user_two_id),
  constraint conversations_canonical_users check (user_one_id::text < user_two_id::text),
  constraint conversations_user_pair_unique unique (user_one_id, user_two_id)
);

-- Upgrade a pre-existing conversations table that may only have an ID column.
alter table public.conversations
  add column if not exists user_one_id uuid references auth.users(id) on delete cascade,
  add column if not exists user_two_id uuid references auth.users(id) on delete cascade,
  add column if not exists created_at timestamptz not null default now();

create unique index if not exists conversations_user_pair_idx
  on public.conversations (user_one_id, user_two_id)
  where user_one_id is not null and user_two_id is not null;

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now(),
  constraint messages_no_self_chat check (sender_id <> receiver_id)
);

alter table public.messages
  add column if not exists conversation_id uuid
  references public.conversations(id) on delete cascade;

insert into public.conversations (user_one_id, user_two_id)
select distinct
  case when sender_id::text < receiver_id::text then sender_id else receiver_id end,
  case when sender_id::text < receiver_id::text then receiver_id else sender_id end
from public.messages
on conflict (user_one_id, user_two_id)
  where user_one_id is not null and user_two_id is not null
do nothing;

update public.messages m
set conversation_id = c.id
from public.conversations c
where m.conversation_id is null
  and c.user_one_id = case when m.sender_id::text < m.receiver_id::text then m.sender_id else m.receiver_id end
  and c.user_two_id = case when m.sender_id::text < m.receiver_id::text then m.receiver_id else m.sender_id end;

alter table public.messages
  alter column conversation_id set not null;

create table if not exists public.chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_group_members (
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.chat_group_messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.world_messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists profiles_username_search_idx on public.profiles (lower(username));
create index if not exists profiles_display_name_search_idx on public.profiles (lower(display_name));
create index if not exists messages_sender_receiver_created_idx on public.messages (sender_id, receiver_id, created_at);
create index if not exists messages_receiver_sender_created_idx on public.messages (receiver_id, sender_id, created_at);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at);
create index if not exists chat_group_members_user_idx on public.chat_group_members (user_id, group_id);
create index if not exists chat_group_messages_group_created_idx on public.chat_group_messages (group_id, created_at);
create index if not exists world_messages_created_idx on public.world_messages (created_at);

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.chat_group_messages enable row level security;
alter table public.world_messages enable row level security;

-- Signed-in members can discover profiles. Each member may edit only their own profile.
drop policy if exists "Signed-in users can read profiles" on public.profiles;
create policy "Signed-in users can read profiles"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.get_or_create_private_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  first_user_id uuid;
  second_user_id uuid;
  conversation_uuid uuid;
begin
  if current_user_id is null then
    raise exception 'You must be signed in to start a conversation.';
  end if;
  if p_other_user_id is null or p_other_user_id = current_user_id then
    raise exception 'Choose another member to start a conversation.';
  end if;
  if not exists (select 1 from public.profiles where id = p_other_user_id) then
    raise exception 'This member could not be found.';
  end if;

  if current_user_id::text < p_other_user_id::text then
    first_user_id := current_user_id;
    second_user_id := p_other_user_id;
  else
    first_user_id := p_other_user_id;
    second_user_id := current_user_id;
  end if;

  insert into public.conversations (user_one_id, user_two_id)
  values (first_user_id, second_user_id)
  on conflict (user_one_id, user_two_id)
    where user_one_id is not null and user_two_id is not null
  do nothing;

  select id into conversation_uuid
  from public.conversations
  where user_one_id = first_user_id
    and user_two_id = second_user_id;

  return conversation_uuid;
end;
$$;

revoke all on function public.get_or_create_private_conversation(uuid) from public;
grant execute on function public.get_or_create_private_conversation(uuid) to authenticated;

drop policy if exists "Members can read their conversations" on public.conversations;
create policy "Members can read their conversations"
  on public.conversations for select
  to authenticated
  using (auth.uid() = user_one_id or auth.uid() = user_two_id);

-- A member can read only messages they sent or received.
drop policy if exists "Users can read their own messages" on public.messages;
create policy "Users can read their own messages"
  on public.messages for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- Any signed-in member can start a private conversation with another member.
drop policy if exists "Users can send messages as themselves" on public.messages;
drop policy if exists "Authenticated members can send private messages" on public.messages;
create policy "Authenticated members can send private messages"
  on public.messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and auth.uid() <> receiver_id
    and exists (select 1 from public.profiles p where p.id = receiver_id)
    and exists (
      select 1
      from public.conversations c
      where c.id = conversation_id
        and (
          (c.user_one_id = sender_id and c.user_two_id = receiver_id)
          or (c.user_one_id = receiver_id and c.user_two_id = sender_id)
        )
    )
  );

create or replace function public.is_chat_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.chat_group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = auth.uid()
  );
$$;

revoke all on function public.is_chat_group_member(uuid) from public;
grant execute on function public.is_chat_group_member(uuid) to authenticated;

drop function if exists public.create_chat_group(text, uuid[]);

create or replace function public.create_chat_group(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_group_id uuid;
  clean_name text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to create a group.';
  end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 60 then
    raise exception 'Group name must be between 2 and 60 characters.';
  end if;
  insert into public.chat_groups (name, created_by)
  values (clean_name, auth.uid())
  returning id into new_group_id;

  insert into public.chat_group_members (group_id, user_id)
  values (new_group_id, auth.uid());

  return new_group_id;
end;
$$;

revoke all on function public.create_chat_group(text) from public;
grant execute on function public.create_chat_group(text) to authenticated;

create or replace function public.join_chat_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to join a group.';
  end if;
  if not exists (
    select 1 from public.chat_groups where id = p_group_id
  ) then
    raise exception 'This group no longer exists.';
  end if;
  if not exists (
    select 1
    from public.chat_groups
    where id = p_group_id
      and created_at >= now() - interval '24 hours'
  ) then
    raise exception 'This group expired after 24 hours.';
  end if;

  insert into public.chat_group_members (group_id, user_id)
  values (p_group_id, auth.uid())
  on conflict (group_id, user_id) do nothing;
end;
$$;

revoke all on function public.join_chat_group(uuid) from public;
grant execute on function public.join_chat_group(uuid) to authenticated;

drop policy if exists "Members can read their chat groups" on public.chat_groups;
drop policy if exists "Signed-in users can discover chat groups" on public.chat_groups;
create policy "Signed-in users can discover chat groups"
  on public.chat_groups for select
  to authenticated
  using (true);

drop policy if exists "Members can read group membership" on public.chat_group_members;
create policy "Members can read group membership"
  on public.chat_group_members for select
  to authenticated
  using (public.is_chat_group_member(group_id));

drop policy if exists "Members can read group messages" on public.chat_group_messages;
create policy "Members can read group messages"
  on public.chat_group_messages for select
  to authenticated
  using (public.is_chat_group_member(group_id));

drop policy if exists "Members can send group messages as themselves" on public.chat_group_messages;
create policy "Members can send group messages as themselves"
  on public.chat_group_messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and public.is_chat_group_member(group_id)
  );

grant select on public.chat_groups, public.chat_group_members to authenticated;
grant select on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert on public.chat_group_messages to authenticated;

-- World chat is visible to signed-in members, who may post only as themselves.
drop policy if exists "Signed-in users can read world messages" on public.world_messages;
create policy "Signed-in users can read world messages"
  on public.world_messages for select
  to authenticated
  using (true);

drop policy if exists "Signed-in users can post world messages" on public.world_messages;
create policy "Signed-in users can post world messages"
  on public.world_messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and exists (select 1 from public.profiles p where p.id = sender_id)
  );

grant select, insert on public.world_messages to authenticated;

-- Create a profile automatically when a new Auth user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen_username text;
  chosen_name text;
begin
  chosen_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if chosen_username !~ '^[a-zA-Z0-9_]{3,24}$'
     or exists (select 1 from public.profiles where username = chosen_username) then
    chosen_username := 'member_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  while exists (select 1 from public.profiles where username = chosen_username) loop
    chosen_username := left(chosen_username, 18) || '_' || substr(md5(random()::text), 1, 5);
  end loop;

  chosen_name := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  if char_length(chosen_name) < 2 or char_length(chosen_name) > 50 then
    chosen_name := 'New member';
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, chosen_username, chosen_name)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Enable live updates for chat tables without adding duplicate publication entries.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_group_messages'
  ) then
    alter publication supabase_realtime add table public.chat_group_messages;
  end if;
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_group_members'
  ) then
    alter publication supabase_realtime add table public.chat_group_members;
  end if;
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'world_messages'
  ) then
    alter publication supabase_realtime add table public.world_messages;
  end if;
end;
$$;

notify pgrst, 'reload schema';
