import { useEffect, useState } from 'react';
import { Button } from './ui/button.jsx';
import { Checkbox } from './ui/checkbox.jsx';
import { Input } from './ui/input.jsx';
import { Label } from './ui/label.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">
      <path d="M21.35 11.1h-9.17v2.73h5.27c-.23 1.4-1.65 4.12-5.27 4.12-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.44l2.53-2.45C16.79 3.6 14.67 2.7 12.18 2.7 7.13 2.7 3.05 6.8 3.05 11.9s4.08 9.2 9.13 9.2c5.27 0 8.76-3.7 8.76-8.92 0-.6-.07-1.06-.15-1.52z" />
    </svg>
  );
}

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
  onResend,
  onGoogle,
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
  const [cooldown, setCooldown] = useState(0);
  const [resendAvailable, setResendAvailable] = useState(false);
  const [resending, setResending] = useState(false);
  const [googleRedirecting, setGoogleRedirecting] = useState(false);

  const isRecovery = recovery || mode === 'recovery';

  useEffect(() => {
    if (!cooldown) return undefined;
    const timer = setInterval(() => {
      setCooldown((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  function applyLimit(result) {
    if (result && result.retryAfter) setCooldown(result.retryAfter);
  }

  function clearMessages() {
    setErrors({});
    setFormError('');
    setInfo('');
  }

  function switchMode(next) {
    clearMessages();
    setPassword('');
    setPassword2('');
    setResendAvailable(false);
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
    if (submitting || cooldown > 0) return;

    const nextErrors = validate();
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      setFormError('');
      return;
    }

    setErrors({});
    setFormError('');
    setInfo('');
    setResendAvailable(false);
    setSubmitting(true);

    try {
      if (isRecovery) {
        const result = await onUpdatePassword(password);
        if (!result.ok) setFormError(result.error);
        return;
      }

      if (mode === 'login') {
        const result = await onLogin(email.trim(), password, remember);
        if (!result.ok) {
          setFormError(result.error);
          setResendAvailable(/подтвержд/i.test(result.error));
          applyLimit(result);
        }
        return;
      }

      if (mode === 'signup') {
        const result = await onSignUp(email.trim(), password, name.trim());
        if (!result.ok) {
          setFormError(result.error);
          applyLimit(result);
        } else if (result.notice) {
          setInfo(result.notice);
          setPassword('');
          setMode('login');
        }
        return;
      }

      if (mode === 'reset') {
        const result = await onReset(email.trim());
        if (!result.ok) {
          setFormError(result.error);
          applyLimit(result);
        } else {
          setInfo(result.notice);
        }
      }
    } catch {
      setFormError('Нет связи с сервером. Проверьте интернет и повторите попытку.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    if (!onGoogle || googleRedirecting || submitting || cooldown > 0) return;
    setFormError('');
    setInfo('');
    setGoogleRedirecting(true);
    try {
      const result = await onGoogle(remember);
      if (result && !result.ok) {
        setFormError(result.error);
        applyLimit(result);
        setGoogleRedirecting(false);
      }
    } catch {
      setFormError('Нет связи с сервером. Проверьте интернет и повторите попытку.');
      setGoogleRedirecting(false);
    }
  }

  async function handleResend() {    if (resending || cooldown > 0) return;
    setResending(true);
    setFormError('');
    setInfo('');
    try {
      const result = await onResend(email.trim());
      if (!result.ok) {
        setFormError(result.error);
        applyLimit(result);
      } else {
        setInfo(result.notice);
        setResendAvailable(false);
      }
    } catch {
      setFormError('Нет связи с сервером. Повторите попытку.');
    } finally {
      setResending(false);
    }
  }

  const submitLabel = submitting
    ? 'Подождите…'
    : cooldown > 0
      ? `Подождите ${cooldown} с`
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
            {mode === 'login' || mode === 'signup' ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="auth-google"
                  onClick={handleGoogle}
                  disabled={submitting || googleRedirecting || cooldown > 0}
                >
                  <GoogleIcon />
                  {googleRedirecting ? 'Перенаправляем…' : 'Продолжить с Google'}
                </Button>
                <div className="auth-divider" role="separator">или</div>
              </>
            ) : null}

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

            {resendAvailable && onResend ? (
              <button
                type="button"
                className="auth-forgot"
                onClick={handleResend}
                disabled={resending || cooldown > 0}
              >
                {resending ? 'Отправляем…' : 'Отправить письмо подтверждения ещё раз'}
              </button>
            ) : null}

            <Button type="submit" variant="primary" className="auth-submit" disabled={submitting || googleRedirecting || cooldown > 0}>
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
