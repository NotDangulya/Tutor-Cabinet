import { DEFAULT_SETTINGS } from './date.js';

const KEY = 'tutor-calendar:v1';

export function uid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function emptyState() {
  return { students: [], lessons: [], settings: { ...DEFAULT_SETTINGS } };
}

function normalizeStudent(raw) {
  return {
    id: raw.id,
    name: String(raw.name || ''),
    parentName: String(raw.parentName || ''),
    phone: String(raw.phone || ''),
    messenger: String(raw.messenger || ''),
    grade: String(raw.grade || ''),
    note: String(raw.note || ''),
  };
}

function normalizeIds(raw) {
  if (Array.isArray(raw.studentIds)) {
    return raw.studentIds.filter(Boolean).map(String);
  }
  if (raw.studentId) {
    return [String(raw.studentId)];
  }
  return [];
}

function normalizeLesson(raw) {
  return {
    id: raw.id,
    studentIds: normalizeIds(raw),
    date: String(raw.date || ''),
    start: Number(raw.start) || 0,
    duration: Number(raw.duration) || 60,
    topic: String(raw.topic || ''),
    homework: String(raw.homework || ''),
    answers: String(raw.answers || ''),
    comment: String(raw.comment || ''),
    attendance: raw.attendance === 'moved' ? '' : (raw.attendance || ''),
    format: raw.format === 'online' || raw.format === 'offline' ? raw.format : '',
    link: String(raw.link || ''),
    rescheduled: Boolean(raw.rescheduled),
    paid: Boolean(raw.paid),
    repeatGroupId: raw.repeatGroupId || null,
  };
}

function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const start = Number(source.workStart);
  const end = Number(source.workEnd);
  const workStart = Number.isFinite(start) ? Math.min(Math.max(0, start), 23 * 60) : DEFAULT_SETTINGS.workStart;
  const workEnd = Number.isFinite(end) ? Math.min(Math.max(workStart + 30, end), 24 * 60) : DEFAULT_SETTINGS.workEnd;
  return { workStart, workEnd };
}

export function normalizeState(raw) {
  return {
    students: raw.students.filter((item) => item && item.id).map(normalizeStudent),
    lessons: raw.lessons.filter((item) => item && item.id).map(normalizeLesson),
    settings: normalizeSettings(raw.settings),
  };
}

export function loadState() {
  try {
    const stored = localStorage.getItem(KEY);
    if (!stored) return emptyState();
    const parsed = JSON.parse(stored);
    if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.lessons)) {
      return emptyState();
    }
    return normalizeState(parsed);
  } catch (error) {
    console.error('Не удалось прочитать сохранённые данные', error);
    return emptyState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      version: 1,
      students: state.students,
      lessons: state.lessons,
      settings: state.settings,
    }));
  } catch (error) {
    console.error('Не удалось сохранить данные', error);
  }
}

export function serializeState(state) {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    students: state.students,
    lessons: state.lessons,
    settings: state.settings,
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadJson(state) {
  const blob = new Blob([serializeState(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `tutor-calendar-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function parseImport(text) {
  const parsed = JSON.parse(text);
  if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.lessons)) {
    throw new Error('в файле нет списков учеников и занятий');
  }
  return normalizeState(parsed);
}

const DRAFT_KEY = 'tutor-calendar:draft';
const DRAFTS_KEY = 'tutor-calendar:drafts';

function normalizeDraft(raw) {
  if (!raw || !raw.type || !raw.mode) return null;
  const at = Number(raw.at) || Date.now();
  if (raw.type === 'lesson' && raw.lesson && raw.lesson.id) {
    return {
      type: 'lesson',
      mode: raw.mode === 'edit' ? 'edit' : 'new',
      lesson: normalizeLesson(raw.lesson),
      at,
    };
  }
  if (raw.type === 'student' && raw.student && raw.student.id) {
    return {
      type: 'student',
      mode: raw.mode === 'edit' ? 'edit' : 'new',
      student: normalizeStudent(raw.student),
      at,
    };
  }
  return null;
}

export function loadDrafts() {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(normalizeDraft).filter(Boolean);
      }
    }
    // Совместимость: старый одиночный черновик превращается в массив.
    const legacy = localStorage.getItem(DRAFT_KEY);
    if (legacy) {
      const one = normalizeDraft(JSON.parse(legacy));
      if (one) {
        saveDrafts([one]);
        localStorage.removeItem(DRAFT_KEY);
        return [one];
      }
    }
    return [];
  } catch (error) {
    console.error('Не удалось прочитать черновики', error);
    return [];
  }
}

export function saveDrafts(drafts) {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch (error) {
    console.error('Не удалось сохранить черновики', error);
  }
}

export function clearDrafts() {
  try {
    localStorage.removeItem(DRAFTS_KEY);
    localStorage.removeItem(DRAFT_KEY);
  } catch (error) {
    console.error('Не удалось очистить черновики', error);
  }
}

// Совместимость с прежним API: один черновик = первый элемент массива.
export function saveDraft(draft) {
  const drafts = loadDrafts();
  const id = draft.type === 'lesson' ? draft.lesson && draft.lesson.id : draft.student && draft.student.id;
  const index = drafts.findIndex((item) => {
    const itemId = item.type === 'lesson' ? item.lesson.id : item.student.id;
    return item.type === draft.type && itemId === id;
  });
  const next = index === -1 ? [...drafts, { ...draft, at: Date.now() }] : drafts.map((item, i) => (i === index ? { ...draft, at: Date.now() } : item));
  saveDrafts(next);
}

export function loadDraft() {
  return loadDrafts()[0] || null;
}

export function clearDraft() {
  clearDrafts();
}
