// SLADKIYOFF 2.0 — bootstrap: boot screen, global error handling, game start.
const boot = document.getElementById('boot');
const bar = document.getElementById('boot-bar');
const msg = document.getElementById('boot-msg');

function fail(text) {
  boot.classList.remove('gone'); boot.classList.add('error');
  msg.textContent = 'Ошибка запуска: ' + text + '. Обновите страницу или попробуйте другой браузер.';
}

let started = false;
addEventListener('error', e => { console.error(e.error || e.message); if (!started) fail(e.message || 'неизвестная ошибка'); });
addEventListener('unhandledrejection', e => { console.error(e.reason); if (!started) fail(String(e.reason?.message || e.reason)); });

// block browser gestures that would scroll / zoom the page during play
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll, .tab-body, .menu-col, #results, input[type=range]')) e.preventDefault(); }, { passive: false });

function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2')); } catch { return false; }
}

(async () => {
  if (!webglAvailable()) { fail('браузер не поддерживает WebGL 2'); return; }
  bar.style.width = '35%'; msg.textContent = 'Загрузка движка…';
  const { Game } = await import('./core/Game.js');
  bar.style.width = '80%'; msg.textContent = 'Подготовка мира…';
  await Promise.race([document.fonts?.ready, new Promise(r => setTimeout(r, 1500))]).catch(() => {});
  const game = new Game();
  started = true;
  bar.style.width = '100%';
  window.__game = game; // handy for debugging from the console
})().catch(e => fail(e?.message || String(e)));
