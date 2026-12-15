-- LiveStaff: each teacher's saved songs, kept in their account (sign in with email + password).
-- Students never read these tables: they only ever receive the open song, over Realtime.
--
-- Apply it once: Supabase dashboard -> SQL Editor -> paste this file -> Run.

-- One row per saved song. `id` is made in the app (a short string); it only has to be unique per teacher.
-- `saved_at` is milliseconds since 1970 (what the app uses); `score` is the Score JSON (title, bpm, notes…).
create table public.songs (
  user_id  uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  id       text   not null check (char_length(id) between 1 and 64),
  saved_at bigint not null,
  score    jsonb  not null check (jsonb_typeof(score) = 'object' and octet_length(score::text) <= 500000),
  primary key (user_id, id)
);

-- The song list is "my songs, newest first".
create index songs_user_saved_at_idx on public.songs (user_id, saved_at desc);

-- One row per teacher: remembers that the ten starter songs were added, so a starter that is deleted stays deleted.
create table public.teacher_settings (
  user_id         uuid    primary key default auth.uid() references auth.users (id) on delete cascade,
  starters_seeded boolean not null default false
);

alter table public.songs            enable row level security;
alter table public.teacher_settings enable row level security;

-- Only signed-in teachers, and only their own rows. (`anon` gets nothing: students have no accounts.)
revoke all on public.songs            from anon;
revoke all on public.teacher_settings from anon;
grant select, insert, update, delete on public.songs            to authenticated;
grant select, insert, update         on public.teacher_settings to authenticated;

create policy "teachers read their own songs" on public.songs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "teachers add their own songs" on public.songs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "teachers change their own songs" on public.songs
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "teachers delete their own songs" on public.songs
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "teachers read their own settings" on public.teacher_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "teachers add their own settings" on public.teacher_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "teachers change their own settings" on public.teacher_settings
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
