import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginPage from '../../src/components/LoginPage.jsx';

function renderLogin(overrides = {}) {
  const handlers = {
    onLogin: vi.fn(async () => ({ ok: true })),
    onSignUp: vi.fn(async () => ({ ok: true })),
    onReset: vi.fn(async () => ({ ok: true, notice: 'Письмо отправлено' })),
    onResend: vi.fn(async () => ({ ok: true })),
    onGoogle: vi.fn(async () => ({ ok: true })),
    onUpdatePassword: vi.fn(async () => ({ ok: true })),
    ...overrides,
  };
  render(<LoginPage {...handlers} />);
  return handlers;
}

describe('экран входа', () => {
  it('показывает форму входа и кнопку Google', () => {
    renderLogin();
    expect(screen.getByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Пароль')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Продолжить с Google/ })).toBeInTheDocument();
  });

  it('не отправляет пустую форму и объясняет, что не так', async () => {
    const handlers = renderLogin();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Введите email')).toBeInTheDocument();
    expect(screen.getByText('Введите пароль')).toBeInTheDocument();
    expect(handlers.onLogin).not.toHaveBeenCalled();
  });

  it('не отправляет форму с неверным email', async () => {
    const handlers = renderLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Email'), 'не-почта');
    await user.type(screen.getByLabelText('Пароль'), 'qwerty123');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Похоже, это не email')).toBeInTheDocument();
    expect(handlers.onLogin).not.toHaveBeenCalled();
  });

  it('показывает ответ сервера при неверном пароле', async () => {
    renderLogin({
      onLogin: vi.fn(async () => ({ ok: false, error: 'Неверный email или пароль.' })),
    });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Email'), 'tutor@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Неверный email или пароль.');
  });

  it('передаёт email, пароль и «Запомнить меня» в обработчик входа', async () => {
    const handlers = renderLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Email'), 'tutor@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'secret123');
    await user.click(screen.getByRole('checkbox', { name: 'Запомнить меня' }));
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    await waitFor(() => expect(handlers.onLogin).toHaveBeenCalledWith('tutor@example.com', 'secret123', true));
  });

  it('отправляет письмо для сброса пароля', async () => {
    const handlers = renderLogin();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Забыли пароль?' }));
    await user.type(screen.getByLabelText('Email'), 'tutor@example.com');
    await user.click(screen.getByRole('button', { name: 'Отправить ссылку' }));

    await waitFor(() => expect(handlers.onReset).toHaveBeenCalledWith('tutor@example.com'));
  });
});
