-- ============================================================
-- 0002_save_lesson.sql — атомарное сохранение занятия и серии
--
-- Применять после 0001_init.sql:
-- Supabase Dashboard → SQL Editor → New query → вставить → Run.
-- Скрипт можно запускать повторно.
-- ============================================================

create or replace function public.save_lesson_batch(p_lessons jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  v_id text;
  v_date date;
  v_sid text;
  ids text[] := '{}';
  n_lessons int := 0;
  n_links int := 0;
begin
  if uid is null then
    raise exception 'Нет авторизованного пользователя';
  end if;

  if p_lessons is null or jsonb_typeof(p_lessons) <> 'array' then
    raise exception 'Ожидается массив занятий';
  end if;

  if jsonb_array_length(p_lessons) = 0 then
    return jsonb_build_object('lessons', 0, 'links', 0);
  end if;

  if jsonb_array_length(p_lessons) > 200 then
    raise exception 'Слишком много занятий за один раз';
  end if;

  -- Проверки до записи: либо сохраняется всё, либо ничего.
  for item in select * from jsonb_array_elements(p_lessons) as t(value) loop
    v_id := nullif(btrim(coalesce(item->>'id', '')), '');
    if v_id is null then
      raise exception 'У занятия отсутствует id';
    end if;

    v_date := public.try_date(coalesce(item->>'date', ''));
    if v_date is null then
      raise exception 'Некорректная дата занятия: %', coalesce(item->>'date', '');
    end if;

    if coalesce(jsonb_array_length(item->'studentIds'), 0) = 0 then
      raise exception 'У занятия должен быть хотя бы один ученик';
    end if;

    ids := ids || v_id;
  end loop;

  -- Состав занятия заменяется целиком.
  delete from public.lesson_students
   where user_id = uid and lesson_id = any(ids);

  for item in select * from jsonb_array_elements(p_lessons) as t(value) loop
    v_id := btrim(item->>'id');
    v_date := public.try_date(item->>'date');

    insert into public.lessons (
      user_id, id, "date", start_min, duration,
      topic, homework, answers, comment,
      format, link, attendance, paid, rescheduled, repeat_group_id
    )
    values (
      uid, v_id, v_date,
      least(greatest(coalesce(public.try_int(item->>'start'), 0), 0), 1410),
      case when public.try_int(item->>'duration') in (30, 60, 90, 120)
           then public.try_int(item->>'duration') else 60 end,
      left(coalesce(item->>'topic', ''), 500),
      left(coalesce(item->>'homework', ''), 4000),
      left(coalesce(item->>'answers', ''), 4000),
      left(coalesce(item->>'comment', ''), 500),
      case when coalesce(item->>'format', '') in ('online', 'offline')
           then item->>'format' else '' end,
      left(coalesce(item->>'link', ''), 1000),
      case when coalesce(item->>'attendance', '') in ('present', 'absent', 'cancelled')
           then item->>'attendance' else '' end,
      case when lower(coalesce(item->>'paid', '')) in ('true', 't', '1') then true else false end,
      case when lower(coalesce(item->>'rescheduled', '')) in ('true', 't', '1') then true else false end,
      nullif(btrim(coalesce(item->>'repeatGroupId', '')), '')
    )
    on conflict (user_id, id) do update
      set "date" = excluded."date",
          start_min = excluded.start_min,
          duration = excluded.duration,
          topic = excluded.topic,
          homework = excluded.homework,
          answers = excluded.answers,
          comment = excluded.comment,
          format = excluded.format,
          link = excluded.link,
          attendance = excluded.attendance,
          paid = excluded.paid,
          rescheduled = excluded.rescheduled,
          repeat_group_id = excluded.repeat_group_id;

    n_lessons := n_lessons + 1;

    for v_sid in
      select * from jsonb_array_elements_text(coalesce(item->'studentIds', '[]'::jsonb))
    loop
      insert into public.lesson_students (user_id, lesson_id, student_id)
      values (uid, v_id, v_sid)
      on conflict do nothing;

      if found then n_links := n_links + 1; end if;
    end loop;
  end loop;

  return jsonb_build_object('lessons', n_lessons, 'links', n_links);
end $$;

revoke all on function public.save_lesson_batch(jsonb) from public;
revoke all on function public.save_lesson_batch(jsonb) from anon;
grant execute on function public.save_lesson_batch(jsonb) to authenticated;
