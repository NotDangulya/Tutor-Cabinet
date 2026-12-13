# ARCHITECTURE.md — «Кабинет репетитора»

- **Статус:** описывает фактическую реализацию
- **Версия:** 2.0
- **Дата:** 22.11.2026
- **Связанные документы:** `PRD.md`, `DESIGN.md`, `AGENTS.md`, `SUPABASE_PLAN.md`, `supabase/README.md`, `MOCK_AUTH_PLAN.md`, `COURSE_CHECKLIST.md`
- **Границы:** текущее устройство. Планы и открытые вопросы — в `SUPABASE_PLAN.md`.

## 1. Общая картина

Одностраничное приложение на React 19 + Vite 8. Вход и данные —
Supabase: Auth (email + пароль) и Postgres с Row Level Security. Отдельного
собственного сервера и API нет: браузер общается с Supabase через
`@supabase/supabase-js`, доступ ограничен политиками RLS.

```
index.html
  └─ src/main.jsx
       └─ src/components/AuthGate.jsx        сессия Supabase
            ├─ src/components/LoginPage.jsx  вход, регистрация, сброс, новый пароль
            └─ src/App.jsx                   кабинет
                 ├─ src/components/CalendarGrid.jsx
                 ├─ src/components/LessonPanel.jsx
                 ├─ src/components/StudentsView.jsx
                 ├─ src/components/StudentPanel.jsx
                 ├─ src/data/repository.js       кэш, очередь, операции
                 ├─ src/data/supabaseRepository.js  таблицы и RPC
                 ├─ src/data/cache.js            снимок и владелец браузера
                 ├─ src/data/queue.js            очередь офлайн-изменений
                 ├─ src/data/operations.js       локальные правила
                 ├─ src/lib/auth.js              вход и сессия
                 ├─ src/lib/supabaseClient.js    единственный клиент
                 ├─ src/lib/storage.js           черновики, импорт/экспорт
                 ├─ src/lib/date.js              даты и время
                 └─ src/lib/useNow.js            текущее время
```

## 2. Части приложения

| Часть | Файлы | Ответственность |
|---|---|---|
| Точка входа | `index.html`, `src/main.jsx` | монтирование React |
| Сессия | `AuthGate.jsx`, `lib/auth.js` | проверка сессии, срок 12 ч / 30 дней, выход |
| Экран входа | `LoginPage.jsx` | вход, регистрация, сброс пароля, новый пароль |
| Каркас | `App.jsx` | состояние, сценарии, панели, загрузка и сохранение |
| Данные | `data/repository.js` | единая точка чтения и записи, кэш, очередь |
| Таблицы | `data/supabaseRepository.js` | запросы к Supabase, RPC, маппинг полей |
| Кэш | `data/cache.js` | последний снимок, владелец браузера, миграция |
| Очередь | `data/queue.js` | отложенные операции без сети |
| Локальные правила | `data/operations.js` | те же изменения на клиенте для офлайна |
| Клиент | `lib/supabaseClient.js` | один `createClient`, выбор хранилища сессии |
| Черновики | `lib/storage.js`, `App.jsx` | `localStorage`, 400 мс, миграция старого ключа |
| Схема БД | `supabase/migrations/0001_init.sql`, `0002_save_lesson.sql` | таблицы, RLS, триггеры, RPC |
| UI-кит | `components/ui/*` | shadcn/ui на Radix |
| Оформление | `styles.css`, `theme.css` | компоновка и токены |

**Вход.** Два способа: email + пароль (`signInWithPassword`) и Google OAuth
(`signInWithOAuth`, `prompt=select_account`). Оба дают сессию Supabase и один
и тот же `user_id`, если Google-адрес совпал с подтверждённым email
существующего аккаунта. Иначе создаётся новый пользователь с пустым
кабинетом. Флажок «Запомнить меня» выбирает хранилище сессии до OAuth-
редиректа, а срок 30 дней / 12 часов ставится после возвращения
(`ensureSessionExpiry`). Ошибка OAuth приходит в адресе (`?error=`), её
разбирает `consumeOAuthError`. Адрес возврата после OAuth и писем собирает
`appRedirectUrl()`: `window.location.origin` + `import.meta.env.BASE_URL`,
потому что `origin` не содержит путь и на GitHub Pages возврат уходил бы
в корень домена без `/Tutor-Cabinet/`. Имя профиля: `display_name` → `full_name` →
`name` из Google → email-префикс. Имя можно изменить в меню аккаунта
(`updateDisplayName`): обновляется `profiles.display_name`, при отсутствии
строки — `user_metadata.display_name`; после успеха `AuthGate` обновляет
состояние сессии.

