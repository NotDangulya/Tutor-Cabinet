// Чистые операции над снимком состояния.
// Используются для мгновенного отклика интерфейса и для работы без сети;
// сервер применяет те же правила (миграция 0002, триггеры 0001).

export function applySaveLessons(state, lessons) {
  const byId = new Map(state.lessons.map((lesson) => [lesson.id, lesson]));
  for (const lesson of lessons) byId.set(lesson.id, lesson);
  return { ...state, lessons: [...byId.values()] };
}

export function applyLessonPatch(state, lessonId, patch) {
  return {
    ...state,
    lessons: state.lessons.map((lesson) => (
      lesson.id === lessonId ? { ...lesson, ...patch } : lesson
    )),
  };
}

export function applyDeleteLesson(state, lessonId, seriesId = null) {
  return {
    ...state,
    lessons: state.lessons.filter((lesson) => (
      seriesId ? lesson.repeatGroupId !== seriesId : lesson.id !== lessonId
    )),
  };
}

export function applySaveStudent(state, student) {
  const exists = state.students.some((item) => item.id === student.id);
  return {
    ...state,
    students: exists
      ? state.students.map((item) => (item.id === student.id ? student : item))
      : [...state.students, student],
  };
}

export function applyDeleteStudent(state, studentId) {
  return {
    ...state,
    students: state.students.filter((item) => item.id !== studentId),
    lessons: state.lessons
      .filter((lesson) => {
        const ids = lesson.studentIds || [];
        return !(ids.length === 1 && ids.includes(studentId));
      })
      .map((lesson) => {
        const ids = lesson.studentIds || [];
        if (ids.length > 1 && ids.includes(studentId)) {
          return { ...lesson, studentIds: ids.filter((id) => id !== studentId) };
        }
        return lesson;
      }),
  };
}

export function applySettings(state, settings) {
  return { ...state, settings };
}
