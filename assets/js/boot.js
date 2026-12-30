/* Runs in <head>, before anything is drawn: restores the theme and the light or dark choice, so nothing flashes.
   blau.theme holds ready-made CSS, written by Pengaturan > Tampilan in the admin. */
(() => {
  'use strict';
  const read = key => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const sheet = document.createElement('style');
  const apply = () => (sheet.textContent = read('blau.theme') ?? '');
  apply();
  document.head.append(sheet);

  const mode = read('blau.mode');
  if (mode === 'dark' || mode === 'light') document.documentElement.dataset.theme = mode;

  // A theme saved in the admin reaches every open tab right away.
  addEventListener('storage', event => event.key === 'blau.theme' && apply());
  window.Blau = { applyTheme: apply };
})();