## 3. Сущности

### 3.1. Профиль (`profiles`)

`id` = `auth.users.id`, `email`, `display_name`. Создаётся триггером
`handle_new_user` при регистрации. В интерфейсе показывается имя в меню аккаунта.
Владелец может изменить `display_name` из меню аккаунта (`updateDisplayName`
в `lib/auth.js`): политика `profiles_update` разрешает менять только свою
строку; пустое имя и строка длиннее 40 символов отклоняются на клиенте.

### 3.2. Настройки (`settings`)

Одна строка на пользователя: `work_start`, `work_end` — минуты от 00:00,
по умолчанию 480 и 1380; ограничение `work_end >= work_start + 30`.

### 3.3. Ученик (`students`)

`user_id`, `id`, `name`, `parent_name`, `phone`, `messenger`, `grade`, `note`.
Первичный ключ `(user_id, id)`: одинаковые id в разных аккаунтах не конфликтуют.

### 3.4. Занятие (`lessons`)

`user_id`, `id`, `date`, `start_min`, `duration`, `topic`, `homework`,
`answers`, `comment`, `format`, `link`, `attendance`, `paid`, `rescheduled`,
`repeat_group_id`. Первичный ключ `(user_id, id)`.

`rescheduled` читается и отображается, но нигде не устанавливается в `true` —
мёртвое поле, унаследованное от ранней версии.

### 3.5. Состав занятия (`lesson_students`)

`(user_id, lesson_id, student_id)`, внешние ключи на занятие и ученика с
`on delete cascade`. Заменяет массив `studentIds` из локальной версии; в коде
приложения занятие по-прежнему содержит `studentIds`, маппинг делает
`supabaseRepository.js`.

### 3.6. Черновик

`{ type: 'lesson' | 'student', mode: 'new' | 'edit', lesson | student, at }`.
Живёт только в `localStorage` (`tutor-calendar:drafts`), на сервер не попадает.

### 3.7. Кэш и очередь

- `tutor-calendar:cache` — последний снимок `{ students, lessons, settings }`.
- `tutor-calendar:queue` — массив операций `{ id, kind, payload, at }`.
- `tutor-calendar:owner` — id аккаунта, которому принадлежит кэш.
- `tutor-calendar:migrated:<uuid>` — отметка разового переноса.
- `tutor-calendar:v1` — данные старой локальной версии, не удаляются.

## 4. Связи

```
Пользователь 1 ───── N Ученик
Пользователь 1 ───── N Занятие
Занятие     N ───── M Ученик        через lesson_students
Занятие     * ───── 1 Серия         repeat_group_id (не отдельная таблица)
Настройки   1 ───── 1 Пользователь
```

- Серия — группа занятий с одинаковым `repeat_group_id`.
- Удаление ученика: каскад убирает связи, триггер `cleanup_empty_lessons`
  удаляет занятия, у которых не осталось участников. Совместные занятия
  сохраняются у остальных учеников.
- Удаление занятия серию не трогает; «вся серия» удаляет все строки с
  `repeat_group_id`.
- Черновики ссылаются на записи по `id` и могут пережить удаление исходной
  записи.

## 5. Проверки

**Интерфейс:** имя ученика обязательно, у занятия минимум один ученик,
дата и начало подставляются из клетки, длительность 30/60/90/120,
комментарий до 500 символов, пересечения по времени блокируются при
сохранении и переносе.

**Сервер:** `name <> ''`, `duration in (30,60,90,120)`,
`comment <= 500`, `start_min` в сутках, допустимые `format` и `attendance`,
рабочие часы в диапазоне. «Хотя бы один ученик» проверяет RPC
`save_lesson_batch`; импорт отбрасывает записи без id, имени или даты.
Пересечения по времени на сервере **не** проверяются — это правило клиента.

