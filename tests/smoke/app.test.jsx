import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const student = {
  id: 's1',
  name: 'Аня',
  parentName: '',
  phone: '',
  messenger: '',
  grade: '9 класс',
  note: '',
};

const baseState = {
  students: [student],
  lessons: [],
  settings: { workStart: 480, workEnd: 1380 },
};

vi.mock('../../src/data/repository.js', () => ({
  isOffline: () => false,
  flushQueue: vi.fn(async () => ({ ok: true, processed: 0, remaining: 0 })),
  queueSize: () => 0,
  loadAll: vi.fn(async () => ({ ok: true, state: { students: [], lessons: [], settings: { workStart: 480, workEnd: 1380 } } })),
  saveLessons: vi.fn(),
  saveStudent: vi.fn(),
  deleteLesson: vi.fn(async () => ({ ok: true })),
  updateLesson: vi.fn(async () => ({ ok: true })),
  deleteStudent: vi.fn(async () => ({ ok: true })),
  saveSettings: vi.fn(async () => ({ ok: true })),
  importAll: vi.fn(async () => ({ ok: true })),
}));

import * as repository from '../../src/data/repository.js';
import App from '../../src/App.jsx';

const session = { id: 'u1', email: 'tutor@example.com', name: 'Репетитор' };

function renderCabinet(state = baseState) {
  repository.loadAll.mockResolvedValue({ ok: true, state });
  return render(<App session={session} onLogout={vi.fn()} onRename={vi.fn()} />);
}

async function getColumns(container) {
  return waitFor(() => {
    const found = container.querySelectorAll('.day-col');
    expect(found.length).toBe(7);
    return found;
  });
}

// Колонка сетки: 24 часа по 30 минут, высота строки 40 px,
// поэтому 10:00 — это 800 px от верха колонки.
function clickSlot(column, clientY = 800) {
  fireEvent.click(column, { clientY });
}

describe('основной сценарий: занятие из сетки', () => {
  it('создаёт занятие, сохраняет его и показывает карточку', async () => {
    repository.saveLessons.mockImplementation(async (lessons) => ({
      ok: true,
      state: { ...baseState, lessons },
    }));

    const user = userEvent.setup();
    const { container } = renderCabinet();

    const columns = await getColumns(container);

    // Вторник: неделя начинается в понедельник.
    clickSlot(columns[1]);

    expect(await screen.findByText('Новое занятие')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /Аня/ }));
    await user.type(screen.getByPlaceholderText('Например: квадратные уравнения'), 'Производная');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(repository.saveLessons).toHaveBeenCalledTimes(1));

    const saved = repository.saveLessons.mock.calls[0][0];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      start: 600,
      duration: 60,
      topic: 'Производная',
      studentIds: ['s1'],
    });
    expect(saved[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    expect(await screen.findByText('Производная')).toBeInTheDocument();
  });

  it('не даёт сохранить занятие без ученика', async () => {
    const user = userEvent.setup();
    const { container } = renderCabinet();

    const columns = await getColumns(container);
    clickSlot(columns[0]);

    await screen.findByText('Новое занятие');
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
    expect(screen.getByText('Выберите ученика')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /Аня/ }));
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled();
    expect(screen.queryByText('Выберите ученика')).not.toBeInTheDocument();
  });

  it('не открывает занятие вне рабочих часов', async () => {
    const { container } = renderCabinet();
    const columns = await getColumns(container);

    // 06:00 — раньше начала рабочего дня (08:00).
    clickSlot(columns[0], 480);

    await waitFor(() => expect(screen.queryByText('Новое занятие')).not.toBeInTheDocument());
  });
});

describe('показ сохранённых занятий', () => {
  it('рисует карточку занятия на нужном дне и открывает панель', async () => {
    const user = userEvent.setup();
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const { container } = renderCabinet({
      ...baseState,
      lessons: [{
        id: 'l1',
        studentIds: ['s1'],
        date: iso,
        start: 600,
        duration: 60,
        topic: 'Уравнения',
      }],
    });

    await getColumns(container);

    const card = await screen.findByText('Уравнения');
    expect(card).toBeInTheDocument();

    await user.click(card);
    expect(await screen.findByText('Занятие')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Уравнения')).toBeInTheDocument();
  });
});
