import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table.jsx';
import { Badge } from './ui/badge.jsx';
import { Button } from './ui/button.jsx';
import { lessonHasStarted } from '../lib/date.js';
import { useNow } from '../lib/useNow.js';

const MotionTableRow = motion.create(TableRow);

export default function StudentsView({
  students,
  lessons,
  draftStudents = [],
  onOpenStudent,
  onAddStudent,
  onOpenDraft,
  onDeleteDraft,
}) {
  const now = useNow();
  const editDrafts = new Map(
    draftStudents
      .filter((item) => item.mode === 'edit')
      .map((item) => [item.student.id, item]),
  );
  const newDrafts = draftStudents.filter((item) => item.mode === 'new');

  function deleteDraft(entry) {
    onDeleteDraft('student', entry.student.id);
  }

  function draftDeleteButton(entry) {
    return (
      <Button
        variant="destructive"
        size="xs"
        className="draft-delete-row"
        title="Удалить черновик без сохранения"
        aria-label="Удалить черновик"
        onClick={(event) => {
          event.stopPropagation();
          deleteDraft(entry);
        }}
      >
        <X aria-hidden="true" />
        Удалить
      </Button>
    );
  }

  function renderRow({ key, view, isDraft, entry, own, unpaid }) {
    const contact = view.phone || view.messenger || '—';
    return (
      <MotionTableRow
        key={key}
        className={isDraft ? 'draft-row' : ''}
        onClick={() => (entry ? onOpenDraft(entry) : onOpenStudent(view))}
        title={isDraft ? 'Продолжить настройку черновика' : undefined}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14, ease: 'easeOut' }}
      >
        <TableCell className="strong">
          {view.name || 'Без имени'}
          {isDraft ? (
            <>
              <Badge variant="outline" className="chip draft">черновик</Badge>
              {draftDeleteButton(entry)}
            </>
          ) : null}
        </TableCell>
        <TableCell>{view.grade || '—'}</TableCell>
        <TableCell>{view.parentName || '—'}</TableCell>
        <TableCell>{contact}</TableCell>
        <TableCell className="num">{own.length}</TableCell>
        <TableCell className="num">
          {unpaid ? (
            <Badge
              variant="destructive"
              className="chip debt"
              title="Долг по прошедшим занятиям. Будущие занятия в долг не входят."
            >
              {unpaid}
            </Badge>
          ) : '—'}
        </TableCell>
      </MotionTableRow>
    );
  }

  const rows = [
    ...newDrafts.map((entry) => renderRow({
      key: `draft-${entry.student.id}`,
      view: entry.student,
      isDraft: true,
      entry,
      own: [],
      unpaid: 0,
    })),
    ...students.map((student) => {
      const entry = editDrafts.get(student.id);
      const view = entry ? { ...student, ...entry.student } : student;
      const own = lessons.filter((lesson) => (lesson.studentIds || []).includes(view.id));
      const unpaid = own.filter((lesson) => !lesson.paid && lessonHasStarted(lesson, now)).length;
      return renderRow({
        key: entry ? `draft-${view.id}` : `student-${view.id}`,
        view,
        isDraft: Boolean(entry),
        entry,
        own,
        unpaid,
      });
    }),
  ];

  return (
    <section className="students">
      <div className="students-head">
        <div>
          <h2>Ученики</h2>
          <div className="students-sub">{students.length ? `Всего: ${students.length}` : 'Справочник пока пуст'}</div>
        </div>
        <Button variant="primary" onClick={onAddStudent}>Новый ученик</Button>
      </div>

      {students.length === 0 && draftStudents.length === 0 ? (
        <div className="empty">
          Учеников пока нет. Добавьте первого — он появится в списке при создании занятия.
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ученик</TableHead>
              <TableHead>Класс / курс</TableHead>
              <TableHead>Родитель</TableHead>
              <TableHead>Контакт</TableHead>
              <TableHead>Занятий</TableHead>
              <TableHead title="Считаются только прошедшие занятия">Не оплачено</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <AnimatePresence initial={false}>
              {rows}
            </AnimatePresence>
          </TableBody>
        </Table>
      )}
    </section>
  );
}
