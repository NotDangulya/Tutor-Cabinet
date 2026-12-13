import {
  isRecoveryLink,
  isRememberEnabled,
  isSupabaseConfigured,
  setRememberPreference,
  supabase,
  supabasePublishableKey,
  supabaseUrl,
} from './supabaseClient.js';

const EXPIRY_KEY = 'tutor-calendar:auth-expiry';
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
const TAB_SESSION_MS = 12 * 60 * 60 * 1000;

export { isRememberEnabled, isSupabaseConfigured };

// Адрес приложения для возврата после OAuth и писем Supabase.
// window.location.origin не содержит путь, поэтому на GitHub Pages
// (адрес вида https://<пользователь>.github.io/<репозиторий>/) возврат
// уходил бы в корень домена и терял приложение. BASE_URL знает базу
// сборки: «/Tutor-Cabinet/» на Pages и «/» локально.
export function appRedirectUrl() {
  if (typeof window === 'undefined') return undefined;
  const base = String(import.meta.env.BASE_URL || '/');
  const path = base.startsWith('/') ? base : `/${base}`;
  return `${window.location.origin}${path}`;
}

export function isNetworkError(error) {
  if (!error) return false;
  if (error instanceof TypeError) return true;
  const message = String(error.message || '');
  return /failed to fetch|networkerror|fetch failed|load failed|network request failed|timeout/i.test(message);
}

// Supabase отвечает 429 двумя разными кодами:
// over_email_send_rate_limit — исчерпан лимит писем,
// over_request_rate_limit — слишком частые запросы.
export function getRateLimit(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  const isEmail = code === 'over_email_send_rate_limit' || /email rate limit/i.test(message);
  const isRequest = code === 'over_request_rate_limit'
    || /security purposes|only request this|too many requests/i.test(message);
  if (!isEmail && !isRequest) return null;

  const match = message.match(/after\s+(\d+)\s+seconds?/i);
  const seconds = match ? Math.max(1, Number(match[1])) : 60;
  return { kind: isEmail ? 'email' : 'request', seconds };
}

export function authErrorMessage(error) {
  if (!error) return 'Не удалось выполнить действие. Попробуйте ещё раз.';
  if (isNetworkError(error)) {
    return 'Нет связи с сервером. Проверьте интернет и повторите попытку.';
  }
  const limit = getRateLimit(error);
  if (limit) {
    return limit.kind === 'email'
      ? `Supabase ограничил отправку писем. Повторите через ${limit.seconds} с. Если это повторяется, настройте SMTP или увеличьте лимит писем в Dashboard.`
      : `Слишком много попыток. Повторите через ${limit.seconds} с.`;
  }
  const message = String(error.message || '');
  if (/invalid login credentials/i.test(message)) return 'Неверный email или пароль.';
  if (/email not confirmed/i.test(message)) {
    return 'Email не подтверждён. Откройте письмо от Supabase или отправьте его повторно.';
  }
  if (/email exists|already registered|user already registered/i.test(message)) return 'Этот email уже зарегистрирован. Войдите.';
  if (/password should be at least/i.test(message)) return 'Пароль слишком короткий: минимум 8 символов.';
  if (/unable to validate email|invalid email/i.test(message)) return 'Похоже, это не email.';
  if (/signups not allowed/i.test(message)) return 'Регистрация закрыта в настройках проекта.';
  if (/provider is not enabled|unsupported provider/i.test(message)) {
    return 'Google-вход не включён в Supabase: Authentication → Providers → Google.';
  }
  if (/redirect|url not allowed|invalid.*url/i.test(message)) {
    return `Адрес приложения не разрешён в Supabase. Добавьте ${appRedirectUrl() || 'адрес приложения'} в Authentication → URL Configuration → Redirect URLs.`;
  }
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

function failResult(error) {
  const limit = getRateLimit(error);
  if (typeof console !== 'undefined') {
    console.warn('Supabase Auth:', error?.code || '', error?.message || error);
  }
  return {
    ok: false,
    error: authErrorMessage(error),
    network: isNetworkError(error),
    retryAfter: limit ? limit.seconds : 0,
  };
}

export async function signIn(email, password, remember) {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false, retryAfter: 0 };
  }
  setRememberPreference(Boolean(remember));
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return failResult(error);
  setSessionExpiry(Boolean(remember));
  return { ok: true, user: data.user };
}

// Google OAuth: браузер уходит на accounts.google.com и возвращается
// с сессией в адресе. Флажок «Запомнить меня» записываем до редиректа,
// чтобы клиент сохранил сессию в нужное хранилище.
export async function signInWithGoogle(remember) {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.', retryAfter: 0 };
  }

  // Если провайдер выключен в Dashboard, не уводим браузер на страницу
  // с сырым JSON от Supabase.
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabasePublishableKey },
    });
    if (response.ok) {
      const settings = await response.json();
      if (settings?.external && settings.external.google === false) {
        return {
          ok: false,
          error: 'Google-вход не включён в Supabase: Authentication → Providers → Google.',
          retryAfter: 0,
        };
      }
    }
  } catch {
    // Если проверка не удалась, пробуем обычный вход.
  }

  setRememberPreference(Boolean(remember));
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: appRedirectUrl(),
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) return failResult(error);
    return { ok: true, redirected: true };
  } catch (error) {
    return failResult(error);
  }
}

