-- Run this whole file in Supabase Dashboard -> SQL Editor -> New query.
-- Connect MVP: profiles + private one-to-one text messages.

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

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now(),
  constraint messages_no_self_chat check (sender_id <> receiver_id)
);

create index if not exists profiles_username_search_idx on public.profiles (lower(username));
create index if not exists profiles_display_name_search_idx on public.profiles (lower(display_name));
create index if not exists messages_sender_receiver_created_idx on public.messages (sender_id, receiver_id, created_at);
create index if not exists messages_receiver_sender_created_idx on public.messages (receiver_id, sender_id, created_at);

alter table public.profiles enable row level security;
alter table public.messages enable row level security;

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

-- A member can read only messages they sent or received.
drop policy if exists "Users can read their own messages" on public.messages;
create policy "Users can read their own messages"
  on public.messages for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- A member can send a message only as themselves, to another existing account.
drop policy if exists "Users can send messages as themselves" on public.messages;
create policy "Users can send messages as themselves"
  on public.messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and auth.uid() <> receiver_id
    and exists (select 1 from public.profiles p where p.id = receiver_id)
  );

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

-- Enable live updates for the chat table. This block avoids duplicate publication errors.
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
end;
$$;