**Доступ:** RLS на всех таблицах, политики `user_id = auth.uid()`;
чужой `user_id` в `insert` отклоняется. `service_role` не используется во
фронтенде.

## 6. Где и как хранятся данные

| Хранилище | Ключ | Содержимое |
|---|---|---|
| Supabase | `profiles`, `settings`, `students`, `lessons`, `lesson_students` | основные данные |
| `localStorage` | `tutor-calendar:cache` | последний снимок для мгновенного старта и офлайна |
| `localStorage` | `tutor-calendar:drafts` | черновики занятий и учеников |
| `localStorage` | `tutor-calendar:queue` | операции, не отправленные на сервер |
| `localStorage` | `tutor-calendar:v1` | резервная копия старой версии |
| `localStorage` / `sessionStorage` | сессия Supabase и `tutor-calendar:auth-expiry` | вход и срок |

- Сессия: с «Запомнить меня» — в `localStorage` и срок 30 дней, без флажка —
  в `sessionStorage` и срок 12 часов. По истечении `AuthGate` вызывает выход.
- Кэш и очередь — персональные данные в открытом виде, привязаны к браузеру.
  При входе другого аккаунта кэш, очередь и черновики очищаются.
- Миграция старых данных: при первом входе, если на сервере у пользователя
  нет ни учеников, ни занятий, а в `tutor-calendar:v1` данные есть, выполняется
  `import_snapshot`; ставится отметка `migrated:<uuid>`, локальная копия
  остаётся.
- Объём ограничен квотой браузера (кэш) и лимитами Supabase (данные).
- Realtime не подключён: две вкладки пишут «последний победил».

## 7. Схема 1. Данные на сервере

```
┌──────────────────────────── Supabase Postgres ───────────────────────────┐
│ auth.users (Supabase Auth)                                               │
│   └─ profiles  1:1  (email, display_name)                               │
│   └─ settings  1:1  (work_start, work_end)                              │
│                                                                          │
│ students (user_id, id)                    lessons (user_id, id)          │
│  ┌─────────────────────┐                  ┌───────────────────────────┐ │
│  │ name                │◀── lesson_students ──│ date, start_min,        │ │
│  │ parent_name         │   (user_id,         │ duration, topic,        │ │
│  │ phone, messenger    │    lesson_id,       │ homework, answers,      │ │
│  │ grade, note         │    student_id)      │ comment, format, link,  │ │
│  └─────────────────────┘                     │ attendance, paid,       │ │
│                                              │ repeat_group_id ───┐    │ │
│                                              └────────────────────┼────┘ │
│                                  занятия той же серии ────────────┘      │
│                                                                          │
│ Черновики и кэш — только в браузере, в таблицах их нет.                  │
└──────────────────────────────────────────────────────────────────────────┘
```

## 8. Схема 2. От нажатия до сервера

```
[Клик по пустой клетке вторник 16:00]
              │
              ▼
CalendarGrid → App.openNewLesson → blankLesson (id, date, start, 60 мин)
              │
              ▼
LessonPanel: ученики, тема, ДЗ, комментарий, формат, повтор
              │  каждое изменение
              ▼
App.draft → через 400 мс upsertDraft → localStorage:tutor-calendar:drafts
              │
              ▼
[Сохранить] → проверки интерфейса (ученик, конфликт)
              │
              ▼
repository.saveLessons(created)
              │
              ├─ есть сеть ──► RPC save_lesson_batch
              │                 ├─ upsert lessons
              │                 ├─ заменить lesson_students
              │                 └─ ошибка → транзакция откатывается
              │                 ▼
              │               fetchAll → writeCache → setState(снимок)
              │                 ▼
              │               тост «Занятие сохранено», панель закрывается
              │
              └─ нет сети ──► кэш + очередь → тост «Сохранено на устройстве»
                                ▼
                              при событии online: flushQueue → fetchAll
```

**Результат ошибки сервера:** панель остаётся открытой, введённые значения
не теряются, текст ошибки показывается в панели, кнопка «Сохранить» доступна
для повтора.

## 9. Ограничения текущей реализации

1. Пересечения занятий по времени проверяет только клиент; через API можно
   создать наложение.
