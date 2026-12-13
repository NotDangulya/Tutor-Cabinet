import { createClient } from '@supabase/supabase-js';

// Значения приходят из .env.local (в репозитории их нет).
// Публичный publishable-ключ безопасен для браузера: доступ ограничивают
// политики RLS из supabase/migrations/0001_init.sql.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
export const supabaseUrl = SUPABASE_URL;
export const supabasePublishableKey = SUPABASE_PUBLISHABLE_KEY;

const REMEMBER_KEY = 'tutor-calendar:auth-remember';

// Ссылку восстановления Supabase обрабатывает при инициализации клиента и
// может успеть убрать hash до первого рендера React. Запоминаем тип ссылки
// до создания клиента.
function readRecoveryLink() {
  if (typeof window === 'undefined') return false;
  try {
    const hash = String(window.location.hash || '').replace(/^#/, '');
    const hashParams = new URLSearchParams(hash);
    const searchParams = new URLSearchParams(window.location.search);
    return hashParams.get('type') === 'recovery'
      || searchParams.get('type') === 'recovery';
  } catch {
    return false;
  }
}

export const isRecoveryLink = readRecoveryLink();

export function setRememberPreference(remember) {
  try {
    window.localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
  } catch {
    // Если хранилище недоступно, сессия останется в памяти до перезагрузки.
  }
}

export function isRememberEnabled() {
  try {
    return window.localStorage.getItem(REMEMBER_KEY) === '1';
  } catch {
    return false;
  }
}

// Supabase пишет сессию туда, куда укажет этот адаптер.
// «Запомнить меня» → localStorage (переживает перезапуск браузера),
// без флажка → sessionStorage (живёт до закрытия вкладки).
const authStorage = {
  getItem(key) {
    try {
      const preferred = isRememberEnabled() ? window.localStorage : window.sessionStorage;
      const value = preferred.getItem(key);
      if (value !== null) return value;
      return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      const target = isRememberEnabled() ? window.localStorage : window.sessionStorage;
      target.setItem(key, value);
    } catch {
      // Квота или запрет хранилища: сессия не сохранится, вход всё равно возможен.
    }
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ничего не делаем: удалять уже нечего.
    }
  },
};

// Единственный клиент на всё приложение.
// Без переменных окружения он равен null, чтобы приложение продолжало
// работать на кэше и с понятной ошибкой вместо падения.
export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storage: authStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase не настроен. Скопируйте .env.example в .env.local и заполните '
      + 'VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY.',
    );
  }
  return supabase;
}
