import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatWeekRange,
  lessonEnd,
  lessonHasStarted,
  minutesToTime,
  parseYmd,
  startOfWeek,
  ymd,
} from '../../src/lib/date.js';

describe('даты недели', () => {
  it('переводит дату в строку и обратно', () => {
    const date = new Date(2026, 11, 13);
    expect(ymd(date)).toBe('2026-12-13');
    expect(ymd(parseYmd('2026-12-13'))).toBe('2026-12-13');
  });

  it('начинает неделю с понедельника', () => {
    expect(ymd(startOfWeek(new Date(2026, 11, 13)))).toBe('2026-12-07');
    expect(ymd(startOfWeek(new Date(2026, 11, 7)))).toBe('2026-12-07');
    expect(ymd(startOfWeek(new Date(2026, 11, 14)))).toBe('2026-12-14');
  });

  it('прибавляет дни через границу месяца', () => {
    expect(ymd(addDays(new Date(2026, 0, 31), 1))).toBe('2026-02-01');
    expect(ymd(addDays(new Date(2026, 2, 1), -1))).toBe('2026-02-28');
  });

  it('пишет диапазон недели по-русски', () => {
    expect(formatWeekRange(new Date(2026, 11, 7))).toContain('7–13 декабря');
  });
});

describe('время занятия', () => {
  it('переводит минуты в ЧЧ:ММ и не уходит в минус', () => {
    expect(minutesToTime(0)).toBe('00:00');
    expect(minutesToTime(585)).toBe('09:45');
    expect(minutesToTime(-30)).toBe('00:00');
    expect(minutesToTime(24 * 60)).toBe('24:00');
  });

  it('считает конец занятия', () => {
    expect(lessonEnd({ start: 600, duration: 90 })).toBe(690);
  });
});

describe('признак прошедшего занятия', () => {
  const now = new Date(2026, 11, 13, 15, 0);

  it('вчерашнее занятие уже началось', () => {
    expect(lessonHasStarted({ date: '2026-12-12', start: 600 }, now)).toBe(true);
  });

  it('завтрашнее занятие ещё не началось', () => {
    expect(lessonHasStarted({ date: '2026-12-14', start: 600 }, now)).toBe(false);
  });

  it('сегодняшнее занятие сравнивается по времени', () => {
    expect(lessonHasStarted({ date: '2026-12-13', start: 600 }, now)).toBe(true);
    expect(lessonHasStarted({ date: '2026-12-13', start: 900 }, now)).toBe(true);
    expect(lessonHasStarted({ date: '2026-12-13', start: 901 }, now)).toBe(false);
  });
});
