import { useState } from 'react';
import { Button } from './ui/button.jsx';
import { Checkbox } from './ui/checkbox.jsx';
import { Input } from './ui/input.jsx';
import { Label } from './ui/label.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function titleFor(mode) {
  if (mode === 'signup') return 'Регистрация';
  if (mode === 'reset') return 'Восстановление пароля';
  if (mode === 'recovery') return 'Новый пароль';
  return 'Вход';
}

function subtitleFor(mode) {
  if (mode === 'signup') return 'Создайте аккаунт, чтобы кабинет открывался на любом устройстве';
  if (mode === 'reset') return 'Пришлём ссылку для сброса пароля на email';
  if (mode === 'recovery') return 'Придумайте новый пароль для входа';
  return 'Войдите, чтобы открыть кабинет';
}

export default function LoginPage({
  onLogin,
  onSignUp,
  onReset,
  onUpdatePassword,
  recovery = false,
  notice = '',
}) {
  const [mode, setMode] = useState(recovery ? 'recovery' : 'login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [info, setInfo] = useState(notice);
  const [submitting, setSubmitting] = useState(false);

  const isRecovery = recovery || mode === 'recovery';

  function clearMessages() {
    setErrors({});
    setFormError('');
    setInfo('');
  }

  function switchMode(next) {
    clearMessages();
    setPassword('');
    setPassword2('');
    setMode(next);
  }

  function validate() {
    const next = {};
    if (isRecovery) {
      if (!password) next.password = 'Введите новый пароль';
      else if (password.length < 8) next.password = 'Минимум 8 символов';
      if (password2 !== password) next.password2 = 'Пароли не совпадают';
      return next;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail) next.email = 'Введите email';
    else if (!EMAIL_RE.test(cleanEmail)) next.email = 'Похоже, это не email';

    if (mode !== 'reset') {
      if (!password) next.password = 'Введите пароль';
      else if (mode === 'signup' && password.length < 8) next.password = 'Минимум 8 символов';
    }
    return next;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validate();
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      setFormError('');
      return;
    }

    setErrors({});
    setFormError('');
    setInfo('');
    setSubmitting(true);

    try {
      if (isRecovery) {
        const result = await onUpdatePassword(password);
        if (!result.ok) setFormError(result.error);
        return;
      }

      if (mode === 'login') {
        const result = await onLogin(email.trim(), password, remember);
        if (!result.ok) setFormError(result.error);
        return;
      }

      if (mode === 'signup') {
        const result = await onSignUp(email.trim(), password, name.trim());
        if (!result.ok) {
          setFormError(result.error);
        } else if (result.notice) {
          setInfo(result.notice);
          setPassword('');
          setMode('login');
        }
        return;
      }

      if (mode === 'reset') {
        const result = await onReset(email.trim());
        if (!result.ok) setFormError(result.error);
        else setInfo(result.notice);
      }
    } catch {
      setFormError('Нет связи с сервером. Проверьте интернет и повторите попытку.');
    } finally {
      setSubmitting(false);
    }
  }

  const submitLabel = submitting
    ? 'Подождите…'
    : isRecovery
      ? 'Сохранить пароль'
      : mode === 'signup'
        ? 'Зарегистрироваться'
        : mode === 'reset'
          ? 'Отправить ссылку'
          : 'Войти';

  return (
    <div className="auth">
      <header className="auth-topbar">
        <div className="brand">Кабинет репетитора</div>
      </header>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-head">
            <div>
              <h1 className="auth-title" id="auth-title">{isRecovery ? 'Новый пароль' : titleFor(mode)}</h1>
              <p className="auth-sub">{subtitleFor(isRecovery ? 'recovery' : mode)}</p>
            </div>
          </div>

          {info ? <div className="auth-notice" role="status">{info}</div> : null}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {mode === 'signup' ? (
              <div className="field">
                <Label htmlFor="auth-name">Имя</Label>
                <Input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            ) : null}

            {isRecovery ? null : (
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
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (errors.email || formError) clearMessages();
                  }}
                />
                {errors.email ? <span className="auth-field-error" id="auth-email-error">{errors.email}</span> : null}
              </div>
            )}

            {mode === 'reset' ? null : (
              <div className="field">
                <Label htmlFor="auth-password">{isRecovery ? 'Новый пароль' : 'Пароль'}</Label>
                <div className="auth-password">
                  <Input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    autoFocus={isRecovery}
                    value={password}
                    aria-invalid={errors.password ? 'true' : undefined}
                    aria-describedby={errors.password ? 'auth-password-error' : undefined}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (errors.password || formError) clearMessages();
                    }}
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
            )}

            {isRecovery ? (
              <div className="field">
                <Label htmlFor="auth-password2">Повторите пароль</Label>
                <Input
                  id="auth-password2"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password2}
                  aria-invalid={errors.password2 ? 'true' : undefined}
                  onChange={(event) => {
                    setPassword2(event.target.value);
                    if (errors.password2 || formError) clearMessages();
                  }}
                />
                {errors.password2 ? <span className="auth-field-error">{errors.password2}</span> : null}
              </div>
            ) : null}

            {mode === 'login' ? (
              <Label className="check auth-remember" htmlFor="auth-remember">
                <Checkbox
                  id="auth-remember"
                  checked={remember}
                  onCheckedChange={(checked) => setRemember(Boolean(checked))}
                />
                Запомнить меня
              </Label>
            ) : null}

            {formError ? <div className="form-error auth-form-error" role="alert">{formError}</div> : null}

            <Button type="submit" variant="primary" className="auth-submit" disabled={submitting}>
              {submitLabel}
            </Button>

            {isRecovery ? null : (
              <div className="auth-links">
                {mode === 'login' ? (
                  <>
                    <button type="button" className="auth-forgot" onClick={() => switchMode('reset')}>
                      Забыли пароль?
                    </button>
                    <button type="button" className="auth-forgot" onClick={() => switchMode('signup')}>
                      Зарегистрироваться
                    </button>
                  </>
                ) : (
                  <button type="button" className="auth-forgot" onClick={() => switchMode('login')}>
                    У меня уже есть аккаунт
                  </button>
                )}
              </div>
            )}
          </form>

          <div className="auth-warning">
            Данные кабинета хранятся в Supabase и доступны только после входа.
            Пароль не хранится в коде приложения.
          </div>
        </section>
      </main>
    </div>
  );
}
