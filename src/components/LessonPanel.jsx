import { useState } from 'react';
import { formatDateHuman, lessonEnd, minutesToTime } from '../lib/date.js';
import { Button } from './ui/button.jsx';
import { Input } from './ui/input.jsx';
import { Textarea } from './ui/textarea.jsx';
import { Label } from './ui/label.jsx';
import { Checkbox } from './ui/checkbox.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select.jsx';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group.jsx';

const DURATIONS = [30, 60, 90, 120];
const STATUSES = [
  { value: 'present', label: 'Был' },
  { value: 'absent', label: 'Не пришёл' },
  { value: 'cancelled', label: 'Отменён' },
];

const REPEAT_COUNTS = [2, 3, 4, 5, 6, 7, 8, 10, 12];

const EMPTY_QUICK = { name: '', parentName: '', phone: '', grade: '' };

export default function LessonPanel({
  mode,
  lesson,
  students,
  settings,
  seriesCount,
  onChange,
  onClose,
  onSave,
  onDelete,
  onQuickAddStudent,
}) {
  const [repeatOn, setRepeatOn] = useState(false);
  const [repeatCount, setRepeatCount] = useState(4);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const [quick, setQuick] = useState(null);
  const [quickError, setQuickError] = useState('');

  const selectedIds = lesson.studentIds || [];
  const canSave = selectedIds.length > 0;

  const timeOptions = [];
  for (let minutes = settings.workStart; minutes <= settings.workEnd - 30; minutes += 30) {
    timeOptions.push(minutes);
  }
  if (!timeOptions.includes(lesson.start)) {
    timeOptions.push(lesson.start);
    timeOptions.sort((a, b) => a - b);
  }

  function update(field, value) {
    onChange({ ...lesson, [field]: value });
    setError('');
  }

  function toggleStudent(id) {
    const ids = new Set(selectedIds);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    update('studentIds', [...ids]);
  }

  async function handleSubmit(event) {
    if (event) event.preventDefault();
    if (!canSave) {
      setError('Выберите хотя бы одного ученика.');
      return;
    }
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const message = await onSave(lesson, repeatOn ? Number(repeatCount) : 1);
      if (message) setError(message);
    } catch {
      setError('Нет связи с сервером. Введённые значения остались в панели — повторите попытку.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAdd(event) {
    event.preventDefault();
    if (!quick.name.trim()) {
      setQuickError('Укажите имя ученика');
      return;
    }
    if (quickSaving) return;
    setQuickSaving(true);
    setQuickError('');
    try {
      const result = await onQuickAddStudent(quick);
      if (!result.ok) {
        setQuickError(result.error);
        return;
      }
      update('studentIds', [...selectedIds, result.student.id]);
      setQuick(null);
    } catch {
      setQuickError('Нет связи с сервером. Повторите попытку.');
    } finally {
      setQuickSaving(false);
    }
  }

  return (
    <aside className="panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">{mode === 'new' ? 'Новое занятие' : 'Занятие'}</div>
          <div className="panel-sub">
            {formatDateHuman(lesson.date)} · {minutesToTime(lesson.start)}–{minutesToTime(lessonEnd(lesson))}
            {lesson.rescheduled ? ' · перенесено' : ''}
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Закрыть">✕</Button>
      </div>

      <form className="panel-body" onSubmit={handleSubmit}>
        <div className="field">
          <Label>
            Ученики
            <span className="req">обязательно</span>
            <span className="count">{selectedIds.length ? `выбрано: ${selectedIds.length}` : 'никого не выбрано'}</span>
          </Label>
          {students.length === 0 ? (
            <div className="hidden-note">Справочник пуст — добавьте ученика ниже.</div>
          ) : (
            <div className="student-picker">
              {students.map((student) => (
                <label key={student.id} htmlFor={`pick-${student.id}`} className={`pick${selectedIds.includes(student.id) ? ' on' : ''}`}>
                  <Checkbox
                    id={`pick-${student.id}`}
                    checked={selectedIds.includes(student.id)}
                    onCheckedChange={() => toggleStudent(student.id)}
                  />
                  <span className="pick-name">{student.name}</span>
                  {student.grade ? <span className="pick-grade">{student.grade}</span> : null}
                </label>
              ))}
            </div>
          )}

          {quick ? (
            <div className="quick-add">
              <Input
                placeholder="Имя ученика"
                value={quick.name}
                onChange={(event) => setQuick({ ...quick, name: event.target.value })}
              />
              <div className="row">
                <Input
                  placeholder="Родитель"
                  value={quick.parentName}
                  onChange={(event) => setQuick({ ...quick, parentName: event.target.value })}
                />
                <Input
                  placeholder="Класс / курс"
                  value={quick.grade}
                  onChange={(event) => setQuick({ ...quick, grade: event.target.value })}
                />
              </div>
              <Input
                placeholder="Телефон"
                value={quick.phone}
                onChange={(event) => setQuick({ ...quick, phone: event.target.value })}
              />
              {quickError ? <div className="form-error">{quickError}</div> : null}
              <div className="row">
                <Button variant="primary" size="sm" onClick={handleQuickAdd}>Добавить</Button>
                <Button variant="ghost" size="sm" onClick={() => { setQuick(null); setQuickError(''); }}>Отмена</Button>
              </div>
            </div>
          ) : (
            <Button variant="link" onClick={() => setQuick({ ...EMPTY_QUICK })} size="sm">+ Новый ученик</Button>
          )}
        </div>

        <div className="row">
          <div className="field">
            <Label>Начало</Label>
            <Select value={String(lesson.start)} onValueChange={(value) => update('start', Number(value))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {timeOptions.map((minutes) => (
                  <SelectItem key={minutes} value={String(minutes)}>
                    {minutesToTime(minutes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="field">
            <Label>Длительность</Label>
            <Select value={String(lesson.duration)} onValueChange={(value) => update('duration', Number(value))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DURATIONS.map((duration) => (
                  <SelectItem key={duration} value={String(duration)}>
                    {duration} мин
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="field">
          <Label>Формат</Label>
          <ToggleGroup type="single" value={lesson.format || ''} onValueChange={(value) => update('format', value === '' ? null : value)}>
            <ToggleGroupItem value="offline">Оффлайн</ToggleGroupItem>
            <ToggleGroupItem value="online">Онлайн</ToggleGroupItem>
          </ToggleGroup>
          {lesson.format === 'online' ? (
            <Input
              type="text"
              placeholder="Ссылка на созвон (Zoom, Meet, Телемост)"
              value={lesson.link}
              onChange={(event) => update('link', event.target.value)}
            />
          ) : null}
        </div>

        <div className="field">
          <Label>Тема занятия</Label>
          <Input
            type="text"
            placeholder="Например: квадратные уравнения"
            value={lesson.topic}
            onChange={(event) => update('topic', event.target.value)}
          />
        </div>

        <div className="field">
          <Label>Домашнее задание</Label>
          <Textarea
            placeholder="Что задано к следующему разу"
            value={lesson.homework}
            onChange={(event) => update('homework', event.target.value)}
          />
        </div>

        <div className="field">
          <Label>Ответы к домашнему заданию</Label>
          <Textarea
            placeholder="Решение и правильные ответы"
            value={lesson.answers}
            onChange={(event) => update('answers', event.target.value)}
          />
        </div>

        <div className="field">
          <Label>Комментарий к занятию</Label>
          <Textarea
            placeholder="Что запомнить, договорённости, следующий шаг"
            value={lesson.comment || ''}
            maxLength={500}
            onChange={(event) => update('comment', event.target.value)}
          />
        </div>

        <div className="field">
          <Label>Посещение</Label>
          <ToggleGroup type="single" value={lesson.attendance || ''} onValueChange={(value) => update('attendance', value === '' ? null : value)}>
            {STATUSES.map((status) => (
              <ToggleGroupItem key={status.value} value={status.value}>
                {status.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <Label className="check" htmlFor="lesson-paid">
          <Checkbox
            id="lesson-paid"
            checked={Boolean(lesson.paid)}
            onCheckedChange={(checked) => update('paid', checked)}
          />
          Оплачено
        </Label>

        <div className="field">
          <Label className="check" htmlFor="lesson-repeat">
            <Checkbox id="lesson-repeat" checked={repeatOn} onCheckedChange={(checked) => setRepeatOn(checked)} />
            {mode === 'new' ? 'Повторять каждую неделю' : 'Повторить это занятие ещё на несколько недель'}
          </Label>
          {repeatOn ? (
            <div className="row">
              <div className="field">
                <Label>{mode === 'new' ? 'Сколько раз всего' : 'Сколько занятий добавить'}</Label>
                <Select value={String(repeatCount)} onValueChange={(value) => setRepeatCount(Number(value))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPEAT_COUNTS.map((count) => (
                      <SelectItem key={count} value={String(count)}>
                        {count}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : null}
          {repeatOn ? (
            <div className="hint">
              Новые занятия получат тех же учеников, время, длительность и формат. Тема, домашка, ответы, посещение и оплата не копируются.
            </div>
          ) : null}
        </div>

        {mode === 'edit' && seriesCount > 1 ? (
          <div className="hint">
            Это занятие — часть серии из {seriesCount}. Изменения темы и времени применятся только к этому дню.
          </div>
        ) : null}

        {error ? <div className="form-error">{error}</div> : null}
      </form>

      <div className="panel-foot">
        <Button variant="primary" onClick={handleSubmit} disabled={!canSave || saving}>
          {saving ? 'Сохраняем…' : 'Сохранить'}
        </Button>
        {mode === 'edit' ? (
          <Button variant="destructive" onClick={() => onDelete(lesson, false)}>Удалить</Button>
        ) : null}
        {mode === 'edit' && seriesCount > 1 ? (
          <Button variant="destructive" onClick={() => onDelete(lesson, true)}>
            Всю серию ({seriesCount})
          </Button>
        ) : null}
        {!canSave ? <span className="foot-hint">Выберите ученика</span> : null}
      </div>
    </aside>
  );
}
