const DEMO_USER = Object.freeze({
  email: 'tutor@example.com',
  password: 'demo1234',
  name: 'Мария Иванова',
});

const SESSION_KEY = 'tutor-calendar:mock-session';
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
const TAB_SESSION_MS = 12 * 60 * 60 * 1000;

function readSession(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return { storage, data };
  } catch {
    try {
      storage.removeItem(SESSION_KEY);
    } catch {
      // Хранилище может быть недоступно — это не повод падать.
    }
    return null;
  }
}

function isValidSession(data) {
  return Boolean(
    data
    && data.mode === 'mock'
    && data.email === DEMO_USER.email
    && data.name === DEMO_USER.name
    && Number.isFinite(Number(data.expiresAt))
    && Number(data.expiresAt) > Date.now(),
  );
}

function makeSession(remember) {
  const now = Date.now();
  return {
    mode: 'mock',
    email: DEMO_USER.email,
    name: DEMO_USER.name,
    createdAt: now,
    expiresAt: now + (remember ? REMEMBER_MS : TAB_SESSION_MS),
  };
}

export function authenticate(email, password, remember = false) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (normalizedEmail !== DEMO_USER.email || String(password || '') !== DEMO_USER.password) {
    return { ok: false, error: 'invalid_credentials' };
  }
  return { ok: true, session: makeSession(Boolean(remember)) };
}

export function loadMockSession() {
  if (typeof window === 'undefined') return { session: null, expired: false };

  const candidates = [readSession(window.localStorage), readSession(window.sessionStorage)];
  let expired = false;

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (isValidSession(candidate.data)) {
      return { session: candidate.data, expired: false };
    }
    if (Number(candidate.data?.expiresAt) > 0 && Number(candidate.data.expiresAt) <= Date.now()) {
      expired = true;
    }
    try {
      candidate.storage.removeItem(SESSION_KEY);
    } catch {
      // Ничего не делаем: сессия всё равно недействительна.
    }
  }

  return { session: null, expired };
}

export function saveMockSession(session, remember = false) {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
    const storage = remember ? window.localStorage : window.sessionStorage;
    storage.setItem(SESSION_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function clearMockSession() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ничего не делаем: возможно, хранилище уже недоступно.
  }
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ничего не делаем.
  }
}

export { DEMO_USER, SESSION_KEY };
