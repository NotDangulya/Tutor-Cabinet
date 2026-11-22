import {
  isMigrated,
  legacyBelongsTo,
  markMigrated,
  readCache,
  readLegacyState,
  writeCache,
} from './cache.js';
import { enqueue, queueSize, readQueue, shiftQueue } from './queue.js';
import * as api from './supabaseRepository.js';

export function isOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function afterMutation(result) {
  if (!result.ok) return result;
  const fresh = await api.fetchAll();
  if (fresh.ok) {
    writeCache(fresh.state);
    return { ok: true, state: fresh.state };
  }
  // Сервер сохранил, но снимок не получен (пропала сеть). Интерфейс
  // останется на локальном состоянии, данные уже на сервере.
  return { ok: true, state: null, stale: true };
}

function enqueueAndReport(kind, payload) {
  enqueue(kind, payload);
  return { ok: true, queued: true, network: true };
}

export async function loadAll({ userId, migrate = true } = {}) {
  const cached = readCache();
  if (isOffline()) return { ok: true, state: cached, offline: true };

  const result = await api.fetchAll();
  if (!result.ok) {
    return { ok: false, error: result.error, network: result.network, state: cached };
  }

  let state = result.state;

  if (migrate && userId && !isMigrated(userId)) {
    const empty = state.students.length === 0 && state.lessons.length === 0;
    if (empty) {
      const legacy = legacyBelongsTo(userId) ? readLegacyState() : null;
      if (legacy) {
        const imported = await api.importSnapshot(legacy);
        if (imported.ok) {
          const fresh = await api.fetchAll();
          if (fresh.ok) state = fresh.state;
          markMigrated(userId);
        } else if (!imported.network) {
          // Не блокируем вход: покажем ошибку миграции, данные останутся локально.
          return { ok: false, error: `Не удалось перенести старые данные: ${imported.error}`, state: cached };
        }
      } else {
        markMigrated(userId);
      }
    } else {
      markMigrated(userId);
    }
  }

  writeCache(state);
  return { ok: true, state };
}

export async function saveLessons(lessons) {
  if (isOffline()) return enqueueAndReport('saveLessons', lessons);
  const result = await api.saveLessonBatch(lessons);
  if (!result.ok && result.network) return enqueueAndReport('saveLessons', lessons);
  return afterMutation(result);
}

export async function deleteLesson(lessonId, seriesId = null) {
  if (isOffline()) return enqueueAndReport('deleteLesson', { id: lessonId, seriesId });
  const result = await api.deleteLessonRow(lessonId, seriesId);
  if (!result.ok && result.network) return enqueueAndReport('deleteLesson', { id: lessonId, seriesId });
  return afterMutation(result);
}

export async function updateLesson(lessonId, patch) {
  if (isOffline()) return enqueueAndReport('updateLesson', { id: lessonId, patch });
  const result = await api.updateLessonRow(lessonId, patch);
  if (!result.ok && result.network) return enqueueAndReport('updateLesson', { id: lessonId, patch });
  return afterMutation(result);
}

export async function saveStudent(student) {
  if (isOffline()) return enqueueAndReport('saveStudent', student);
  const result = await api.saveStudentRow(student);
  if (!result.ok && result.network) return enqueueAndReport('saveStudent', student);
  return afterMutation(result);
}

export async function deleteStudent(studentId) {
  if (isOffline()) return enqueueAndReport('deleteStudent', { id: studentId });
  const result = await api.deleteStudentRow(studentId);
  if (!result.ok && result.network) return enqueueAndReport('deleteStudent', { id: studentId });
  return afterMutation(result);
}

export async function saveSettings(settings) {
  if (isOffline()) return enqueueAndReport('saveSettings', settings);
  const result = await api.saveSettingsRow(settings);
  if (!result.ok && result.network) return enqueueAndReport('saveSettings', settings);
  return afterMutation(result);
}

export async function importAll(state) {
  if (isOffline()) {
    return { ok: false, error: 'Импорт недоступен без связи с сервером.' };
  }
  const result = await api.importSnapshot(state);
  return afterMutation(result);
}

function executeOp(op) {
  switch (op.kind) {
    case 'saveLessons':
      return api.saveLessonBatch(op.payload);
    case 'deleteLesson':
      return api.deleteLessonRow(op.payload.id, op.payload.seriesId || null);
    case 'updateLesson':
      return api.updateLessonRow(op.payload.id, op.payload.patch);
    case 'saveStudent':
      return api.saveStudentRow(op.payload);
    case 'deleteStudent':
      return api.deleteStudentRow(op.payload.id);
    case 'saveSettings':
      return api.saveSettingsRow(op.payload);
    default:
      return Promise.resolve({ ok: false, error: `Неизвестная операция: ${op.kind}`, network: false });
  }
}

export async function flushQueue() {
  let processed = 0;
  let lastError = '';
  if (isOffline()) return { ok: true, processed, remaining: queueSize(), error: lastError };

  for (;;) {
    const queue = readQueue();
    if (!queue.length) break;
    const op = queue[0];
    const result = await executeOp(op);
    if (!result.ok) {
      if (result.network) return { ok: true, processed, remaining: queue.length, error: lastError };
      console.warn('Операция из очереди отклонена сервером', op.kind, result.error);
      lastError = result.error;
      shiftQueue(op.id);
      processed += 1;
      continue;
    }
    shiftQueue(op.id);
    processed += 1;
  }

  if (processed) {
    const fresh = await api.fetchAll();
    if (fresh.ok) writeCache(fresh.state);
  }
  return { ok: true, processed, remaining: queueSize(), error: lastError };
}

export { queueSize };
