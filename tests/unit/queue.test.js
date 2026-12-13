import { beforeEach, describe, expect, it } from 'vitest';
import { clearQueue, enqueue, queueSize, readQueue, shiftQueue } from '../../src/data/queue.js';

beforeEach(() => {
  localStorage.clear();
});

describe('очередь офлайн-операций', () => {
  it('добавляет операцию с идентификатором и временем', () => {
    const op = enqueue('saveLessons', [{ id: 'l1' }]);
    expect(op.kind).toBe('saveLessons');
    expect(op.id).toMatch(/^op-/);
    expect(typeof op.at).toBe('number');
    expect(queueSize()).toBe(1);
  });

  it('сохраняет порядок добавления', () => {
    enqueue('saveLessons', [{ id: 'l1' }]);
    enqueue('saveStudent', { id: 's1' });
    enqueue('deleteLesson', { id: 'l2' });
    expect(readQueue().map((op) => op.kind)).toEqual(['saveLessons', 'saveStudent', 'deleteLesson']);
  });

  it('удаляет операцию по id, не трогая остальные', () => {
    const first = enqueue('saveLessons', [{ id: 'l1' }]);
    const second = enqueue('saveStudent', { id: 's1' });

    shiftQueue(first.id);

    const rest = readQueue();
    expect(rest).toHaveLength(1);
    expect(rest[0].id).toBe(second.id);
  });

  it('игнорирует мусор в хранилище', () => {
    localStorage.setItem('tutor-calendar:queue', 'не json');
    expect(readQueue()).toEqual([]);

    localStorage.setItem('tutor-calendar:queue', JSON.stringify([{ kind: 'saveLessons' }, { id: 'x' }, null]));
    expect(readQueue()).toEqual([]);
  });

  it('очищается полностью', () => {
    enqueue('saveLessons', []);
    clearQueue();
    expect(queueSize()).toBe(0);
    expect(localStorage.getItem('tutor-calendar:queue')).toBeNull();
  });
});
