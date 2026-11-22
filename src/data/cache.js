import { normalizeState } from '../lib/storage.js';

const CACHE_KEY = 'tutor-calendar:cache';
const LEGACY_KEY = 'tutor-calendar:v1';
const OWNER_KEY = 'tutor-calendar:owner';
const LEGACY_OWNER_KEY = 'tutor-calendar:legacy-owner';
const MIGRATED_PREFIX = 'tutor-calendar:migrated:';
const DRAFTS_KEY = 'tutor-calendar:drafts';
const LEGACY_DRAFT_KEY = 'tutor-calendar:draft';

function parseState(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.lessons)) return null;
    return normalizeState(parsed);
  } catch {
    return null;
  }
}

// Последний успешный снимок данных: показывается сразу при запуске
// и переживает отсутствие сети.
export function readCache() {
  try {
    return parseState(localStorage.getItem(CACHE_KEY));
  } catch {
    return null;
  }
}

export function writeCache(state) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      version: 1,
      students: state.students,
      lessons: state.lessons,
      settings: state.settings,
    }));
  } catch (error) {
    console.error('Не удалось записать кэш данных', error);
  }
}

export function clearCache() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Хранилище недоступно — очищать нечего.
  }
}

// Данные старой локальной версии. Не удаляются: это резервная копия.
export function readLegacyState() {
  try {
    const state = parseState(localStorage.getItem(LEGACY_KEY));
    if (!state) return null;
    if (!state.students.length && !state.lessons.length) return null;
    return state;
  } catch {
    return null;
  }
}

export function prepareBrowserForUser(userId) {
  let owner = null;
  try {
    owner = localStorage.getItem(OWNER_KEY);
  } catch {
    owner = null;
  }

  const sameUser = !owner || owner === userId;
  if (!sameUser) {
    // Другой аккаунт на этом браузере: чужие данные и очередь не показываем.
    clearCache();
    clearQueue();
    try {
      localStorage.removeItem(DRAFTS_KEY);
      localStorage.removeItem(LEGACY_DRAFT_KEY);
    } catch {
      // Ничего не делаем: хранилище недоступно.
    }
  }

  try {
    localStorage.setItem(OWNER_KEY, userId);
    // Старые локальные данные принадлежат первому аккаунту этого браузера:
    // второму аккаунту их переносить нельзя.
    if (!localStorage.getItem(LEGACY_OWNER_KEY)) {
      localStorage.setItem(LEGACY_OWNER_KEY, userId);
    }
  } catch {
    // Без отметки владельца миграция просто не сработает.
  }
  return sameUser;
}

export function legacyBelongsTo(userId) {
  if (!userId) return false;
  try {
    const owner = localStorage.getItem(LEGACY_OWNER_KEY);
    return !owner || owner === userId;
  } catch {
    return false;
  }
}

export function isMigrated(userId) {
  if (!userId) return true;
  try {
    return localStorage.getItem(MIGRATED_PREFIX + userId) === '1';
  } catch {
    return true;
  }
}

export function markMigrated(userId) {
  if (!userId) return;
  try {
    localStorage.setItem(MIGRATED_PREFIX + userId, '1');
  } catch {
    // Флаг не критичен: повторная миграция не сработает, если данные уже есть.
  }
}

// Импорт нужен репозиторию, а queue — этому модулю, поэтому импорт ленивый.
function clearQueue() {
  try {
    localStorage.removeItem('tutor-calendar:queue');
  } catch {
    // Хранилище недоступно.
  }
}
