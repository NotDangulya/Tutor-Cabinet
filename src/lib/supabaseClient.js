import { createClient } from '@supabase/supabase-js';

// Значения приходят из .env.local (в репозитории их нет).
// Публичный publishable-ключ безопасен для браузера: доступ ограничивают
// политики RLS из supabase/migrations/0001_init.sql.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

// Единственный клиент на всё приложение.
// Без переменных окружения он равен null, чтобы приложение продолжало
// работать на localStorage и с демо-входом.
export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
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
