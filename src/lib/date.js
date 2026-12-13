export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

export const DAY_START = 8 * 60;
export const DAY_END = 23 * 60;
export const SLOT_STEP = 30;

// Минимальный диапазон, который всегда виден на сетке.
export const GRID_MIN_START = 7 * 60;
export const GRID_MIN_END = 23 * 60;

export const DEFAULT_SETTINGS = { workStart: DAY_START, workEnd: DAY_END };

const pad = (value) => String(value).padStart(2, '0');

export function ymd(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseYmd(value) {
  const [year, month, day] = String(value).split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function startOfWeek(date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const shift = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - shift);
  return result;
}

export function addDays(date, amount) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + amount);
  return result;
}

export function addWeeks(date, amount) {
  return addDays(date, amount * 7);
}

export function todayYmd() {
  return ymd(new Date());
}

export function formatWeekRange(start) {
  const end = addDays(start, 6);
  const startMonth = MONTHS_GEN[start.getMonth()];
  const endMonth = MONTHS_GEN[end.getMonth()];
  const body = start.getMonth() === end.getMonth()
    ? `${start.getDate()}–${end.getDate()} ${endMonth}`
    : `${start.getDate()} ${startMonth} – ${end.getDate()} ${endMonth}`;
  return start.getFullYear() === new Date().getFullYear()
    ? body
    : `${body} ${start.getFullYear()}`;
}

export function formatDateHuman(value) {
  const date = typeof value === 'string' ? parseYmd(value) : value;
  return `${WEEKDAYS[(date.getDay() + 6) % 7].toLowerCase()}, ${date.getDate()} ${MONTHS_GEN[date.getMonth()]}`;
}

export function minutesToTime(minutes) {
  const safe = Math.max(0, Math.round(Number(minutes) || 0));
  return `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`;
}

export function lessonEnd(lesson) {
  return Number(lesson.start) + Number(lesson.duration);
}

// Занятие считается прошедшим, если оно уже началось.
// Будущие занятия не образуют долг у ученика.
export function lessonHasStarted(lesson, now = new Date()) {
  const date = String(lesson.date || '');
  const today = ymd(now);
  if (date < today) return true;
  if (date > today) return false;
  return Number(lesson.start) <= now.getHours() * 60 + now.getMinutes();
}
