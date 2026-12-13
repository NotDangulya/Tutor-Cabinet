import { useEffect, useState } from 'react';
import App from '../App.jsx';
import LoginPage from './LoginPage.jsx';
import { clearMockSession, loadMockSession, saveMockSession } from '../lib/mockAuth.js';

export default function AuthGate() {
  const [auth, setAuth] = useState(() => loadMockSession());

  useEffect(() => {
    if (!auth.session) return undefined;

    const timer = setInterval(() => {
      if (Date.now() >= Number(auth.session.expiresAt)) {
        clearMockSession();
        setAuth({ session: null, expired: true });
      }
    }, 60 * 1000);

    return () => clearInterval(timer);
  }, [auth.session]);

  function handleLogin(session, remember) {
    if (!saveMockSession(session, remember)) return false;
    setAuth({ session, expired: false });
    return true;
  }

  function handleLogout() {
    clearMockSession();
    setAuth({ session: null, expired: false });
  }

  if (!auth.session) {
    return <LoginPage onLogin={handleLogin} expired={auth.expired} />;
  }

  return <App session={auth.session} onLogout={handleLogout} />;
}
