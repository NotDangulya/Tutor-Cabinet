import { useState } from 'react';
import { formatDateHuman, lessonHasStarted, minutesToTime } from '../lib/date.js';
import { useNow } from '../lib/useNow.js';
import { Button } from './ui/button.jsx';
import { Input } from './ui/input.jsx';
import { Textarea } from './ui/textarea.jsx';
import { Label } from './ui/label.jsx';
import { Checkbox } from './ui/checkbox.jsx';
import { Badge } from './ui/badge.jsx';

const STATUS_LABEL = {
  present: 'Был',
  absent: 'Не пришёл',
  cancelled: 'Отменён',
};

export default function StudentPanel({ mode, student, lessons, onChange, onClose, onSave, onDelete, onOpenLesson }) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const now = useNow();
  const form = student;

  function update(field, value) {
    onChange({ ...form, [field]: value });
    setError('');
  }

  async function handleSubmit(event) {
    if (event) event.preventDefault();
    if (!form.name.trim()) {
      setError('Укажите имя ученика.');
      return;
    }
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const message = await onSave(form);
      if (message) setError(message);
    } catch {
      setError('Нет связи с сервером. Введённые значения остались в панели — повторите попытку.');
    } finally {
      setSaving(false);
    }
  }

  const canSave = Boolean(form.name.trim());

  return (
    <aside className="panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">{mode === 'new' ? 'Новый ученик' : 'Ученик'}</div>
          <div className="panel-sub">{mode === 'edit' ? `Занятий: ${lessons.length}` : ''}</div>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Закрыть">✕</Button>
      </div>

      <form className="panel-body" onSubmit={handleSubmit}>
        <div className="field">
          <Label>Имя ученика <span className="req">обязательно</span></Label>
          <Input type="text" value={form.name} onChange={(event) => update('name', event.target.value)} />
        </div>

        <div className="field">
          <Label>Класс или курс</Label>
          <Input
            type="text"
            placeholder="9 класс, ЕГЭ, Python"
            value={form.grade}
            onChange={(event) => update('grade', event.target.value)}
          />
        </div>

        <div className="field">
          <Label>Имя родителя</Label>
          <Input type="text" value={form.parentName} onChange={(event) => update('parentName', event.target.value)} />
        </div>

        <div className="row">
          <div className="field">
            <Label>Телефон</Label>
            <Input type="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} />
          </div>
          <div className="field">
            <Label>Мессенджер / ссылка</Label>
            <Input type="text" value={form.messenger} onChange={(event) => update('messenger', event.target.value)} />
          </div>
        </div>

        <div className="field">
          <Label>Заметка</Label>
          <Textarea
            placeholder="Цель занятий, особенности, договорённости"
            value={form.note}
            onChange={(event) => update('note', event.target.value)}
          />
        </div>

        {mode === 'edit' ? (
          <div className="field">
            <Label>Занятия ученика</Label>
            {lessons.length === 0 ? (
              <div className="hidden-note">Занятий пока нет</div>
            ) : (
              <ul className="lesson-history">
                {lessons.map((lesson) => (
                  <li
                    key={lesson.id}
                    className="is-clickable"
                    title="Показать в календаре"
                    onClick={() => onOpenLesson(lesson)}
                  >
                    <span className="lh-date">{formatDateHuman(lesson.date)}</span>
                    <span className="lh-time">{minutesToTime(lesson.start)}</span>
                    <span className="lh-topic">{lesson.topic || 'Без темы'}</span>
                    {lesson.paid ? (
                      <Badge variant="success" className="chip ok">оплач.</Badge>
                    ) : lessonHasStarted(lesson, now) ? (
                      <Badge variant="destructive" className="chip debt">долг</Badge>
                    ) : (
                      <span className="lh-unpaid">не оплачено</span>
                    )}
                    <span className="lh-status">{STATUS_LABEL[lesson.attendance] || '—'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {error ? <div className="form-error">{error}</div> : null}
      </form>

      <div className="panel-foot">
        <Button variant="primary" disabled={!canSave || saving} onClick={handleSubmit}>
          {saving ? 'Сохраняем…' : 'Сохранить'}
        </Button>
        {mode === 'edit' ? (
          <Button variant="destructive" onClick={() => onDelete(form)}>Удалить</Button>
        ) : null}
        {!canSave ? <span className="foot-hint">Имя обязательно</span> : null}
      </div>
    </aside>
  );
}
