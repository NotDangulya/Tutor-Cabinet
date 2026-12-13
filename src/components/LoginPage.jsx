import { useState } from 'react';
import { Button } from './ui/button.jsx';
import { Checkbox } from './ui/checkbox.jsx';
import { Input } from './ui/input.jsx';
import { Label } from './ui/label.jsx';
import { DEMO_USER, authenticate } from '../lib/mockAuth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FAKE_DELAY = 600;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function LoginPage({ onLogin, expired = false }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function clearMessages() {
    setErrors({});
    setFormError('');
    setNotice('');
  }

  function handleEmailChange(event) {
    setEmail(event.target.value);
    if (errors.email || formError) clearMessages();
  }

  function handlePasswordChange(event) {
    setPassword(event.target.value);
    if (errors.password || formError) clearMessages();
  }

  function handleForgot() {
    setErrors({});
    setFormError('');
    setNotice('В демо-режиме восстановление пароля недоступно. Используйте тестовый аккаунт.');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = {};
    const cleanEmail = email.trim();
    if (!cleanEmail) nextErrors.email = 'Введите email';
    else if (!EMAIL_RE.test(cleanEmail)) nextErrors.email = 'Похоже, это не email';
    if (!password) nextErrors.password = 'Введите пароль';

    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      setFormError('');
      return;
    }

    setErrors({});
    setFormError('');
    setNotice('');
    setSubmitting(true);

    await sleep(FAKE_DELAY);
    const result = authenticate(cleanEmail, password, remember);

    if (!result.ok) {
      setSubmitting(false);
      setPassword('');
      setFormError('Неверный email или пароль');
      return;
    }

    const saved = onLogin(result.session, remember);
    if (!saved) {
      setSubmitting(false);
      setFormError('Не удалось сохранить сессию. Проверьте настройки браузера.');
    }
  }

  return (
    <div className="auth">
      <header className="auth-topbar">
        <div className="brand">Кабинет репетитора</div>
      </header>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-head">
            <div>
              <h1 className="auth-title" id="auth-title">Вход</h1>
              <p className="auth-sub">Войдите, чтобы открыть кабинет</p>
            </div>
            <span className="auth-badge">Демо-режим</span>
          </div>

          {expired ? (
            <div className="auth-notice" role="status">
              Сессия истекла. Войдите снова.
            </div>
          ) : null}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <Label htmlFor="auth-email">Email</Label>
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                aria-invalid={errors.email ? 'true' : undefined}
                aria-describedby={errors.email ? 'auth-email-error' : undefined}
                onChange={handleEmailChange}
              />
              {errors.email ? <span className="auth-field-error" id="auth-email-error">{errors.email}</span> : null}
            </div>

            <div className="field">
              <Label htmlFor="auth-password">Пароль</Label>
              <div className="auth-password">
                <Input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  aria-invalid={errors.password ? 'true' : undefined}
                  aria-describedby={errors.password ? 'auth-password-error' : undefined}
                  onChange={handlePasswordChange}
                />
                <button
                  type="button"
                  className="auth-eye"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                >
                  {showPassword ? 'Скрыть' : 'Показать'}
                </button>
              </div>
              {errors.password ? <span className="auth-field-error" id="auth-password-error">{errors.password}</span> : null}
            </div>

            <Label className="check auth-remember" htmlFor="auth-remember">
              <Checkbox
                id="auth-remember"
                checked={remember}
                onCheckedChange={(checked) => setRemember(Boolean(checked))}
              />
              Запомнить меня
            </Label>

            {formError ? <div className="form-error auth-form-error" role="alert">{formError}</div> : null}
            {notice ? <div className="auth-notice" role="status">{notice}</div> : null}

            <Button type="submit" variant="primary" className="auth-submit" disabled={submitting}>
              {submitting ? 'Входим…' : 'Войти'}
            </Button>

            <button type="button" className="auth-forgot" onClick={handleForgot}>
              Забыли пароль?
            </button>
          </form>

          <div className="auth-demo">
            <div className="auth-demo-title">Демо-доступ</div>
            <div className="auth-demo-row"><span>Email</span><code>{DEMO_USER.email}</code></div>
            <div className="auth-demo-row"><span>Пароль</span><code>{DEMO_USER.password}</code></div>
          </div>

          <div className="auth-warning">
            Это имитация входа. Данные хранятся в браузере и не защищены.
          </div>
        </section>
      </main>
    </div>
  );
}
