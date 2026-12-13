import { useEffect, useState } from 'react';
import App from '../App.jsx';
import LoginPage from './LoginPage.jsx';
import {
  consumeOAuthError,
  ensureSessionExpiry,
  isSessionExpired,
  isSupabaseConfigured,
  loadProfile,
  onAuthChange,
  resendConfirmation,
  restoreSession,
  sendResetEmail,
  signIn,
  signInWithGoogle,
  signOut,
  signUp,
  updateDisplayName,
  updatePassword,
} from '../lib/auth.js';
import { clearCache, prepareBrowserForUser } from '../data/cache.js';

export default function AuthGate() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let alive = true;

    (async () => {
      const oauthError = consumeOAuthError();
      if (oauthError) setNotice(oauthError.message);

      const restored = await restoreSession();
      if (!alive) return;

      if (restored.recovery) {
        setRecovery(true);
        // Убираем токены из адресной строки: они уже в сессии Supabase.
        if (typeof window !== 'undefined' && window.location.hash) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
        setReady(true);
        return;
      }

      if (restored.expired) setNotice('Сессия истекла. Войдите снова.');
      if (restored.session) {
        prepareBrowserForUser(restored.session.user.id);
        ensureSessionExpiry();
        const profile = await loadProfile(restored.session.user);
        if (!alive) return;
        setSession({
          id: restored.session.user.id,
          email: restored.session.user.email || '',
          name: profile.name,
        });
      }
      setReady(true);
    })();

    const unsubscribe = onAuthChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecovery(true);
        setReady(true);
        return;
      }
      if (event === 'SIGNED_OUT') {
        setSession(null);
        setRecovery(false);
        return;
      }
      if (event === 'SIGNED_IN' && nextSession) {
        prepareBrowserForUser(nextSession.user.id);
        ensureSessionExpiry();
        loadProfile(nextSession.user).then((profile) => {
          setSession({
            id: nextSession.user.id,
            email: nextSession.user.email || '',
            name: profile.name,
          });
        }).catch(() => {});
      }
    });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return undefined;
    const timer = setInterval(async () => {
      if (!isSessionExpired()) return;
      await signOut();
      clearCache();
      setSession(null);
      setNotice('Сессия истекла. Войдите снова.');
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [session]);

  async function handleLogin(email, password, remember) {
    const result = await signIn(email, password, remember);
    if (!result.ok) return result;
    prepareBrowserForUser(result.user.id);
    const profile = await loadProfile(result.user);
    setNotice('');
    setSession({
      id: result.user.id,
      email: result.user.email || email,
      name: profile.name,
    });
    return { ok: true };
  }

  async function handleGoogle(remember) {
    const result = await signInWithGoogle(remember);
    return result;
  }

  async function handleSignUp(email, password, name) {    const result = await signUp(email, password, name);
    if (!result.ok) return result;
    if (result.needsConfirmation) return result;
    if (result.user) {
      prepareBrowserForUser(result.user.id);
      const profile = await loadProfile(result.user);
      setSession({
        id: result.user.id,
        email: result.user.email || email,
        name: profile.name,
      });
    }
    return { ok: true };
  }

  async function handleUpdatePassword(password) {
    const result = await updatePassword(password);
    if (!result.ok) return result;
    await signOut();
    clearCache();
    setRecovery(false);
    setSession(null);
    setNotice('Пароль обновлён. Войдите с новым паролем.');
    return { ok: true };
  }

  async function handleLogout() {
    await signOut();
    clearCache();
    setSession(null);
    setRecovery(false);
    setNotice('');
  }

  async function handleRename(name) {
    const result = await updateDisplayName(name);
    if (!result.ok) return result;
    setSession((prev) => (prev ? { ...prev, name: result.name } : prev));
    return { ok: true, name: result.name };
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="auth">
        <header className="auth-topbar">
          <div className="brand">Кабинет репетитора</div>
        </header>
        <main className="auth-main">
          <section className="auth-card">
            <div className="auth-head">
              <div>
                <h1 className="auth-title">Нужна настройка</h1>
                <p className="auth-sub">Приложение не видит ключи Supabase.</p>
              </div>
            </div>
            <div className="auth-notice">
              Скопируйте <code>.env.example</code> в <code>.env.local</code> и заполните
              {' '}<code>VITE_SUPABASE_URL</code> и <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>,
              затем перезапустите <code>start.cmd</code>.
            </div>
            <div className="auth-warning">
              Подробности — в <code>supabase/README.md</code> и <code>SUPABASE_PLAN.md</code>.
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="auth">
        <header className="auth-topbar">
          <div className="brand">Кабинет репетитора</div>
        </header>
        <main className="auth-main">
          <section className="auth-card">
            <div className="auth-head">
              <div>
                <h1 className="auth-title">Кабинет репетитора</h1>
                <p className="auth-sub">Проверяем сессию…</p>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (recovery) {
    return <LoginPage recovery onUpdatePassword={handleUpdatePassword} />;
  }

  if (!session) {
    return (
      <LoginPage
        onLogin={handleLogin}
        onSignUp={handleSignUp}
        onReset={sendResetEmail}
        onResend={resendConfirmation}
        onGoogle={handleGoogle}
        notice={notice}
      />
    );
  }

  return <App session={session} onLogout={handleLogout} onRename={handleRename} />;
}
