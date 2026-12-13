import { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import {
  SLOT_STEP,
  WEEKDAYS,
  addDays,
  formatWeekRange,
  lessonEnd,
  minutesToTime,
  todayYmd,
  ymd,
} from '../lib/date.js';
import { Button } from './ui/button.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select.jsx';
import { Badge } from './ui/badge.jsx';
import { Label } from './ui/label.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu.jsx';

const BASE_ROW = 40;
const MIN_ROW = 24;
const MAX_ROW = 72;
const ROW_STEP = 8;
const DAY_MINUTES = 24 * 60;
// Одинаковый отступ сверху и снизу, чтобы карточка стояла ровно в ячейке.
const CARD_GAP = 2;
const MIN_CARD_HEIGHT = 18;

const ATTENDANCE_OPTIONS = [
  { value: '', label: 'Посещение' },
  { value: 'present', label: 'Был' },
  { value: 'absent', label: 'Не пришёл' },
  { value: 'cancelled', label: 'Отменён' },
];

const STATUSES_MAP = {
  present: 'Был',
  absent: 'Не пришёл',
  cancelled: 'Отменён',
};

function cardTier(height) {
  if (height >= 76) return 'full';
  if (height >= 42) return 'mid';
  if (height >= 36) return 'compact';
  return 'tiny';
}

function LessonCard({
  lesson,
  studentsById,
  rowHeight,
  gridStart,
  gridEnd,
  focused,
  dayIndex,
  onOpen,
  onSetAttendance,
  onTogglePaid,
  onDeleteDraft,
  cardRef,
  dragProps,
  dragging,
  overlay,
  overlayWidth,
  overlayHeight,
}) {
  const top = ((lesson.start - gridStart) / SLOT_STEP) * rowHeight;
  const rawHeight = (lesson.duration / SLOT_STEP) * rowHeight;
  const available = ((gridEnd - lesson.start) / SLOT_STEP) * rowHeight;
  const height = Math.max(MIN_CARD_HEIGHT, Math.min(rawHeight, available) - CARD_GAP * 2);
  const tier = cardTier(overlay ? overlayHeight : height);
  const clipped = lessonEnd(lesson) > gridEnd;
  const status = lesson.attendance || 'none';
  const names = (lesson.studentIds || [])
    .map((id) => (studentsById[id] ? studentsById[id].name : null))
    .filter(Boolean);
  const nameText = names.length ? names.join(', ') : 'Ученик не выбран';
  const commentText = (lesson.comment || '').trim();
  const timeLabel = `${minutesToTime(lesson.start)}–${minutesToTime(lessonEnd(lesson))}`;
  const shortTime = minutesToTime(lesson.start);
  const showRange = tier === 'full' || tier === 'mid';

  const style = overlay
    ? {
      position: 'relative',
      top: 'auto',
      left: 'auto',
      right: 'auto',
      width: overlayWidth,
      height: overlayHeight,
    }
    : {
      left: `calc(${(dayIndex * 100) / 7}% + 3px)`,
      right: 'auto',
      width: `calc(${100 / 7}% - 6px)`,
      top: top + CARD_GAP,
      height,
    };

  return (
    <motion.div
      ref={cardRef}
      {...dragProps}
      data-lesson-id={lesson.id}
      className={[
        'lesson',
        `st-${status}`,
        `is-${tier}`,
        clipped ? 'is-clipped' : '',
        lesson.__ghost ? 'is-ghost' : '',
        lesson.__preview && !lesson.__ghost ? 'is-preview' : '',
        lesson.__draft ? 'is-draft' : '',
        focused ? 'is-focused' : '',
        dragging ? 'is-dragging' : '',
        overlay ? 'is-overlay' : '',
      ].filter(Boolean).join(' ')}
      style={style}
      initial={overlay ? false : { opacity: 0, scale: 0.96 }}
      animate={overlay ? undefined : { opacity: dragging ? 0.25 : 1, scale: 1, y: 0 }}
      exit={overlay ? undefined : { opacity: 0, scale: 0.96 }}
      whileHover={overlay || dragging ? undefined : { y: -1 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      onClick={(event) => {
        event.stopPropagation();
        if (!dragging && !overlay) onOpen(lesson);
      }}
      onKeyDown={(event) => {
        if (overlay || dragging) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(lesson);
        }
      }}
      title={`${nameText} · ${timeLabel}${lesson.topic ? ` · ${lesson.topic}` : ''}${commentText ? ` · ${commentText}` : ''}${lesson.__draft ? ' · черновик' : ''}`}
    >
      <div className="l-head">
        <span className="l-time">{showRange ? timeLabel : shortTime}{clipped ? ' ↓' : ''}</span>
        {tier !== 'full' ? <span className="l-name">{nameText}</span> : null}
        <span className="l-marks">
          {lesson.format === 'online' ? (
            <Badge variant="outline" className="chip online" title={lesson.link || 'Онлайн'}>онл</Badge>
          ) : null}
          {lesson.homework ? <Badge variant="outline" className="chip">ДЗ</Badge> : null}
          {commentText ? <Badge variant="outline" className="chip" title={commentText}>комм</Badge> : null}
          {lesson.__draft ? <Badge variant="outline" className="chip draft">черн</Badge> : null}
        </span>
      </div>
      {tier === 'full' ? <div className="l-name l-name-row">{nameText}</div> : null}
      <div className="l-topic">{lesson.topic || 'Без темы'}</div>
      <div
        className="l-actions"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-xs" className={`att att-${status}`} title={`Посещение: ${status === 'none' ? 'не отмечено' : STATUSES_MAP[status] || status}`}>
              {status === 'none' ? '—' : STATUSES_MAP[status] || status}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[150px]">
            {ATTENDANCE_OPTIONS.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onSelect={() => onSetAttendance(lesson, option.value)}
                className={lesson.attendance === option.value ? 'bg-accent text-accent-foreground' : ''}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon-xs"
          title={lesson.paid ? 'Оплачено (нажмите, чтобы снять)' : 'Отметить оплату'}
          className={`act paid${lesson.paid ? ' on' : ''}`}
          onClick={() => onTogglePaid(lesson)}
        >
          ₽
        </Button>
      </div>
      {lesson.__draft && !overlay ? (
        <Button
          variant="ghost"
          size="icon-xs"
          className="draft-delete"
          title="Удалить черновик"
          aria-label="Удалить черновик"
          onClick={(event) => {
            event.stopPropagation();
            onDeleteDraft('lesson', lesson.id);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <X aria-hidden="true" />
        </Button>
      ) : null}
    </motion.div>
  );
}

function DraggableLesson({ lesson, ...props }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    isDragging,
  } = useDraggable({ id: lesson.id, data: { lesson } });

  return (
    <LessonCard
      {...props}
      lesson={lesson}
      cardRef={setNodeRef}
      dragProps={{ ...attributes, ...listeners }}
      dragging={isDragging}
    />
  );
}

function DayColumn({
  iso,
  isToday,
  rowHeight,
  gridStart,
  gridEnd,
  totalRows,
  settings,
  drag,
  dropHint,
  onOpenNew,
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day-${iso}`, data: { date: iso } });
  const inactiveTop = ((settings.workStart - gridStart) / SLOT_STEP) * rowHeight;
  const inactiveBottomTop = ((settings.workEnd - gridStart) / SLOT_STEP) * rowHeight;
  const inactiveBottom = ((gridEnd - settings.workEnd) / SLOT_STEP) * rowHeight;
  const showHint = dropHint && dropHint.date === iso;

  function handleColumnClick(event) {
    if (event.target.closest('.lesson')) return;
    if (!event.currentTarget.getBoundingClientRect) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.max(0, Math.min(totalRows - 1, Math.floor((event.clientY - rect.top) / rowHeight)));
    const start = gridStart + index * SLOT_STEP;
    if (start < settings.workStart || start >= settings.workEnd) return;
    onOpenNew(iso, start);
  }

  return (
    <div
      ref={setNodeRef}
      className={[
        'day-col',
        isToday ? 'is-today' : '',
        drag ? 'is-drop' : '',
        isOver && drag ? 'is-over' : '',
      ].filter(Boolean).join(' ')}
      style={{ height: totalRows * rowHeight }}
      onClick={handleColumnClick}
    >
      {inactiveTop > 0 ? <div className="off-hours" style={{ top: 0, height: inactiveTop }} /> : null}
      {inactiveBottom > 0 ? (
        <div className="off-hours" style={{ top: inactiveBottomTop, height: inactiveBottom }} />
      ) : null}

      {showHint ? (
        <div
          className={`drop-hint${dropHint.allowed ? '' : ' is-bad'}`}
          style={{
            top: ((dropHint.start - gridStart) / SLOT_STEP) * rowHeight + CARD_GAP,
            height: Math.max(14, Math.min(
              (drag.duration / SLOT_STEP) * rowHeight,
              ((gridEnd - dropHint.start) / SLOT_STEP) * rowHeight,
            ) - CARD_GAP * 2),
          }}
        />
      ) : null}
    </div>
  );
}

export default function CalendarGrid({
  weekStart,
  lessons,
  studentsById,
  settings,
  focusLessonId,
  onChangeSettings,
  onPrev,
  onNext,
  onToday,
  onOpenNew,
  onOpenLesson,
  onSetAttendance,
  onTogglePaid,
  onMoveLesson,
  onDeleteDraft,
}) {
  const [rowHeight, setRowHeight] = useState(BASE_ROW);
  const [drag, setDrag] = useState(null);
  const [dropHint, setDropHint] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const scrollRef = useRef(null);
  const rowsRef = useRef(null);
  const scrolledOnce = useRef(false);
  const dragRef = useRef(null);
  const clickGuardRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const gridStart = 0;
  const gridEnd = DAY_MINUTES;
  const totalRows = (gridEnd - gridStart) / SLOT_STEP;

  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const today = todayYmd();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowInGrid = nowMinutes >= gridStart && nowMinutes < gridEnd;
  const showsToday = days.some((day) => ymd(day) === today);
  const visibleLessons = lessons
    .map((lesson) => ({ lesson, dayIndex: days.findIndex((day) => ymd(day) === lesson.date) }))
    .filter((entry) => entry.dayIndex !== -1)
    .sort((a, b) => a.lesson.start - b.lesson.start);

  const hourMarks = [];
  for (let minutes = gridStart; minutes <= gridEnd; minutes += 60) hourMarks.push(minutes);

  const startOptions = [];
  for (let minutes = 0; minutes <= 23 * 60; minutes += 30) startOptions.push(minutes);
  const endOptions = [];
  for (let minutes = 30; minutes <= 24 * 60; minutes += 30) endOptions.push(minutes);

  // При открытии показываем начало рабочего дня, а не полночь.
  useEffect(() => {
    if (scrolledOnce.current || !scrollRef.current) return;
    scrolledOnce.current = true;
    scrollRef.current.scrollTop = Math.max(0, (settings.workStart / SLOT_STEP) * rowHeight - 24);
  }, [settings.workStart, rowHeight]);

  // Переход к занятию из карточки ученика.
  useEffect(() => {
    if (!focusLessonId || !rowsRef.current) return;
    const node = rowsRef.current.querySelector(`[data-lesson-id="${focusLessonId}"]`);
    if (node && node.scrollIntoView) {
      node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    }
  }, [focusLessonId, lessons]);

  function isWorkTime(start) {
    return start >= settings.workStart && start < settings.workEnd;
  }

  function handleOpenLesson(lesson) {
    if (Date.now() < clickGuardRef.current) return;
    onOpenLesson(lesson);
  }

  function hintFromEvent(event) {
    const current = dragRef.current;
    if (!current) return null;
    const date = event.over && event.over.data.current ? event.over.data.current.date : null;
    if (!date) return null;
    const lessonTop = ((current.lesson.start - gridStart) / SLOT_STEP) * rowHeight;
    const nextTop = lessonTop + event.delta.y;
    // Верх карточки стоит на получасовой линии; округляем к ближайшей.
    const rawStart = Math.round(nextTop / rowHeight) * SLOT_STEP;
    const start = Math.max(gridStart, Math.min(gridEnd - SLOT_STEP, rawStart));
    return { date, start, allowed: isWorkTime(start) };
  }

  function handleDragStart(event) {
    const lesson = event.active.data.current ? event.active.data.current.lesson : null;
    if (!lesson) return;
    const node = document.querySelector(`[data-lesson-id="${lesson.id}"]`);
    const rect = node ? node.getBoundingClientRect() : null;
    const current = {
      lesson,
      duration: lesson.duration,
      width: rect ? rect.width : 0,
      height: rect ? rect.height : Math.max(MIN_CARD_HEIGHT, (lesson.duration / SLOT_STEP) * rowHeight - CARD_GAP * 2),
    };
    dragRef.current = current;
    setDrag(current);
    setDropHint(null);
    clickGuardRef.current = Date.now() + 300;
  }

  function handleDragMove(event) {
    setDropHint(hintFromEvent(event));
  }

  function finishDrag(event) {
    const hint = hintFromEvent(event) || dropHint;
    const current = dragRef.current;
    if (current && hint && hint.allowed) {
      onMoveLesson(current.lesson.id, hint.date, hint.start);
    }
    clickGuardRef.current = Date.now() + 300;
    dragRef.current = null;
    setDrag(null);
    setDropHint(null);
  }

  function handleDragCancel() {
    clickGuardRef.current = Date.now() + 300;
    dragRef.current = null;
    setDrag(null);
    setDropHint(null);
  }

  function changeSetting(field, value) {
    const next = { ...settings, [field]: Number(value) };
    if (next.workEnd < next.workStart + 30) {
      next.workEnd = Math.min(next.workStart + 30, 24 * 60);
    }
    onChangeSettings(next);
  }

  const overlayLesson = drag ? drag.lesson : null;

  return (
    <section className="calendar">
      <div className="cal-toolbar">
        <div className="toolbar-group">
          <span className="group-label">Неделя</span>
          <div className="week-nav">
            <Button variant="ghost" size="icon-sm" onClick={onPrev} aria-label="Предыдущая неделя">←</Button>
            <Button variant="ghost" size="sm" onClick={onToday}>Сегодня</Button>
            <Button variant="ghost" size="icon-sm" onClick={onNext} aria-label="Следующая неделя">→</Button>
          </div>
          <span className="week-range">{formatWeekRange(weekStart)}</span>
        </div>

        <div className="toolbar-group">
          <span className="group-label">Масштаб</span>
          <Button
            variant="ghost"
            size="icon-xs"
            title="Отдалить"
            onClick={() => setRowHeight((value) => Math.max(MIN_ROW, value - ROW_STEP))}
          >
            −
          </Button>
          <span className="zoom-level">{Math.round((rowHeight / BASE_ROW) * 100)}%</span>
          <Button
            variant="ghost"
            size="icon-xs"
            title="Приблизить"
            onClick={() => setRowHeight((value) => Math.min(MAX_ROW, value + ROW_STEP))}
          >
            +
          </Button>
        </div>

        <div className="toolbar-group settings-wrap">
          <span className="group-label">Рабочий день</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSettingsOpen((value) => !value)}
          >
            {minutesToTime(settings.workStart)}–{minutesToTime(settings.workEnd)}
          </Button>
          {settingsOpen ? (
            <div className="settings-pop">
              <div className="field">
                <Label>Начало рабочего дня</Label>
                <Select value={String(settings.workStart)} onValueChange={(value) => changeSetting('workStart', Number(value))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {startOptions.map((minutes) => (
                      <SelectItem key={minutes} value={String(minutes)}>
                        {minutesToTime(minutes)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="field">
                <Label>Конец рабочего дня</Label>
                <Select value={String(settings.workEnd)} onValueChange={(value) => changeSetting('workEnd', Number(value))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {endOptions.map((minutes) => (
                      <SelectItem key={minutes} value={String(minutes)}>
                        {minutesToTime(minutes)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="settings-note">Строки вне этих часов неактивны.</div>
              <Button variant="primary" size="sm" onClick={() => setSettingsOpen(false)}>Готово</Button>
            </div>
          ) : null}
        </div>

        <div className="cal-hint">Клик по клетке — занятие · карточку можно перетащить</div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragMove}
        onDragEnd={finishDrag}
        onDragCancel={handleDragCancel}
      >
        <div className="grid-scroll" ref={scrollRef}>
          <div className="grid-head">
            <div className="gutter" />
            {days.map((day) => {
              const iso = ymd(day);
              const isToday = iso === today;
              return (
                <div key={iso} className={`day-head${isToday ? ' is-today' : ''}`}>
                  <span className="dow">{WEEKDAYS[(day.getDay() + 6) % 7]}</span>
                  <span className="dnum">{day.getDate()}</span>
                </div>
              );
            })}
          </div>

          <div className="grid-rows" ref={rowsRef} style={{ '--row-h': `${rowHeight}px` }}>
            <div className="gutter hours" style={{ height: totalRows * rowHeight }}>
              {hourMarks.map((minutes) => (
                <div
                  key={minutes}
                  className={`hour-label${isWorkTime(minutes) || (minutes === gridEnd && settings.workEnd >= gridEnd) ? '' : ' is-off'}`}
                  style={{ top: ((minutes - gridStart) / 60) * rowHeight * 2 }}
                >
                  {minutesToTime(minutes)}
                </div>
              ))}
            </div>

            {showsToday && nowInGrid ? (
              <>
                <div
                  className="now-line"
                  style={{ '--now-offset': `${((nowMinutes - gridStart) / SLOT_STEP) * rowHeight}px` }}
                  aria-hidden="true"
                />
                <div
                  className="now-time"
                  style={{ '--now-offset': `${((nowMinutes - gridStart) / SLOT_STEP) * rowHeight}px` }}
                >
                  {minutesToTime(nowMinutes)}
                </div>
              </>
            ) : null}

            {days.map((day) => {
              const iso = ymd(day);
              return (
                <DayColumn
                  key={iso}
                  iso={iso}
                  isToday={iso === today}
                  rowHeight={rowHeight}
                  gridStart={gridStart}
                  gridEnd={gridEnd}
                  totalRows={totalRows}
                  settings={settings}
                  drag={drag}
                  dropHint={dropHint}
                  onOpenNew={onOpenNew}
                />
              );
            })}

            <div className="cards-layer" style={{ height: totalRows * rowHeight }}>
              <AnimatePresence key={ymd(weekStart)} initial={false}>
                {visibleLessons.map(({ lesson, dayIndex }) => (
                  <DraggableLesson
                    key={lesson.id}
                    lesson={lesson}
                    dayIndex={dayIndex}
                    studentsById={studentsById}
                    rowHeight={rowHeight}
                    gridStart={gridStart}
                    gridEnd={gridEnd}
                    focused={lesson.id === focusLessonId}
                    onOpen={handleOpenLesson}
                    onSetAttendance={onSetAttendance}
                    onTogglePaid={onTogglePaid}
                    onDeleteDraft={onDeleteDraft}
                  />
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <DragOverlay dropAnimation={null} zIndex={40}>
          {overlayLesson ? (
            <LessonCard
              overlay
              lesson={overlayLesson}
              studentsById={studentsById}
              rowHeight={rowHeight}
              gridStart={gridStart}
              gridEnd={gridEnd}
              focused={false}
              overlayWidth={drag.width}
              overlayHeight={drag.height}
              onOpen={() => {}}
              onSetAttendance={() => {}}
              onTogglePaid={() => {}}
              onDeleteDraft={() => {}}
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    </section>
  );
}
