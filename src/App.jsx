import { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import CalendarGrid from './components/CalendarGrid.jsx';
import LessonPanel from './components/LessonPanel.jsx';
import StudentPanel from './components/StudentPanel.jsx';
import StudentsView from './components/StudentsView.jsx';
import { Button } from './components/ui/button.jsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu.jsx';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './components/ui/alert-dialog.jsx';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog.jsx';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs.jsx';
import { Label } from './components/ui/label.jsx';
import { Input } from './components/ui/input.jsx';
import { Toaster } from './components/ui/sonner.jsx';
import { toast } from 'sonner';
import { addDays, addWeeks, formatDateHuman, minutesToTime, parseYmd, startOfWeek, ymd } from './lib/date.js';
import {
  clearDrafts,
  downloadJson,
  emptyState,
  loadDrafts,
  parseImport,
  saveDrafts,
  uid,
} from './lib/storage.js';
import { readCache, writeCache } from './data/cache.js';
import {
  deleteLesson as deleteLessonRemote,
  deleteStudent as deleteStudentRemote,
  flushQueue,
  importAll,
  loadAll,
  saveLessons,
  saveSettings as saveSettingsRemote,
  saveStudent as saveStudentRemote,
  updateLesson as updateLessonRemote,
} from './data/repository.js';
import {
  applyDeleteLesson,
  applyDeleteStudent,
  applyLessonPatch,
  applySaveLessons,
  applySaveStudent,
} from './data/operations.js';

const LESSON_FIELDS = ['studentIds', 'date', 'start', 'duration', 'topic', 'homework', 'answers', 'comment', 'format', 'link', 'attendance', 'paid'];
const STUDENT_FIELDS = ['name', 'parentName', 'phone', 'messenger', 'grade', 'note'];

function blankStudent() {
  return {
    id: uid(),
    name: '',
    parentName: '',
    phone: '',
    messenger: '',
    grade: '',
    note: '',
  };
}

function blankLesson(date, start) {
  return {
    id: uid(),
    studentIds: [],
    date,
    start,
    duration: 60,
    topic: '',
    homework: '',
    answers: '',
    comment: '',
    format: '',
    link: '',
    attendance: '',
    paid: false,
    repeatGroupId: null,
  };
}

function initialTab() {
  if (typeof window === 'undefined') return 'calendar';
  const requested = new URLSearchParams(window.location.search).get('tab');
  return ['calendar', 'students'].includes(requested) ? requested : 'calendar';
}

export default function App({ session, onLogout, onRename } = {}) {
  const [initialState] = useState(() => readCache());
  const [state, setState] = useState(() => initialState || emptyState());
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(initialTab);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [draft, setDraft] = useState(null);
  const [studentPanel, setStudentPanel] = useState(null);
  const [drafts, setDrafts] = useState(() => loadDrafts());
  const [focusLessonId, setFocusLessonId] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [rename, setRename] = useState(null);
  const fileRef = useRef(null);

  // Локальный кэш обновляется сразу: он же служит данными без сети.
  useEffect(() => {
    writeCache(state);
  }, [state]);

  // Загрузка с сервера, отправка очереди и обновление после возврата связи.
  useEffect(() => {
    let alive = true;

    async function boot() {
      setLoading(true);
      try {
        await flushQueue();
        const result = await loadAll({ userId: session?.id });
        if (!alive) return;
        if (result.state) setState(result.state);
        if (result.offline && !result.state) {
          toast('Нет связи с сервером: данные не загружены');
        }
        if (!result.ok && result.error) toast(result.error);
      } catch {
        if (alive) toast('Не удалось загрузить данные. Проверьте связь с сервером.');
      } finally {
        if (alive) setLoading(false);
      }
    }

    async function handleOnline() {
      try {
        const flushed = await flushQueue();
        const result = await loadAll({ userId: session?.id });
        if (!alive) return;
        if (result.state) setState(result.state);
        if (flushed.processed) toast('Связь вернулась: изменения отправлены');
        if (!result.ok && result.error) toast(result.error);
      } catch {
        // Повторим при следующем событии online или перезагрузке.
      }
    }

    boot();
    window.addEventListener('online', handleOnline);
    return () => {
      alive = false;
      window.removeEventListener('online', handleOnline);
    };
  }, [session?.id]);

  useEffect(() => {
    saveDrafts(drafts);
  }, [drafts]);

  // Подсветка карточки живёт только пока открыта карточка ученика.
  useEffect(() => {
    if (!studentPanel) setFocusLessonId(null);
  }, [studentPanel]);

  // Вкладка сохраняется в адресе.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (tab === 'calendar') url.searchParams.delete('tab');
    else url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url);
  }, [tab]);

  // Автосохранение открытого черновика занятия в массив.
  useEffect(() => {
    if (!draft || !isLessonDirty(draft)) return undefined;
    const timer = setTimeout(() => {
      upsertDraft({ type: 'lesson', mode: draft.mode, lesson: draft.lesson });
    }, 400);
    return () => clearTimeout(timer);
  }, [draft]);

  // Автосохранение открытого черновика ученика в массив.
  useEffect(() => {
    if (!studentPanel || !isStudentDirty(studentPanel)) return undefined;
    const timer = setTimeout(() => {
      upsertDraft({ type: 'student', mode: studentPanel.mode, student: studentPanel.student });
    }, 400);
    return () => clearTimeout(timer);
  }, [studentPanel]);

  // Если есть черновик занятия из другой недели — открываем её, чтобы черновик было видно.
  useEffect(() => {
    const first = drafts.find((item) => item.type === 'lesson');
    if (!first) return;
    const target = startOfWeek(parseYmd(first.lesson.date));
    setWeekStart((current) => (ymd(current) === ymd(target) ? current : target));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const studentsById = useMemo(() => {
    const map = {};
    for (const student of state.students) map[student.id] = student;
    return map;
  }, [state.students]);

  // Все черновики видны на сетке: и отложенные, и открытый.
  const previewLessons = useMemo(() => {
    let result = state.lessons;
    const apply = (entry, live) => {
      const lesson = entry.lesson;
      if (entry.mode === 'edit') {
        result = result.map((item) => (item.id === lesson.id
          ? { ...item, ...lesson, __preview: true, __draft: !live }
          : item));
      } else {
        result = [
          ...result.filter((item) => item.id !== lesson.id),
          { ...lesson, __ghost: true, __preview: true, __draft: !live },
        ];
      }
    };

    drafts.filter((item) => item.type === 'lesson').forEach((item) => apply(item, false));
    if (draft) apply({ mode: draft.mode, lesson: draft.lesson }, true);
    return result;
  }, [state.lessons, drafts, draft]);

  const seriesCount = useMemo(() => {
    if (!draft || draft.mode !== 'edit' || !draft.lesson.repeatGroupId) return 0;
    return state.lessons.filter((lesson) => lesson.repeatGroupId === draft.lesson.repeatGroupId).length;
  }, [draft, state.lessons]);

  function isLessonDirty(item) {
    const lesson = item.lesson;
    if (item.mode === 'new') {
      return Boolean(
        (lesson.topic || '').trim()
        || (lesson.homework || '').trim()
        || (lesson.answers || '').trim()
        || (lesson.comment || '').trim()
        || (lesson.link || '').trim()
        || lesson.format
        || (lesson.studentIds || []).length,
      );
    }
    const stored = state.lessons.find((entry) => entry.id === lesson.id);
    if (!stored) return true;
    return LESSON_FIELDS.some((field) => (
      JSON.stringify(stored[field] ?? null) !== JSON.stringify(lesson[field] ?? null)
    ));
  }

  function isStudentDirty(item) {
    const student = item.student;
    if (item.mode === 'new') {
      return STUDENT_FIELDS.some((field) => (student[field] || '').trim());
    }
    const stored = state.students.find((entry) => entry.id === student.id);
    if (!stored) return true;
    return STUDENT_FIELDS.some((field) => (stored[field] || '') !== (student[field] || ''));
  }

  function draftKey(entry) {
    return entry.type === 'lesson' ? entry.lesson.id : entry.student.id;
  }

  function upsertDraft(entry) {
    const key = draftKey(entry);
    setDrafts((prev) => {
      const index = prev.findIndex((item) => item.type === entry.type && draftKey(item) === key);
      const next = { ...entry, at: Date.now() };
      if (index === -1) return [...prev, next];
      return prev.map((item, i) => (i === index ? next : item));
    });
  }

  function removeDraft(type, id) {
    setDrafts((prev) => prev.filter((item) => !(item.type === type && draftKey(item) === id)));
  }

  function closeLessonPanel() {
    if (draft) {
      if (isLessonDirty(draft)) {
        upsertDraft({ type: 'lesson', mode: draft.mode, lesson: draft.lesson });
      } else {
        removeDraft('lesson', draft.lesson.id);
      }
    }
    setDraft(null);
  }

  function closeStudentPanel() {
    if (studentPanel) {
      if (isStudentDirty(studentPanel)) {
        upsertDraft({ type: 'student', mode: studentPanel.mode, student: studentPanel.student });
      } else {
        removeDraft('student', studentPanel.student.id);
      }
    }
    setStudentPanel(null);
  }

  function openNewLesson(date, start) {
    closeLessonPanel();
    closeStudentPanel();
    setFocusLessonId(null);
    setDraft({ mode: 'new', lesson: blankLesson(date, start) });
  }

  function openLesson(lesson) {
    const entry = drafts.find((item) => item.type === 'lesson' && item.lesson.id === lesson.id);
    if (entry) {
      closeLessonPanel();
      closeStudentPanel();
      setFocusLessonId(null);
      setDraft({ mode: entry.mode, lesson: entry.lesson });
      return;
    }
    if (lesson.__ghost) return;
    closeLessonPanel();
    closeStudentPanel();
    const clean = { ...lesson };
    delete clean.__preview;
    delete clean.__ghost;
    delete clean.__draft;
    setFocusLessonId(null);
    setDraft({ mode: 'edit', lesson: clean });
  }

  function openStudent(student) {
    const entry = drafts.find((item) => item.type === 'student' && item.student.id === student.id);
    closeLessonPanel();
    closeStudentPanel();
    setDraft(null);
    if (entry) {
      setStudentPanel({ mode: entry.mode, student: entry.student });
    } else {
      setStudentPanel({ mode: 'edit', student: { ...student } });
    }
  }

  function openDraftStudent(entry) {
    closeLessonPanel();
    closeStudentPanel();
    setDraft(null);
    setStudentPanel({ mode: entry.mode, student: entry.student });
  }

  function openNewStudent() {
    closeLessonPanel();
    closeStudentPanel();
    setDraft(null);
    setStudentPanel({ mode: 'new', student: blankStudent() });
  }

  function handleDeleteDraft(type, id) {
    removeDraft(type, id);
    if (type === 'lesson' && draft && draft.lesson.id === id) setDraft(null);
    if (type === 'student' && studentPanel && studentPanel.student.id === id) setStudentPanel(null);
    toast('Черновик удалён');
  }

  function focusLessonInCalendar(lesson) {
    setTab('calendar');
    setWeekStart(startOfWeek(parseYmd(lesson.date)));
    setFocusLessonId(lesson.id);
  }

  function planDates(lesson, repeatCount) {
    const dates = [lesson.date];
    for (let index = 1; index < repeatCount; index += 1) {
      dates.push(ymd(addDays(parseYmd(lesson.date), index * 7)));
    }
    return dates;
  }

  function findConflict(lesson, dates) {
    const others = state.lessons.filter((item) => item.id !== lesson.id);
    for (const date of dates) {
      const sameDay = others.filter((item) => item.date === date);
      for (const other of sameDay) {
        const overlaps = other.start < lesson.start + lesson.duration
          && lesson.start < other.start + other.duration;
        if (overlaps) return formatDateHuman(date);
      }
    }
    return null;
  }

  async function handleSaveLesson(lesson, repeatCount) {
    const studentIds = lesson.studentIds || [];
    if (!studentIds.length) return 'Выберите хотя бы одного ученика.';

    const dates = planDates(lesson, repeatCount);
    const conflictDate = findConflict(lesson, dates);
    if (conflictDate) return `На ${conflictDate} в это время уже есть занятие. Выберите другое время.`;

    const base = {
      ...lesson,
      studentIds,
      topic: String(lesson.topic || '').trim(),
      comment: String(lesson.comment || '').trim(),
      start: Number(lesson.start),
      duration: Number(lesson.duration),
      paid: Boolean(lesson.paid),
    };
    const groupId = base.repeatGroupId || (dates.length > 1 ? base.id : null);
    // Копии серии не наследуют тему, домашку, ответы, комментарий, посещение и оплату.
    const emptyCopy = { ...base, topic: '', homework: '', answers: '', comment: '', attendance: '', paid: false };
    // id копий детерминированы: повторная попытка после ошибки не создаёт дублей.
    const created = dates.map((date, index) => (index === 0
      ? { ...base, date, repeatGroupId: groupId }
      : { ...emptyCopy, id: `${base.id}~${index}`, date, repeatGroupId: groupId }));

    const result = await saveLessons(created);
    if (!result.ok) return result.error;

    if (result.state) setState(result.state);
    else setState((prev) => applySaveLessons(prev, created));

    removeDraft('lesson', lesson.id);
    setDraft(null);
    if (result.queued) {
      toast('Сохранено на устройстве — отправим при появлении связи');
    } else if (dates.length > 1) {
      toast(`Сохранено. Занятий в серии: ${dates.length}`);
    } else {
      toast('Занятие сохранено');
    }
    return null;
  }

  function handleDeleteLesson(lesson, allSeries) {
    const seriesSize = lesson.repeatGroupId
      ? state.lessons.filter((item) => item.repeatGroupId === lesson.repeatGroupId).length
      : 1;
    const wholeSeries = allSeries && seriesSize > 1;

    setConfirm({
      title: wholeSeries ? 'Удалить всю серию?' : 'Удалить занятие?',
      message: wholeSeries
        ? `Будут удалены все ${seriesSize} занятий этой серии.`
        : `Занятие «${lesson.topic || 'без темы'}» (${formatDateHuman(lesson.date)}) будет удалено.`,
      confirmLabel: 'Удалить',
      onConfirm: async () => {
        const seriesId = wholeSeries ? lesson.repeatGroupId : null;
        const result = await deleteLessonRemote(lesson.id, seriesId);
        if (!result.ok) {
          toast(`Не удалось удалить: ${result.error}`);
          return;
        }
        if (result.state) setState(result.state);
        else setState((prev) => applyDeleteLesson(prev, lesson.id, seriesId));
        removeDraft('lesson', lesson.id);
        setConfirm(null);
        setDraft(null);
        toast(result.queued ? 'Удалено на устройстве — отправим при связи' : 'Удалено');
      },
    });
  }

  function patchLessonLocally(lessonId, patch) {
    setState((prev) => applyLessonPatch(prev, lessonId, patch));
  }

  // Быстрые отметки: интерфейс реагирует сразу, сервер подтверждает.
  // При отказе возвращаем прежние значения и показываем ошибку.
  function commitLessonPatch(lesson, patch) {
    patchLessonLocally(lesson.id, patch);
    updateLessonRemote(lesson.id, patch).then((result) => {
      if (!result.ok) {
        patchLessonLocally(lesson.id, {
          attendance: lesson.attendance || '',
          paid: Boolean(lesson.paid),
          date: lesson.date,
          start: lesson.start,
        });
        toast(`Не сохранено: ${result.error}`);
      } else if (result.state) {
        setState(result.state);
      }
    });
  }

  function handleSetAttendance(lesson, value) {
    commitLessonPatch(lesson, { attendance: value });
  }

  function handleTogglePaid(lesson) {
    commitLessonPatch(lesson, { paid: !lesson.paid });
  }

  function handleMoveLesson(lessonId, date, start) {
    const openEntry = draft && draft.lesson.id === lessonId ? draft : null;
    const storedDraft = drafts.find((item) => item.type === 'lesson' && item.lesson.id === lessonId);
    const saved = state.lessons.find((item) => item.id === lessonId);
    const current = (openEntry && openEntry.lesson) || (storedDraft && storedDraft.lesson) || saved;
    if (!current) return;
    if (current.date === date && current.start === start) return;

    const conflict = state.lessons.some((item) => item.id !== lessonId
      && item.date === date
      && item.start < start + current.duration
      && start < item.start + item.duration);
    if (conflict) {
      toast(`На ${formatDateHuman(date)}, ${minutesToTime(start)} уже есть занятие`);
      return;
    }

    // Если занятие редактируется как черновик, двигаем черновик: до сохранения
    // сохранённая запись остаётся на месте.
    if (openEntry) {
      setDraft((prev) => (prev && prev.lesson.id === lessonId
        ? { ...prev, lesson: { ...prev.lesson, date, start } }
        : prev));
    }
    if (storedDraft) {
      setDrafts((prev) => prev.map((item) => (
        item.type === 'lesson' && item.lesson.id === lessonId
          ? { ...item, lesson: { ...item.lesson, date, start }, at: Date.now() }
          : item
      )));
    }
    if (!openEntry && !storedDraft && saved) {
      patchLessonLocally(lessonId, { date, start });
      updateLessonRemote(lessonId, { date, start }).then((result) => {
        if (!result.ok) {
          patchLessonLocally(lessonId, { date: saved.date, start: saved.start });
          toast(`Не сохранено: ${result.error}`);
          return;
        }
        if (result.state) setState(result.state);
        toast(`Перенесено на ${formatDateHuman(date)}, ${minutesToTime(start)}`);
      });
      return;
    }

    toast(`Перенесено на ${formatDateHuman(date)}, ${minutesToTime(start)}`);
  }

  async function handleSaveStudent(student) {
    if (!student.name.trim()) return 'Укажите имя ученика.';
    const clean = {
      ...student,
      name: student.name.trim(),
      parentName: (student.parentName || '').trim(),
      phone: (student.phone || '').trim(),
      messenger: (student.messenger || '').trim(),
      grade: (student.grade || '').trim(),
    };

    const result = await saveStudentRemote(clean);
    if (!result.ok) return result.error;

    if (result.state) setState(result.state);
    else setState((prev) => applySaveStudent(prev, clean));

    removeDraft('student', clean.id);
    setStudentPanel(null);
    toast(result.queued ? 'Сохранено на устройстве — отправим при связи' : 'Ученик сохранён');
    return null;
  }

  function handleDeleteStudent(student) {
    const related = state.lessons.filter((lesson) => (lesson.studentIds || []).includes(student.id));
    const shared = related.filter((lesson) => (lesson.studentIds || []).length > 1).length;
    const solo = related.length - shared;
    const details = related.length
      ? ` Занятий только с этим учеником: ${solo} — они будут удалены. В занятиях с несколькими учениками он будет убран.`
      : '';
    setConfirm({
      title: 'Удалить ученика?',
      message: `«${student.name}» будет удалён из справочника.${details}`,
      confirmLabel: 'Удалить',
      onConfirm: async () => {
        const result = await deleteStudentRemote(student.id);
        if (!result.ok) {
          toast(`Не удалось удалить: ${result.error}`);
          return;
        }
        if (result.state) setState(result.state);
        else setState((prev) => applyDeleteStudent(prev, student.id));
        setDrafts((prev) => prev
          .filter((item) => !(item.type === 'student' && item.student.id === student.id))
          .map((item) => {
            if (item.type !== 'lesson' || !(item.lesson.studentIds || []).includes(student.id)) return item;
            return { ...item, lesson: { ...item.lesson, studentIds: item.lesson.studentIds.filter((id) => id !== student.id) } };
          })
          .filter((item) => item.type !== 'lesson' || (item.lesson.studentIds || []).length > 0));
        setConfirm(null);
        setStudentPanel(null);
        setDraft(null);
        toast(related.length ? 'Ученик и его одиночные занятия удалены' : 'Ученик удалён');
      },
    });
    return null;
  }

  async function handleQuickAddStudent(data) {
    const student = {
      ...blankStudent(),
      name: data.name.trim(),
      parentName: (data.parentName || '').trim(),
      phone: (data.phone || '').trim(),
      grade: (data.grade || '').trim(),
    };
    const result = await saveStudentRemote(student);
    if (!result.ok) return { ok: false, error: result.error };
    if (result.state) setState(result.state);
    else setState((prev) => applySaveStudent(prev, student));
    return { ok: true, student };
  }

  function openRename() {
    const fallback = session?.email ? String(session.email).split('@')[0] : '';
    setRename({ name: (session?.name || fallback || '').trim(), saving: false, error: '' });
  }

  async function handleRenameSubmit(event) {
    if (event) event.preventDefault();
    if (!rename) return;
    if (typeof onRename !== 'function') {
      setRename((prev) => ({
        ...prev,
        saving: false,
        error: 'Смена имени недоступна: обновите страницу и попробуйте снова.',
      }));
      return;
    }
    const value = rename.name.trim().replace(/\s+/g, ' ');
    if (!value) {
      setRename((prev) => ({ ...prev, error: 'Укажите имя.' }));
      return;
    }
    if (value.length > 40) {
      setRename((prev) => ({ ...prev, error: 'Имя длиннее 40 символов.' }));
      return;
    }
    if (rename.saving) return;
    setRename((prev) => ({ ...prev, saving: true, error: '' }));
    try {
      const result = await onRename(value);
      if (!result || !result.ok) {
        setRename((prev) => ({
          ...prev,
          saving: false,
          error: (result && result.error) || 'Не удалось сохранить имя.',
        }));
        return;
      }
      setRename(null);
      toast('Имя обновлено');
    } catch {
      setRename((prev) => ({ ...prev, saving: false, error: 'Нет связи с сервером. Повторите попытку.' }));
    }
  }

  async function handleImportFile(event) {    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const data = parseImport(text);
      setConfirm({
        title: 'Заменить данные?',
        message: `В файле ${data.students.length} учеников и ${data.lessons.length} занятий. Текущие данные будут заменены.`,
        confirmLabel: 'Импортировать',
        onConfirm: async () => {
          const result = await importAll(data);
          if (!result.ok) {
            toast(`Импорт не выполнен: ${result.error}`);
            return;
          }
          setState(result.state || data);
          setDraft(null);
          setStudentPanel(null);
          setConfirm(null);
          setDrafts([]);
          clearDrafts();
          toast('Данные импортированы');
        },
      });
    } catch (error) {
      toast(`Не удалось прочитать файл: ${error.message}`);
    }
  }

  const panelStudent = studentPanel ? studentPanel.student : null;
  const panelStudentLessons = panelStudent && studentPanel.mode === 'edit'
    ? state.lessons
      .filter((lesson) => (lesson.studentIds || []).includes(panelStudent.id))
      .sort((a, b) => (a.date === b.date ? a.start - b.start : a.date < b.date ? -1 : 1))
    : [];

  if (loading && !initialState) {
    return (
      <div className="auth">
        <header className="auth-topbar">
          <div className="brand">Кабинет репетитора</div>
        </header>
        <main className="auth-main">
          <section className="auth-card">
            <div className="auth-head">
              <div>
                <h1 className="auth-title">Загрузка данных…</h1>
                <p className="auth-sub">Получаем кабинет из Supabase</p>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
      <header className="topbar">
        <div className="brand">Кабинет репетитора</div>
        <nav className="tabs">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="calendar" onClick={() => { closeStudentPanel(); }}>
                Календарь
              </TabsTrigger>
              <TabsTrigger value="students" onClick={() => { closeLessonPanel(); }}>
                Ученики
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </nav>
        <div className="spacer" />
        <Button variant="ghost" onClick={() => downloadJson(state)}>Экспорт</Button>
        <Button variant="ghost" onClick={() => fileRef.current && fileRef.current.click()}>Импорт</Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={handleImportFile}
        />
        {session && onLogout ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="account-trigger" aria-label="Меню аккаунта">
                <span className="account-name">{session.name}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[220px]">
              <DropdownMenuLabel>
                <div className="account-fullname">{session.name}</div>
                <div className="account-email">{session.email}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={openRename}>Изменить имя</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => setConfirm({
                  title: 'Выйти из аккаунта?',
                  message: 'Данные останутся в Supabase, а черновики — в этом браузере. Для следующего входа понадобится email и пароль.',
                  confirmLabel: 'Выйти',
                  onConfirm: async () => {
                    setConfirm(null);
                    await onLogout();
                  },
                })}
              >
                Выйти
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </header>

      <div className="workspace">
        <main className="main">
          {tab === 'calendar' ? (
            <CalendarGrid
              weekStart={weekStart}
              lessons={previewLessons}
              studentsById={studentsById}
              settings={state.settings}
              focusLessonId={focusLessonId}
              onChangeSettings={(settings) => {
                const previous = state.settings;
                setState((prev) => ({ ...prev, settings }));
                saveSettingsRemote(settings).then((result) => {
                  if (!result.ok) {
                    setState((prev) => ({ ...prev, settings: previous }));
                    toast(`Не сохранено: ${result.error}`);
                  } else if (result.state) {
                    setState(result.state);
                  }
                });
              }}
              onPrev={() => setWeekStart((value) => addWeeks(value, -1))}
              onNext={() => setWeekStart((value) => addWeeks(value, 1))}
              onToday={() => setWeekStart(startOfWeek(new Date()))}
              onOpenNew={openNewLesson}
              onOpenLesson={openLesson}
              onSetAttendance={handleSetAttendance}
              onTogglePaid={handleTogglePaid}
              onMoveLesson={handleMoveLesson}
              onDeleteDraft={handleDeleteDraft}
            />
          ) : tab === 'students' ? (
            <StudentsView
              students={state.students}
              lessons={state.lessons}
              draftStudents={drafts.filter((item) => item.type === 'student')}
              onOpenDraft={openDraftStudent}
              onOpenStudent={openStudent}
              onAddStudent={openNewStudent}
              onDeleteDraft={handleDeleteDraft}
            />
          ) : null}
        </main>

        {draft ? (
          <LessonPanel
            key={draft.lesson.id}
            mode={draft.mode}
            lesson={draft.lesson}
            students={state.students}
            settings={state.settings}
            seriesCount={seriesCount}
            onChange={(nextLesson) => setDraft((prev) => (prev ? { ...prev, lesson: nextLesson } : prev))}
            onClose={closeLessonPanel}
            onSave={handleSaveLesson}
            onDelete={handleDeleteLesson}
            onQuickAddStudent={handleQuickAddStudent}
          />
        ) : null}

        {studentPanel ? (
          <StudentPanel
            key={studentPanel.student.id}
            mode={studentPanel.mode}
            student={studentPanel.student}
            lessons={panelStudentLessons}
            onChange={(nextStudent) => setStudentPanel((prev) => (prev ? { ...prev, student: nextStudent } : prev))}
            onClose={closeStudentPanel}
            onSave={handleSaveStudent}
            onDelete={handleDeleteStudent}
            onOpenLesson={focusLessonInCalendar}
          />
        ) : null}
      </div>

      {confirm ? (
        <AlertDialog open onOpenChange={(open) => { if (!open) setConfirm(null); }}>
          <AlertDialogContent className="max-w-[420px]">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-lg font-semibold">{confirm.title}</AlertDialogTitle>
              <AlertDialogDescription className="text-sm text-muted-foreground">{confirm.message}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setConfirm(null)}>Отмена</AlertDialogCancel>
              <AlertDialogAction variant="danger" onClick={confirm.onConfirm}>{confirm.confirmLabel}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}

      <Dialog open={Boolean(rename)} onOpenChange={(open) => { if (!open) setRename(null); }}>
        <DialogContent className="max-w-[420px]">
          <form className="rename-form" onSubmit={handleRenameSubmit}>
            <DialogHeader>
              <DialogTitle>Имя в кабинете</DialogTitle>
              <DialogDescription>
                Показывается в шапке и меню аккаунта. Сохраняется в Supabase.
              </DialogDescription>
            </DialogHeader>
            <div className="field">
              <Label htmlFor="account-rename">Имя</Label>
              <Input
                id="account-rename"
                type="text"
                maxLength={40}
                autoFocus
                value={rename ? rename.name : ''}
                onChange={(event) => setRename((prev) => ({ ...prev, name: event.target.value, error: '' }))}
              />
              {rename && rename.error ? <div className="form-error">{rename.error}</div> : null}
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost" type="button">Отмена</Button>
              </DialogClose>
              <Button
                variant="primary"
                type="submit"
                disabled={!rename || rename.saving || !rename.name.trim()}
              >
                {rename && rename.saving ? 'Сохраняем…' : 'Сохранить'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Toaster theme="dark" position="bottom-center" />
      </div>
    </MotionConfig>
  );
}
