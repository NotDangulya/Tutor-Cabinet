import { supabase } from '../lib/supabaseClient.js';
import { authErrorMessage, isNetworkError } from '../lib/auth.js';

function fail(error) {
  return { ok: false, error: authErrorMessage(error), network: isNetworkError(error) };
}

function fromDbLesson(row, studentIds) {
  return {
    id: row.id,
    studentIds,
    date: row.date,
    start: Number(row.start_min),
    duration: Number(row.duration) || 60,
    topic: row.topic || '',
    homework: row.homework || '',
    answers: row.answers || '',
    comment: row.comment || '',
    format: row.format === 'online' || row.format === 'offline' ? row.format : '',
    link: row.link || '',
    attendance: row.attendance === 'moved' ? '' : (row.attendance || ''),
    paid: Boolean(row.paid),
    rescheduled: Boolean(row.rescheduled),
    repeatGroupId: row.repeat_group_id || null,
  };
}

function toDbLesson(lesson) {
  return {
    id: lesson.id,
    date: lesson.date,
    start: Number(lesson.start) || 0,
    duration: Number(lesson.duration) || 60,
    topic: lesson.topic || '',
    homework: lesson.homework || '',
    answers: lesson.answers || '',
    comment: String(lesson.comment || '').slice(0, 500),
    format: lesson.format === 'online' || lesson.format === 'offline' ? lesson.format : '',
    link: lesson.link || '',
    attendance: ['present', 'absent', 'cancelled'].includes(lesson.attendance) ? lesson.attendance : '',
    paid: Boolean(lesson.paid),
    rescheduled: Boolean(lesson.rescheduled),
    repeatGroupId: lesson.repeatGroupId || null,
    studentIds: lesson.studentIds || [],
  };
}

export async function fetchAll() {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };

  const [students, lessons, links, settings] = await Promise.all([
    supabase.from('students').select('id,name,parent_name,phone,messenger,grade,note'),
    supabase.from('lessons').select('id,date,start_min,duration,topic,homework,answers,comment,format,link,attendance,paid,rescheduled,repeat_group_id'),
    supabase.from('lesson_students').select('lesson_id,student_id'),
    supabase.from('settings').select('work_start,work_end').maybeSingle(),
  ]);

  const error = students.error || lessons.error || links.error || settings.error;
  if (error) return fail(error);

  const byLesson = new Map();
  for (const link of links.data || []) {
    if (!byLesson.has(link.lesson_id)) byLesson.set(link.lesson_id, []);
    byLesson.get(link.lesson_id).push(link.student_id);
  }

  const state = {
    students: (students.data || []).map((row) => ({
      id: row.id,
      name: row.name || '',
      parentName: row.parent_name || '',
      phone: row.phone || '',
      messenger: row.messenger || '',
      grade: row.grade || '',
      note: row.note || '',
    })),
    lessons: (lessons.data || []).map((row) => fromDbLesson(row, byLesson.get(row.id) || [])),
    settings: {
      workStart: Number(settings.data?.work_start ?? 480),
      workEnd: Number(settings.data?.work_end ?? 1380),
    },
  };

  return { ok: true, state };
}

export async function saveLessonBatch(lessons) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  const { error } = await supabase.rpc('save_lesson_batch', {
    p_lessons: lessons.map(toDbLesson),
  });
  if (error) return fail(error);
  return { ok: true };
}

export async function updateLessonRow(lessonId, patch) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  const dbPatch = {};
  if (patch.attendance !== undefined) dbPatch.attendance = patch.attendance || '';
  if (patch.paid !== undefined) dbPatch.paid = Boolean(patch.paid);
  if (patch.date !== undefined) dbPatch.date = patch.date;
  if (patch.start !== undefined) dbPatch.start_min = Number(patch.start);
  const { error } = await supabase.from('lessons').update(dbPatch).eq('id', lessonId);
  if (error) return fail(error);
  return { ok: true };
}

export async function deleteLessonRow(lessonId, seriesId = null) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  let query = supabase.from('lessons').delete();
  query = seriesId ? query.eq('repeat_group_id', seriesId) : query.eq('id', lessonId);
  const { error } = await query;
  if (error) return fail(error);
  return { ok: true };
}

export async function saveStudentRow(student) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  const { error } = await supabase.from('students').upsert({
    id: student.id,
    name: student.name,
    parent_name: student.parentName || '',
    phone: student.phone || '',
    messenger: student.messenger || '',
    grade: student.grade || '',
    note: student.note || '',
  });
  if (error) return fail(error);
  return { ok: true };
}

export async function deleteStudentRow(studentId) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  const { error } = await supabase.from('students').delete().eq('id', studentId);
  if (error) return fail(error);
  return { ok: true };
}

export async function saveSettingsRow(settings) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  const { error } = await supabase.from('settings').upsert({
    work_start: Number(settings.workStart),
    work_end: Number(settings.workEnd),
  });
  if (error) return fail(error);
  return { ok: true };
}

export async function importSnapshot(state) {
  if (!supabase) return { ok: false, error: 'Supabase не настроен: заполните .env.local.', network: false };
  const { error } = await supabase.rpc('import_snapshot', {
    payload: {
      version: 1,
      students: state.students,
      lessons: state.lessons,
      settings: state.settings,
    },
  });
  if (error) return fail(error);
  return { ok: true };
}
