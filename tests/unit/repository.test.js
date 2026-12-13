import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/data/supabaseRepository.js', () => ({
  fetchAll: vi.fn(),
  saveLessonBatch: vi.fn(),
  saveStudentRow: vi.fn(),
  saveSettingsRow: vi.fn(),
  deleteLessonRow: vi.fn(),
  deleteStudentRow: vi.fn(),
  updateLessonRow: vi.fn(),
  importSnapshot: vi.fn(),
}));

import * as api from '../../src/data/supabaseRepository.js';
import { enqueue, queueSize, readQueue } from '../../src/data/queue.js';
import {
  deleteLesson,
  flushQueue,
  loadAll,
  saveLessons,
  saveStudent,
} from '../../src/data/repository.js';

function setOnline(value) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
}

const serverState = {
  students: [{ id: 's1', name: 'Аня', parentName: '', phone: '', messenger: '', grade: '', note: '' }],
  lessons: [],
  settings: { workStart: 480, workEnd: 1380 },
};

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
  vi.clearAllMocks();
  api.fetchAll.mockResolvedValue({ ok: true, state: serverState });
});

describe('сохранение занятия', () => {
  it('без сети складывает операцию в очередь', async () => {
    setOnline(false);

    const result = await saveLessons([{ id: 'l1' }]);

    expect(result).toMatchObject({ ok: true, queued: true });
    expect(api.saveLessonBatch).not.toHaveBeenCalled();
    expect(readQueue()[0]).toMatchObject({ kind: 'saveLessons', payload: [{ id: 'l1' }] });
  });

  it('при сетевой ошибке тоже ставит в очередь', async () => {
    api.saveLessonBatch.mockResolvedValue({ ok: false, network: true, error: 'Нет связи' });

    const result = await saveLessons([{ id: 'l1' }]);

    expect(result.queued).toBe(true);
    expect(queueSize()).toBe(1);
  });

  it('ошибку сервера возвращает, но в очередь не ставит', async () => {
    api.saveLessonBatch.mockResolvedValue({ ok: false, network: false, error: 'RLS отклонил запись' });

    const result = await saveLessons([{ id: 'l1' }]);

    expect(result).toMatchObject({ ok: false, error: 'RLS отклонил запись' });
    expect(queueSize()).toBe(0);
  });

  it('после успешного сохранения обновляет кэш снимком сервера', async () => {
    api.saveLessonBatch.mockResolvedValue({ ok: true });

    const result = await saveLessons([{ id: 'l1' }]);

    expect(result.ok).toBe(true);
    expect(result.state.students[0].name).toBe('Аня');
    expect(JSON.parse(localStorage.getItem('tutor-calendar:cache')).students[0].name).toBe('Аня');
  });

  it('обновляет кэш, даже когда на сервере ещё пусто', async () => {
    api.saveStudentRow.mockResolvedValue({ ok: true });
    api.fetchAll.mockResolvedValue({
      ok: true,
      state: { students: [], lessons: [], settings: { workStart: 480, workEnd: 1380 } },
    });

    const result = await saveStudent({ id: 's2', name: 'Ира' });

    expect(result.state.students).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem('tutor-calendar:cache')).students).toEqual([]);
  });
});

describe('очередь при появлении связи', () => {
  it('отправляет операции по порядку и очищает очередь', async () => {
    enqueue('saveStudent', { id: 's1', name: 'Аня' });
    enqueue('deleteLesson', { id: 'l1', seriesId: null });
    api.saveStudentRow.mockResolvedValue({ ok: true });
    api.deleteLessonRow.mockResolvedValue({ ok: true });

    const result = await flushQueue();

    expect(result).toMatchObject({ ok: true, processed: 2, remaining: 0 });
    expect(api.saveStudentRow).toHaveBeenCalledTimes(1);
    expect(api.deleteLessonRow).toHaveBeenCalledWith('l1', null);
    expect(queueSize()).toBe(0);
  });

  it('останавливается на сетевой ошибке и оставляет остаток', async () => {
    enqueue('saveStudent', { id: 's1', name: 'Аня' });
    enqueue('deleteLesson', { id: 'l1' });
    api.saveStudentRow.mockResolvedValue({ ok: false, network: true, error: 'Нет связи' });

    const result = await flushQueue();

    expect(result).toMatchObject({ processed: 0, remaining: 2 });
    expect(api.deleteLessonRow).not.toHaveBeenCalled();
    expect(queueSize()).toBe(2);
  });

  it('выбрасывает операцию, которую сервер отверг по правилам', async () => {
    enqueue('saveStudent', { id: 's1' });
    enqueue('deleteLesson', { id: 'l1' });
    api.saveStudentRow.mockResolvedValue({ ok: false, network: false, error: 'RLS отклонил запись' });
    api.deleteLessonRow.mockResolvedValue({ ok: true });

    const result = await flushQueue();

    expect(result.processed).toBe(2);
    expect(result.remaining).toBe(0);
    expect(result.error).toContain('RLS');
  });

  it('без сети ничего не отправляет', async () => {
    enqueue('saveStudent', { id: 's1' });
    setOnline(false);

    const result = await flushQueue();

    expect(result).toMatchObject({ processed: 0, remaining: 1 });
    expect(api.saveStudentRow).not.toHaveBeenCalled();
  });

  it('удаление занятия уходит одной операцией', async () => {
    api.deleteLessonRow.mockResolvedValue({ ok: true });

    const result = await deleteLesson('l1', 'g1');

    expect(result.ok).toBe(true);
    expect(api.deleteLessonRow).toHaveBeenCalledWith('l1', 'g1');
  });
});

describe('загрузка кабинета', () => {
  it('без сети отдаёт кэш', async () => {
    localStorage.setItem('tutor-calendar:cache', JSON.stringify({
      version: 1,
      students: [{ id: 's1', name: 'Из кэша' }],
      lessons: [],
      settings: { workStart: 480, workEnd: 1380 },
    }));
    setOnline(false);

    const result = await loadAll({ userId: 'u1' });

    expect(result).toMatchObject({ ok: true, offline: true });
    expect(result.state.students[0].name).toBe('Из кэша');
    expect(api.fetchAll).not.toHaveBeenCalled();
  });

  it('при ошибке сервера возвращает ошибку и кэш', async () => {
    api.fetchAll.mockResolvedValue({ ok: false, network: false, error: 'Таблица не найдена' });

    const result = await loadAll({ userId: 'u1' });

    expect(result).toMatchObject({ ok: false, error: 'Таблица не найдена' });
  });

  it('при успехе пишет снимок в кэш', async () => {
    const result = await loadAll({ userId: 'u1' });

    expect(result.ok).toBe(true);
    expect(JSON.parse(localStorage.getItem('tutor-calendar:cache')).students).toHaveLength(1);
  });
});