// Ошибку OAuth Supabase возвращает в адресе (?error=...). Показываем её
// человеческим языком и чистим адресную строку.
export function consumeOAuthError() {
  if (typeof window === 'undefined') return null;
  let hash;
  let search;
  try {
    hash = new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    search = new URLSearchParams(window.location.search);
  } catch {
    return null;
  }
  const code = hash.get('error') || search.get('error');
  if (!code) return null;
  const description = hash.get('error_description') || search.get('error_description') || '';
  let message = 'Не удалось войти через Google. Попробуйте ещё раз.';
  if (code === 'access_denied') {
    message = 'Вход через Google отменён. Можно войти по email или попробовать снова.';
  } else if (/provider is not enabled|unsupported provider/i.test(description)) {
    message = 'Google-вход не включён в Supabase: Authentication → Providers → Google.';
  } else if (description) {
    message = `Не удалось войти через Google: ${description}`;
  }
  try {
    window.history.replaceState(null, '', window.location.pathname);
  } catch {
    // Если history недоступен, просто оставляем адрес как есть.
  }
  return { code, message };
}

// После OAuth срока сессии ещё нет: ставим его по флажку «Запомнить меня».
export function ensureSessionExpiry() {
  for (const store of expiryStores()) {
    try {
      if (store.getItem(EXPIRY_KEY)) return;
    } catch {
      // Игнорируем недоступное хранилище.
    }
  }
  setSessionExpiry(isRememberEnabled());
}

export async function signUp(email, password, name) {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false, retryAfter: 0 };
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: name || '' },
      emailRedirectTo: appRedirectUrl(),
    },
  });
  if (error) return failResult(error);

  // При включённом подтверждении Supabase не раскрывает существующий email,
  // но возвращает пустой список identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      ok: false,
      error: 'Этот email уже зарегистрирован. Войдите или восстановите пароль.',
      retryAfter: 0,
    };
  }

  if (!data.session) {
    return {
      ok: true,
      needsConfirmation: true,
      notice: 'Аккаунт создан. Проверьте почту и перейдите по ссылке подтверждения. '
        + 'Письмо может идти до минуты; если его нет — проверьте папку «Спам».',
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
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.', retryAfter: 0 };
  }
  const redirectTo = appRedirectUrl();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) return failResult(error);
  return {
    ok: true,
    notice: 'Если такой email зарегистрирован, письмо со ссылкой отправлено. Проверьте папку «Спам».',
  };
}

export async function resendConfirmation(email) {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase не настроен: заполните .env.local.', retryAfter: 0 };
  }
  const redirectTo = appRedirectUrl();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: redirectTo },
  });
  if (error) return failResult(error);
  return { ok: true, notice: 'Письмо подтверждения отправлено повторно. Проверьте почту.' };
}

export async function updatePassword(password) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.' };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: authErrorMessage(error) };
  return { ok: true };
}

// Отображаемое имя хранится в profiles.display_name (RLS разрешает
// владельцу менять только свою строку). Если строки профиля ещё нет,
// имя дублируется в user_metadata — при следующем входе его прочитает
// loadProfile. Пустое имя и больше 40 символов не сохраняются.
export async function updateDisplayName(name) {
  const value = String(name || '').trim().replace(/\s+/g, ' ');
  if (!value) return { ok: false, error: 'Укажите имя.' };
  if (value.length > 40) return { ok: false, error: 'Имя длиннее 40 символов.' };
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.' };

  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getUser();
    const user = sessionData?.user;
    if (sessionError || !user) {
      return { ok: false, error: 'Сессия истекла. Войдите снова.' };
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({ display_name: value })
      .eq('id', user.id)
      .select('display_name')
      .maybeSingle();
    if (error) return { ok: false, error: authErrorMessage(error) };

    if (!data) {
      const { error: metaError } = await supabase.auth.updateUser({ data: { display_name: value } });
      if (metaError) return { ok: false, error: authErrorMessage(metaError) };
    }
    return { ok: true, name: value };
  } catch (error) {
    return { ok: false, error: authErrorMessage(error) };
  }
}

export async function restoreSession() {
  if (!supabase) return { session: null, expired: false, configured: false };

  try {
    const { data, error } = await supabase.auth.getSession();
    // Ссылка восстановления важнее ошибки чтения сессии: экран нового пароля
    // должен открыться даже если токен уже обработан клиентом.
    if (isRecoveryLink) {
      return { session: data?.session ?? null, expired: false, configured: true, recovery: true };
    }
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
  const meta = user?.user_metadata || {};
  const fallbackName = meta.display_name
    || meta.full_name
    || meta.name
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
