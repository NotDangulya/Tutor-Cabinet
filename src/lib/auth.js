import {
  isRememberEnabled,
  isSupabaseConfigured,
  setRememberPreference,
  supabase,
} from './supabaseClient.js';

const EXPIRY_KEY = 'tutor-calendar:auth-expiry';
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
const TAB_SESSION_MS = 12 * 60 * 60 * 1000;

export { isRememberEnabled, isSupabaseConfigured };

export function isNetworkError(error) {
  if (!error) return false;
  if (error instanceof TypeError) return true;
  const message = String(error.message || '');
  return /failed to fetch|networkerror|fetch failed|load failed|network request failed|timeout/i.test(message);
}

export function authErrorMessage(error) {
  if (!error) return 'Не удалось выполнить действие. Попробуйте ещё раз.';
  if (isNetworkError(error)) {
    return 'Нет связи с сервером. Проверьте интернет и повторите попытку.';
  }
  const message = String(error.message || '');
  if (/invalid login credentials/i.test(message)) return 'Неверный email или пароль.';
  if (/email not confirmed/i.test(message)) {
    return 'Email не подтверждён. Откройте письмо от Supabase и перейдите по ссылке.';
  }
  if (/user already registered/i.test(message)) return 'Этот email уже зарегистрирован. Войдите.';
  if (/password should be at least/i.test(message)) return 'Пароль слишком короткий: минимум 8 символов.';
  if (/unable to validate email|invalid email/i.test(message)) return 'Похоже, это не email.';
  if (/email rate limit|over_email_send_rate_limit|rate limit/i.test(message)) {
    return 'Слишком много попыток. Подождите минуту и повторите.';
  }
  if (/signups not allowed/i.test(message)) return 'Регистрация закрыта в настройках проекта.';
  if (/could not find the table|relation .* does not exist/i.test(message)) {
    return 'Схема Supabase не применена: выполните supabase/migrations/0001_init.sql в SQL Editor.';
  }
  if (/could not find the function|function .* does not exist/i.test(message)) {
    return 'Не применена миграция 0002: выполните supabase/migrations/0002_save_lesson.sql.';
  }
  if (/permission denied|row-level security|new row violates/i.test(message)) {
    return 'Нет доступа к данным. Войдите в свой аккаунт заново.';
  }
  if (/jwt|token/i.test(message)) return 'Сессия истекла. Войдите снова.';
  return 'Не удалось выполнить действие. Попробуйте ещё раз.';
}

function expiryStores() {
  const stores = [];
  try { stores.push(window.localStorage); } catch { /* нет доступа */ }
  try { stores.push(window.sessionStorage); } catch { /* нет доступа */ }
  return stores;
}

export function setSessionExpiry(remember) {
  const ms = remember ? REMEMBER_MS : TAB_SESSION_MS;
  const target = isRememberEnabled() ? window.localStorage : window.sessionStorage;
  try {
    target.setItem(EXPIRY_KEY, String(Date.now() + ms));
  } catch {
    // Если не удалось записать срок, сессию всё равно ограничит Supabase.
  }
}

export function clearSessionExpiry() {
  for (const store of expiryStores()) {
    try { store.removeItem(EXPIRY_KEY); } catch { /* нет доступа */ }
  }
}

export function isSessionExpired() {
  for (const store of expiryStores()) {
    try {
      const raw = store.getItem(EXPIRY_KEY);
      if (!raw) continue;
      const value = Number(raw);
      if (Number.isFinite(value)) return value <= Date.now();
    } catch {
      // Игнорируем недоступное хранилище.
    }
  }
  return false;
}

export async function signIn(email, password, remember) {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  }
  setRememberPreference(Boolean(remember));
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: authErrorMessage(error), network: isNetworkError(error) };
  setSessionExpiry(Boolean(remember));
  return { ok: true, user: data.user };
}

export async function signUp(email, password, name) {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: name || '' },
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) return { ok: false, error: authErrorMessage(error), network: isNetworkError(error) };
  if (!data.session) {
    return {
      ok: true,
      needsConfirmation: true,
      notice: 'Аккаунт создан. Проверьте почту и перейдите по ссылке подтверждения.',
    };
  }
  setSessionExpiry(false);
  return { ok: true, user: data.user };
}

export async function signOut() {
  clearSessionExpiry();
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // Локальную сессию всё равно уже не используем.
  }
}

export async function sendResetEmail(email) {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.' };
  }
  const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) return { ok: false, error: authErrorMessage(error) };
  return {
    ok: true,
    notice: 'Если такой email зарегистрирован, письмо со ссылкой отправлено. Проверьте папку «Спам».',
  };
}

export async function updatePassword(password) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.' };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: authErrorMessage(error) };
  return { ok: true };
}

export async function restoreSession() {
  if (!supabase) return { session: null, expired: false, configured: false };
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return { session: null, expired: false, configured: true };
    if (!data.session) return { session: null, expired: false, configured: true };
    if (isSessionExpired()) {
      clearSessionExpiry();
      await signOut();
      return { session: null, expired: true, configured: true };
    }
    return { session: data.session, expired: false, configured: true };
  } catch {
    return { session: null, expired: false, configured: true };
  }
}

export async function loadProfile(user) {
  const fallbackName = user?.user_metadata?.display_name
    || String(user?.email || '').split('@')[0]
    || 'Репетитор';
  if (!supabase || !user) return { name: fallbackName, email: user?.email || '' };
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('display_name, email')
      .eq('id', user.id)
      .maybeSingle();
    if (error || !data) return { name: fallbackName, email: user.email || '' };
    return {
      name: data.display_name || fallbackName,
      email: data.email || user.email || '',
    };
  } catch {
    return { name: fallbackName, email: user.email || '' };
  }
}

export function onAuthChange(handler) {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    handler(event, session);
  });
  return () => data.subscription.unsubscribe();
}
