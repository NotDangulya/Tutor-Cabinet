import { afterEach, describe, expect, it, vi } from 'vitest';
import { appRedirectUrl } from '../../src/lib/auth.js';

// Адрес возврата после OAuth и писем должен сохранять путь сборки:
// на GitHub Pages приложение живёт в /<репозиторий>/, и без пути
// браузер после входа попадал в корень домена.
describe('адрес возврата в приложение', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('локально возвращает корень приложения', () => {
    vi.stubEnv('BASE_URL', '/');
    expect(appRedirectUrl()).toBe(`${window.location.origin}/`);
  });

  it('на GitHub Pages сохраняет путь репозитория', () => {
    vi.stubEnv('BASE_URL', '/Tutor-Cabinet/');
    expect(appRedirectUrl()).toBe(`${window.location.origin}/Tutor-Cabinet/`);
  });

  it('добавляет косую черту, если база её не начинается', () => {
    vi.stubEnv('BASE_URL', 'Tutor-Cabinet/');
    expect(appRedirectUrl()).toBe(`${window.location.origin}/Tutor-Cabinet/`);
  });

  it('не содержит пути страницы, только базу сборки', () => {
    vi.stubEnv('BASE_URL', '/Tutor-Cabinet/');
    window.history.replaceState(null, '', '/Tutor-Cabinet/some/page');
    expect(appRedirectUrl()).toBe(`${window.location.origin}/Tutor-Cabinet/`);
    window.history.replaceState(null, '', '/');
  });
});
