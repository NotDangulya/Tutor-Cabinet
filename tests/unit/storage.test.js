import { beforeEach, describe, expect, it } from 'vitest';
import {
  emptyState,
  loadDrafts,
  loadState,
  normalizeState,
  saveDraft,
  saveDrafts,
  saveState,
} from '../../src/lib/storage.js';

beforeEach(() => {
  localStorage.clear();
});

describe('нормализация состояния', () => {
  it('отбрасывает записи без id и заполняет пропуски', () => {
    const state = normalizeState({
      students: [{ id: 's1', name: 'Аня' }, { name: 'Без id' }],
      lessons: [
        { id: 'l1', studentIds: ['s1'], date: '2026-12-13', start: 600 },
        { id: 'l2', studentId: 's1', date: '2026-12-14', start: 600 },
      ],
    });

    expect(state.students).toHaveLength(1);
    expect(state.students[0]).toMatchObject({ id: 's1', name: 'Аня', phone: '' });
    expect(state.lessons).toHaveLength(2);
    expect(state.lessons[0]).toMatchObject({ duration: 60, topic: '', paid: false });
    expect(state.lessons[0].studentIds).toEqual(['s1']);
    // Старое поле studentId превращается в массив.
    expect(state.lessons[1].studentIds).toEqual(['s1']);
  });

  it('снимает устаревшую отметку «перенесено»', () => {
    const state = normalizeState({
      students: [],
      lessons: [{ id: 'l1', attendance: 'moved', date: '2026-12-13', start: 600 }],
    });
    expect(state.lessons[0].attendance).toBe('');
  });

  it('держит рабочие часы в допустимых границах', () => {
    expect(normalizeState({ students: [], lessons: [], settings: { workStart: -100, workEnd: 120 } }).settings)
      .toEqual({ workStart: 0, workEnd: 120 });
    expect(normalizeState({ students: [], lessons: [], settings: { workStart: 600, workEnd: 500 } }).settings)
      .toEqual({ workStart: 600, workEnd: 630 });
    expect(normalizeState({ students: [], lessons: [] }).settings).toEqual({ workStart: 480, workEnd: 1380 });
  });
});

describe('локальное состояние', () => {
  it('возвращает пустое состояние, если ничего не сохранено', () => {
    expect(loadState()).toEqual(emptyState());
  });

  it('читает то, что сохранил', () => {
    const state = {
      students: [{ id: 's1', name: 'Аня' }],
      lessons: [{ id: 'l1', studentIds: ['s1'], date: '2026-12-13', start: 600 }],
      settings: { workStart: 540, workEnd: 1260 },
    };
    saveState(state);
    const loaded = loadState();
    expect(loaded.students[0].name).toBe('Аня');
    expect(loaded.lessons[0].id).toBe('l1');
    expect(loaded.settings.workStart).toBe(540);
  });

  it('не падает на испорченных данных', () => {
    localStorage.setItem('tutor-calendar:v1', '{ это не json');
    expect(loadState()).toEqual(emptyState());
    localStorage.setItem('tutor-calendar:v1', '{"students": 5}');
    expect(loadState()).toEqual(emptyState());
  });
});

describe('черновики', () => {
  it('переносит старый одиночный черновик в массив', () => {
    localStorage.setItem('tutor-calendar:draft', JSON.stringify({
      type: 'lesson',
      mode: 'new',
      lesson: { id: 'l1', studentIds: [], date: '2026-12-13', start: 600, duration: 60 },
    }));

    const drafts = loadDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0].lesson.id).toBe('l1');
    expect(localStorage.getItem('tutor-calendar:draft')).toBeNull();
  });

  it('обновляет черновик занятия, а не добавляет копию', () => {
    saveDrafts([]);
    saveDraft({ type: 'lesson', mode: 'new', lesson: { id: 'l1', topic: 'первая' } });
    saveDraft({ type: 'lesson', mode: 'new', lesson: { id: 'l1', topic: 'вторая' } });

    const drafts = loadDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0].lesson.topic).toBe('вторая');
  });

  it('хранит черновики занятия и ученика раздельно', () => {
    saveDrafts([]);
    saveDraft({ type: 'lesson', mode: 'new', lesson: { id: 'l1' } });
    saveDraft({ type: 'student', mode: 'new', student: { id: 's1', name: 'Аня' } });
    expect(loadDrafts()).toHaveLength(2);
  });
});
