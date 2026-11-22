-- ============================================================
-- 0001_init.sql — «Кабинет репетитора»
-- Схема, RLS, триггеры и транзакционный импорт.
--
-- Как применять: Supabase Dashboard → SQL Editor → New query →
-- вставить файл целиком → Run. Скрипт можно запускать повторно.
--
-- Статус: подготовлен, в проекте Supabase ещё не применён.
-- Требует проекта Supabase (этап 0 плана SUPABASE_PLAN.md).
-- ============================================================

-- 0. Вспомогательные функции ---------------------------------

create or replace function public.try_int(p text) returns int
language plpgsql immutable as $$
begin
  return p::int;
exception when others then
  return null;
end $$;

create or replace function public.try_date(p text) returns date
language plpgsql immutable as $$
begin
  return p::date;
exception when others then
  return null;
end $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- 1. Таблицы -------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  work_start int not null default 480  check (work_start between 0 and 1380),
  work_end   int not null default 1380 check (work_end between 30 and 1440),
  updated_at timestamptz not null default now(),
  constraint work_range check (work_end >= work_start + 30)
);

create table if not exists public.students (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  name text not null check (btrim(name) <> ''),
  parent_name text not null default '',
  phone       text not null default '',
  messenger   text not null default '',
  grade       text not null default '',
  note        text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- "date" в кавычках: совпадает с именем типа, но как колонка допустимо.
create table if not exists public.lessons (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  "date" date not null,
  start_min int not null check (start_min between 0 and 1410),
  duration int not null default 60 check (duration in (30, 60, 90, 120)),
  topic     text not null default '',
  homework  text not null default '',
  answers   text not null default '',
  comment   text not null default '' check (char_length(comment) <= 500),
  format    text not null default '' check (format in ('', 'online', 'offline')),
  link      text not null default '',
  attendance text not null default '' check (attendance in ('', 'present', 'absent', 'cancelled')),
  paid boolean not null default false,
  rescheduled boolean not null default false,
  repeat_group_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.lesson_students (
  user_id uuid not null,
  lesson_id text not null,
  student_id text not null,
  primary key (user_id, lesson_id, student_id),
  foreign key (user_id, lesson_id)  references public.lessons(user_id, id)  on delete cascade,
  foreign key (user_id, student_id) references public.students(user_id, id) on delete cascade
);

create index if not exists lessons_user_date_idx on public.lessons (user_id, "date");
create index if not exists lessons_repeat_idx    on public.lessons (user_id, repeat_group_id);
create index if not exists ls_student_idx        on public.lesson_students (user_id, student_id);

-- 2. updated_at ----------------------------------------------

drop trigger if exists students_touch on public.students;
create trigger students_touch before update on public.students
for each row execute function public.touch_updated_at();

drop trigger if exists lessons_touch on public.lessons;
create trigger lessons_touch before update on public.lessons
for each row execute function public.touch_updated_at();

drop trigger if exists settings_touch on public.settings;
create trigger settings_touch before update on public.settings
for each row execute function public.touch_updated_at();

-- 3. Удаление ученика: личные занятия уходят, совместные остаются
--    (повторяет App.jsx: удаляются занятия, где он был единственным)

create or replace function public.cleanup_empty_lessons() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.lessons l
   where l.user_id = old.user_id
     and l.id = old.lesson_id
     and not exists (
       select 1 from public.lesson_students ls
        where ls.user_id = l.user_id and ls.lesson_id = l.id
     );
  return null;
end $$;

drop trigger if exists lesson_students_cleanup on public.lesson_students;
create trigger lesson_students_cleanup
after delete on public.lesson_students
for each row execute function public.cleanup_empty_lessons();

-- 4. Регистрация: профиль и настройки по умолчанию ----------

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(new.raw_user_meta_data->>'display_name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (id) do nothing;

  insert into public.settings (user_id) values (new.id)
  on conflict (user_id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 5. RLS: по умолчанию запрещено всё ------------------------

alter table public.profiles        enable row level security;
alter table public.settings        enable row level security;
alter table public.students        enable row level security;
alter table public.lessons         enable row level security;
alter table public.lesson_students enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- settings
drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists settings_insert on public.settings;
create policy settings_insert on public.settings
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists settings_update on public.settings;
create policy settings_update on public.settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists settings_delete on public.settings;
create policy settings_delete on public.settings
  for delete to authenticated using (user_id = (select auth.uid()));

-- students
drop policy if exists students_select on public.students;
create policy students_select on public.students
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists students_insert on public.students;
create policy students_insert on public.students
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists students_update on public.students;
create policy students_update on public.students
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists students_delete on public.students;
create policy students_delete on public.students
  for delete to authenticated using (user_id = (select auth.uid()));

-- lessons
drop policy if exists lessons_select on public.lessons;
create policy lessons_select on public.lessons
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists lessons_insert on public.lessons;
create policy lessons_insert on public.lessons
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists lessons_update on public.lessons;
create policy lessons_update on public.lessons
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists lessons_delete on public.lessons;
create policy lessons_delete on public.lessons
  for delete to authenticated using (user_id = (select auth.uid()));

-- lesson_students (доступ только к своим связям)
drop policy if exists ls_select on public.lesson_students;
create policy ls_select on public.lesson_students
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists ls_insert on public.lesson_students;
create policy ls_insert on public.lesson_students
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists ls_update on public.lesson_students;
create policy ls_update on public.lesson_students
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists ls_delete on public.lesson_students;
create policy ls_delete on public.lesson_students
  for delete to authenticated using (user_id = (select auth.uid()));

-- 6. Права ролей --------------------------------------------

grant select, insert, update, delete
  on public.students, public.lessons, public.lesson_students, public.settings
  to authenticated;
grant select, update on public.profiles to authenticated;

revoke all on public.profiles, public.settings, public.students,
              public.lessons, public.lesson_students
  from anon;

-- 7. Транзакционный импорт ----------------------------------
-- Заменяет «Импорт» и переносит текущий localStorage.
-- Пустой или битый payload не должен затирать данные: сначала проверки.

create or replace function public.import_snapshot(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_students jsonb;
  v_lessons  jsonb;
  v_settings jsonb;
  st jsonb;
  ls jsonb;
  v_sid text;
  v_lid text;
  v_date date;
  v_ids text[] := '{}';
  n_students int := 0;
  n_lessons  int := 0;
  n_links    int := 0;
  ws int;
  we int;
begin
  if uid is null then
    raise exception 'Нет авторизованного пользователя';
  end if;

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'Ожидается объект с полями students и lessons';
  end if;

  v_students := payload->'students';
  v_lessons  := payload->'lessons';
  v_settings := coalesce(payload->'settings', '{}'::jsonb);

  if jsonb_typeof(v_students) <> 'array' or jsonb_typeof(v_lessons) <> 'array' then
    raise exception 'Поля students и lessons должны быть массивами';
  end if;

  if jsonb_array_length(v_students) > 5000 or jsonb_array_length(v_lessons) > 20000 then
    raise exception 'Слишком много записей для импорта';
  end if;

  -- допустимые id учеников
  for st in select * from jsonb_array_elements(v_students) as t(value) loop
    v_sid := nullif(btrim(coalesce(st->>'id', '')), '');
    if v_sid is null then continue; end if;
    if btrim(coalesce(st->>'name', '')) = '' then continue; end if;
    v_ids := v_ids || v_sid;
  end loop;

  -- замена данных пользователя (порядок важен из-за каскадов)
  delete from public.lessons  where user_id = uid;
  delete from public.students where user_id = uid;

  -- ученики
  for st in select * from jsonb_array_elements(v_students) as t(value) loop
    v_sid := nullif(btrim(coalesce(st->>'id', '')), '');
    if v_sid is null or btrim(coalesce(st->>'name', '')) = '' then continue; end if;

    insert into public.students
      (user_id, id, name, parent_name, phone, messenger, grade, note)
    values (
      uid, v_sid,
      left(btrim(st->>'name'), 200),
      left(coalesce(st->>'parentName', ''), 200),
      left(coalesce(st->>'phone', ''), 100),
      left(coalesce(st->>'messenger', ''), 300),
      left(coalesce(st->>'grade', ''), 100),
      left(coalesce(st->>'note', ''), 2000)
    )
    on conflict (user_id, id) do nothing;

    if found then n_students := n_students + 1; end if;
  end loop;

  -- занятия и состав
  for ls in select * from jsonb_array_elements(v_lessons) as t(value) loop
    v_lid := nullif(btrim(coalesce(ls->>'id', '')), '');
    if v_lid is null then continue; end if;

    v_date := public.try_date(coalesce(ls->>'date', ''));
    if v_date is null then continue; end if;

    insert into public.lessons (
      user_id, id, "date", start_min, duration,
      topic, homework, answers, comment,
      format, link, attendance, paid, rescheduled, repeat_group_id
    )
    values (
      uid, v_lid, v_date,
      least(greatest(coalesce(public.try_int(ls->>'start'), 0), 0), 1410),
      case when public.try_int(ls->>'duration') in (30, 60, 90, 120)
           then public.try_int(ls->>'duration') else 60 end,
      left(coalesce(ls->>'topic', ''), 500),
      left(coalesce(ls->>'homework', ''), 4000),
      left(coalesce(ls->>'answers', ''), 4000),
      left(coalesce(ls->>'comment', ''), 500),
      case when coalesce(ls->>'format', '') in ('online', 'offline')
           then ls->>'format' else '' end,
      left(coalesce(ls->>'link', ''), 1000),
      case when coalesce(ls->>'attendance', '') in ('present', 'absent', 'cancelled')
           then ls->>'attendance' else '' end,
      case when lower(coalesce(ls->>'paid', '')) in ('true', 't', '1') then true else false end,
      case when lower(coalesce(ls->>'rescheduled', '')) in ('true', 't', '1') then true else false end,
      nullif(btrim(coalesce(ls->>'repeatGroupId', '')), '')
    )
    on conflict (user_id, id) do nothing;

    if not found then continue; end if;
    n_lessons := n_lessons + 1;

    for v_sid in
      select * from jsonb_array_elements_text(coalesce(ls->'studentIds', '[]'::jsonb))
    loop
      if v_sid = any(v_ids) then
        insert into public.lesson_students (user_id, lesson_id, student_id)
        values (uid, v_lid, v_sid)
        on conflict do nothing;

        if found then n_links := n_links + 1; end if;
      end if;
    end loop;
  end loop;

  -- настройки
  ws := coalesce(public.try_int(v_settings->>'workStart'), 480);
  we := coalesce(public.try_int(v_settings->>'workEnd'), 1380);
  ws := least(greatest(ws, 0), 1380);
  we := least(greatest(we, ws + 30), 1440);

  insert into public.settings (user_id, work_start, work_end)
  values (uid, ws, we)
  on conflict (user_id) do update
    set work_start = excluded.work_start,
        work_end   = excluded.work_end;

  return jsonb_build_object(
    'students', n_students,
    'lessons',  n_lessons,
    'links',    n_links,
    'workStart', ws,
    'workEnd',   we
  );
end $$;

revoke all on function public.import_snapshot(jsonb) from public;
revoke all on function public.import_snapshot(jsonb) from anon;
grant execute on function public.import_snapshot(jsonb) to authenticated;

-- 8. Самопроверка после применения --------------------------
-- Ожидается true во всех строках:
--   select tablename, rowsecurity from pg_tables
--    where schemaname = 'public'
--      and tablename in ('profiles','settings','students','lessons','lesson_students');
--
-- Ожидается 18 политик:
--   select tablename, policyname, cmd from pg_policies
--    where schemaname = 'public' order by tablename, policyname;
--
-- Ожидается 1/1 после создания пользователя:
--   select (select count(*) from public.profiles) as profiles,
--          (select count(*) from public.settings) as settings;