2. Нет realtime: две вкладки или два устройства перезаписывают друг друга
   по принципу «последний победил».
3. Очередь офлайн-изменений отправляется последовательно; при конфликте
   серверное состояние побеждает только после повторного `fetchAll`.
4. Операция из очереди, которую сервер отверг (например, удалённый ученик),
   отбрасывается с предупреждением в консоли.
5. Черновики и кэш не шифруются и живут в браузере; на другом устройстве
   их нет.
6. Автоперенос старых данных срабатывает только для первого аккаунта на
   браузере и только если сервер пуст.
7. Импорт заменяет данные целиком и не сливает их с текущими.
8. `rescheduled` — мёртвое поле.
9. Линтера нет; автотесты — 36 модульных и 10 smoke, остальные проверки ручные
   и сборкой.
10. `export` отдаёт снимок из состояния, а не отдельный серверный отчёт.
11. Регистрация открыта: любой может создать аккаунт, но видит только свои
    данные благодаря RLS.
12. Профиль минимален: имя и email, без аватара и смены email в интерфейсе.

## 10. Что не входит

- роли и совместный доступ;
- синхронизация в реальном времени и presence;
- вложения, деньги, печать, уведомления;
- мобильная и планшетная вёрстка, тёмная тема;
- серверная проверка пересечений;
- аудит действий и ограничение попыток входа на стороне приложения.

## 11. Предложения на будущее

| Этап | Что сделать | Зачем |
|---|---|---|
| 1 | Exclusion-ограничение на пересечения в Postgres | правило перестанет зависеть от клиента |
| 2 | Realtime-подписка на `lessons` и `students` | несколько устройств без перезаписи |
| 3 | Тесты RLS двумя аккаунтами в CI | защита от регрессий доступа |
| 4 | Настройки профиля: имя, смена email | удобство |
| 5 | Офлайн-кэш в IndexedDB и фоновая синхронизация | большой объём и надёжность |

## 12. Где смотреть код

| Что | Файл |
|---|---|
| Вход и сессия | `src/lib/auth.js`, `src/components/AuthGate.jsx`, `src/components/LoginPage.jsx` |
| Клиент Supabase | `src/lib/supabaseClient.js` |
| Состояние и сценарии | `src/App.jsx` |
| Репозиторий | `src/data/repository.js`, `src/data/supabaseRepository.js` |
| Кэш, очередь, операции | `src/data/cache.js`, `src/data/queue.js`, `src/data/operations.js` |
| Сетка и карточки | `src/components/CalendarGrid.jsx` |
| Панели | `src/components/LessonPanel.jsx`, `src/components/StudentPanel.jsx` |
| Ученики | `src/components/StudentsView.jsx` |
| Черновики и экспорт | `src/lib/storage.js` |
| Даты и время | `src/lib/date.js` |
| Схема, RLS, RPC | `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_save_lesson.sql` |
| Токены и стили | `src/theme.css`, `src/styles.css` |

## 13. Публикация и автоматические проверки

| Что | Где |
|---|---|
| Опубликованное приложение | <https://notdangulya.github.io/Tutor-Cabinet/> |
| Исходный код | <https://github.com/NotDangulya/Tutor-Cabinet> |
| Workflow | `.github/workflows/ci.yml` |
| Тесты | `tests/unit/*.test.js`, `tests/smoke/app.test.jsx` |

Порядок в CI: установка зависимостей → `pnpm test` (50 тестов) → `pnpm build`
с `VITE_BASE=/<репозиторий>/` → выгрузка `dist` в GitHub Pages → smoke-проверка
опубликованного адреса (страница отдаёт HTML с `id="root"`, файл бандла
скачивается).

Ключи Supabase приходят в сборку из секретов репозитория
(`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`). В бандл попадает только
publishable-ключ: он публичен по замыслу, доступ к данным закрывают правила RLS.
`service_role` в проекте не используется.

Проверено вручную на опубликованной версии: вход по email и паролю, создание
занятия, сохранение после перезагрузки, изоляция данных — второй аккаунт видит
пустой кабинет.

Адрес приложения добавлен в Supabase → Authentication → URL Configuration,
поэтому письма подтверждения и восстановления пароля ведут на опубликованную
версию, а не на localhost.

