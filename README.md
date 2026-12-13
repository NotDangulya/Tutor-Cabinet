# Кабинет репетитора

Веб-приложение для частного репетитора: недельный календарь занятий,
справочник учеников, посещение и оплата, домашние задания и комментарии.
Один аккаунт — один кабинет; данные хранятся в Supabase и доступны только
владельцу (RLS), черновики остаются в браузере.

![Недельный календарь](docs/screenshot-app.png)

## Возможности

- Недельная сетка: 7 колонок, шаг 30 минут, перенос карточки мышью.
- Занятие: ученики (личное или совместное), тема, домашнее задание, ответы
  учеников, посещение, оплата, комментарий.
- Повтор занятия на несколько недель вперёд.
- Справочник учеников, история занятий и счётчик долга.
- Вход через Supabase Auth: email и пароль, Google, восстановление пароля.
- Офлайн-режим: кэш и очередь операций, повтор без дублей.

## Стек

React 19, Vite 8, JavaScript, Tailwind CSS v4 + shadcn/ui (Radix UI),
Supabase (Auth, Postgres, RLS), Motion, dnd-kit.

## Требования

- Node.js 24
- pnpm 11

## Быстрый старт

```bash
pnpm install
cp .env.example .env.local   # Windows: copy .env.example .env.local
pnpm dev
```

Приложение откроется на `http://127.0.0.1:5173/`.

На Windows можно запустить `start.cmd`: он найдёт Node и pnpm из комплекта
DeepSeek Harness, поставит зависимости и поднимет dev-сервер.

## Переменные окружения

Значения — в `.env.local` (файл в `.gitignore`). Шаблон без секретов —
`.env.example`.

| Переменная | Что это | Где взять |
|---|---|---|
| `VITE_SUPABASE_URL` | адрес проекта Supabase | Dashboard → Project Settings → API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | публичный publishable/anon ключ | там же |

`service_role` не нужен и в проект не добавляется: приложение работает
под правилами доступа RLS.

## Настройка Supabase

1. Создайте проект на [supabase.com](https://supabase.com).
2. В SQL Editor выполните по очереди `supabase/migrations/0001_init.sql`
   и `supabase/migrations/0002_save_lesson.sql`.
3. В Authentication → URL Configuration укажите Site URL и добавьте адрес
   приложения (`http://127.0.0.1:5173` локально и домен после публикации).
4. Для входа через Google включите провайдер в Authentication → Providers.

Подробнее — [`supabase/README.md`](supabase/README.md) и
[`SUPABASE_PLAN.md`](SUPABASE_PLAN.md).

## Скрипты

| Команда | Что делает |
|---|---|
| `pnpm dev` | dev-сервер на `http://127.0.0.1:5173/` |
| `pnpm build` | production-сборка в `dist/` |
| `pnpm preview` | предпросмотр собранной версии |
| `pnpm test` | тесты: модульные и smoke |

`localhost:5173` и `127.0.0.1:5173` — разные хранилища `localStorage`:
открывайте приложение по тому адресу, где создавали данные.

## Тесты

```bash
pnpm test
```

Всего 46 проверок, браузер для них не нужен.

- `tests/unit/*.test.js` — логика дат, нормализация данных, черновики,
  очередь офлайн-операций и репозиторий с подменённым Supabase.
- `tests/smoke/app.test.jsx` — сценарии в jsdom на настоящих компонентах:
  создание занятия из сетки и его появление на карточке, запрет сохранения
  без ученика, отказ создавать занятие вне рабочих часов, открытие панели
  по карточке.
- `tests/smoke/login.test.jsx` — экран входа: валидация email и пароля,
  ответ сервера при неверном пароле, «Запомнить меня», письмо для сброса.

Тесты идут в одном потоке (`pool: 'threads'`): в песочнице Windows запуск
дочерних процессов запрещён.

## Публикация

Сборка и публикация автоматизированы в GitHub Actions
(`.github/workflows/ci.yml`): на каждый push в `main` запускаются тесты,
собирается `dist/` и выкладывается на GitHub Pages, после публикации
smoke-проверка открывает адрес и убеждается, что страница и бандл отвечают.

Чтобы включить публикацию в своём форке:

1. Settings → Secrets and variables → Actions: добавьте `VITE_SUPABASE_URL`
   и `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. Settings → Pages → Source: **GitHub Actions**.
3. В Supabase → Authentication → URL Configuration добавьте адрес страницы
   (`https://<пользователь>.github.io/<репозиторий>/`) в Site URL и
   Redirect URLs.

Адрес этой версии: <https://notdangulya.github.io/Tutor-Cabinet/>.
Прогоны проверок и публикации:
<https://github.com/NotDangulya/Tutor-Cabinet/actions>.

## Структура

```
src/components/   экраны и панели: календарь, ученики, вход
src/components/ui/  компоненты shadcn/ui
src/data/         репозиторий, кэш, очередь операций
src/lib/          Supabase-клиент, сессия и вход, работа с датами
supabase/         миграции и инструкция по применению
tests/            модульные и smoke-тесты
.github/          workflow сборки и публикации
docs/             скриншот и референс дизайна
```

## Документация

- [`PRD.md`](PRD.md) — идея, пользователи, сценарии, границы, проверки.
- [`DESIGN.md`](DESIGN.md) — дизайн-система и референс.
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — устройство, хранение, структура данных.
- [`SUPABASE_PLAN.md`](SUPABASE_PLAN.md) — схема, RLS, вход.
- [`COURSE_CHECKLIST.md`](COURSE_CHECKLIST.md) — сверка с памятками курса.

## Данные и приватность

- Supabase: `profiles`, `settings`, `students`, `lessons`, `lesson_students`.
- `localStorage`: кэш `tutor-calendar:cache`, черновики `tutor-calendar:drafts`,
  очередь `tutor-calendar:queue`.
- `.env.local` и секреты в репозиторий не входят; `service_role` не используется.
