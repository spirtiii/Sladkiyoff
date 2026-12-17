import { MAPS, MAP_BY_ID, MODES, DIFFICULTIES } from '../maps/index.js';
import { QUALITY_PRESETS, Settings } from '../settings/Settings.js';
import { ACHIEVEMENTS } from '../settings/Profile.js';
import { OUTFITS } from '../animation/CharacterRig.js';
import { SPECS } from '../weapons/WeaponSystem.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TIPS = [
  'Стреляйте короткими очередями — разброс AK быстро растёт.',
  'Присед уменьшает разброс и делает вас менее заметным.',
  'Боты слышат выстрелы и шаги. Иногда лучше подождать.',
  'AWP убивает с одного попадания в тело — но только в прицеле.',
  'Граната отскакивает от стен: закидывайте её за укрытия.',
  'Удар ножом в спину смертелен.',
  'Держите палец на кнопке огня и ведите прицел — кнопка работает как зона обзора.',
  'Бочки и коробки можно сдвигать и простреливать.',
  'На сложности «Эксперт» боты координируются и заходят с флангов.',
];
const SKINS = { default: 'DEFAULT', redline: 'REDLINE', asimov: 'ASIMOV', tiger: 'TIGER', arctic: 'ARCTIC' };
const WEAPON_ICONS = { ak: 'AK-47', glock: 'GLOCK', awp: 'AWP', knife: 'НОЖ', grenade: 'ГРАНАТА', fall: 'ПАДЕНИЕ' };

export class UI {
  constructor(game) {
    this.game = game; this.settings = game.settings; this.modals = [];
    this.hudEls = {};
    this.buildMenu();
    this.bindGlobal();
    this.applyHudPrefs();
    this.settings.onChange(k => { if (['hudOpacity', 'hudScale', 'leftFire', 'showFps'].includes(k)) this.applyHudPrefs(); });
    $('device-info').textContent = `GPU: ${(game.device.gpu || 'неизвестно').slice(0, 42)} · профиль ${game.device.tier.toUpperCase()}`;
  }

  el(id) { return $(id); }

  // ================================================================ MENU
  buildMenu() {
    const st = this.settings;
    const chips = (root, items, key, onPick) => {
      root.replaceChildren();
      for (const it of items) {
        const b = document.createElement('button'); b.className = 'chip' + (st.get(key) === it.id ? ' active' : '');
        b.textContent = it.name; b.onclick = () => { this.sound('uiClick'); st.set(key, it.id); onPick?.(); this.buildMenu(); };
        b.onmouseenter = () => this.sound('hover');
        root.append(b);
      }
    };
    chips($('mode-chips'), Object.values(MODES), 'mode');
    chips($('diff-chips'), Object.values(DIFFICULTIES), 'difficulty');
    $('mode-desc').textContent = MODES[st.get('mode')].desc;
    const root = $('map-cards'); root.replaceChildren();
    for (const m of MAPS) {
      const b = document.createElement('button');
      b.className = 'map-card' + (st.get('map') === m.id ? ' active' : '');
      b.style.setProperty('--img', `url(./assets/previews/${m.id}.jpg)`);
      b.style.setProperty('--accent', m.accent);
      b.innerHTML = `<i class="art"></i><span class="eyebrow">${esc(m.title)}</span><b>${esc(m.name)}</b><small>${esc(m.desc)}</small>`;
      b.onclick = () => { this.sound('uiClick'); st.set('map', m.id); this.buildMenu(); };
      b.onmouseenter = () => this.sound('hover');
      root.append(b);
    }
    $('operator-name').textContent = OUTFITS[st.get('character')]?.label || 'ОПЕРАТОР';
    $('skin-name').textContent = 'СКИН AK: ' + (SKINS[st.get('skin')] || 'DEFAULT');
    const p = this.game.profile; const lvl = p.level; const cur = 120 * (lvl - 1) ** 2, next = 120 * lvl ** 2;
    $('lvl').textContent = lvl; $('xpfill').style.width = Math.min(100, (p.data.xp - cur) / (next - cur) * 100) + '%';
  }

  showMenu() {
    this.hideAllScreens();
    $('menu').classList.remove('hidden');
    $('boot').classList.add('gone');
    this.buildMenu();
  }
  hideAllScreens() { for (const id of ['menu', 'loading', 'results']) $(id).classList.add('hidden'); }

  bindGlobal() {
    $('play').onclick = () => { this.sound('confirm'); this.game.audio.init(); this.requestFullscreenMobile(); this.game.startMatch(); };
    $('fullscreen').onclick = () => this.toggleFullscreen();
    document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { this.game.audio.init(); this.open(b.dataset.open); }));
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => this.closeTopModal()));
    document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m && m.id !== 'pause') this.closeTopModal(); }));
    $('pause-btn').addEventListener('click', () => this.game.pause(true));
    $('pause-btn').addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); this.game.pause(true); }, { passive: false });
    $('resume').onclick = () => { this.sound('uiClick'); this.game.pause(false); };
    $('to-menu').onclick = () => { this.sound('back'); this.game.toMenu(); };
    $('again').onclick = () => { this.sound('confirm'); $('results').classList.add('hidden'); this.game.startMatch(); };
    $('res-menu').onclick = () => { this.sound('back'); this.game.toMenu(); };
    // first gesture unlocks audio + starts menu music
    const unlock = () => { this.game.audio.init(); if (this.game.state === 'menu' && !this.game.audio.ambient) this.game.audio.startAmbience('menu'); };
    addEventListener('pointerdown', unlock, { once: false });
    addEventListener('keydown', unlock, { once: true });
    // canvas click re-locks pointer on desktop
    document.getElementById('game').addEventListener('click', () => this.game.lockPointer());
    $('look-zone').addEventListener('click', () => this.game.lockPointer());
  }

  sound(n) { this.game.audio.play(n, { bus: 'ui', volume: n === 'hover' ? 0.25 : 0.5, jitter: 0.01 }); }

  isMobile() { return this.game.device.mobile; }
  requestFullscreenMobile() { if (this.isMobile() && !document.fullscreenElement) this.toggleFullscreen(true); }
  toggleFullscreen(forceOn) {
    const d = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      (d.requestFullscreen?.({ navigationUI: 'hide' }) || d.webkitRequestFullscreen?.())?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    } else if (!forceOn) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
  }

  // ================================================================ MODALS
  open(name) {
    const m = $('modal-' + name) || $(name); if (!m) return;
    this.sound('uiClick');
    if (name === 'settings') this.renderSettings();
    if (name === 'stats') this.renderStats();
    if (name === 'achievements') this.renderAchievements();
    if (name === 'character') this.renderCharacter();
    m.classList.remove('hidden'); this.modals.push(m);
  }
  isOpen(name) { return !$('modal-' + name)?.classList.contains('hidden'); }
  closeTopModal() {
    const m = this.modals.pop(); if (!m) return false;
    m.classList.add('hidden'); this.sound('back'); this.buildMenu();
    return true;
  }

  renderSettings(tab = this.settingsTab || 'graphics') {
    this.settingsTab = tab;
    const st = this.settings, tabs = { graphics: 'ГРАФИКА', audio: 'ЗВУК', controls: 'УПРАВЛЕНИЕ', hud: 'ИНТЕРФЕЙС' };
    const tr = $('settings-tabs'); tr.replaceChildren();
    for (const [k, v] of Object.entries(tabs)) { const b = document.createElement('button'); b.className = 'tab' + (k === tab ? ' active' : ''); b.textContent = v; b.onclick = () => { this.sound('uiClick'); this.renderSettings(k); }; tr.append(b); }
    const body = $('settings-body'); body.replaceChildren();
    const row = (label, control, hint) => { const r = document.createElement('div'); r.className = 'set-row'; r.innerHTML = `<div><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</div>`; r.append(control); body.append(r); };
    const slider = (key, min, max, step, fmt = v => v) => {
      const w = document.createElement('div'); w.className = 'slider';
      const i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = st.get(key);
      const o = document.createElement('output'); o.textContent = fmt(+i.value);
      i.oninput = () => { o.textContent = fmt(+i.value); st.set(key, +i.value); };
      w.append(i, o); return w;
    };
    const toggle = key => { const b = document.createElement('button'); b.className = 'toggle' + (st.get(key) ? ' on' : ''); b.innerHTML = '<i></i>'; b.onclick = () => { st.set(key, !st.get(key)); b.classList.toggle('on', st.get(key)); this.sound('uiClick'); }; return b; };
    const seg = (key, opts) => {
      const w = document.createElement('div'); w.className = 'seg';
      for (const [v, l] of opts) { const b = document.createElement('button'); b.textContent = l; b.className = st.get(key) === v ? 'active' : ''; b.onclick = () => { st.set(key, v); [...w.children].forEach(c => c.classList.remove('active')); b.classList.add('active'); this.sound('uiClick'); }; w.append(b); }
      return w;
    };
    const pct = v => Math.round(v * 100) + '%';
    if (tab === 'graphics') {
      row('Качество', seg('quality', [['auto', 'АВТО'], ...Object.entries(QUALITY_PRESETS).map(([k, p]) => [k, p.label])]), `Сейчас: ${QUALITY_PRESETS[this.game.effectiveQuality()].label}. Пресеты меняют тени, AO, bloom, DOF, сглаживание, текстуры, свет и частицы.`);
      row('Автоподстройка', toggle('autoAdjust'), 'Снижать графику при падении FPS (в режиме АВТО)');
      row('Масштаб рендера', slider('renderScale', 0.5, 1, 0.05, pct), 'Меньше — быстрее');
      row('Поле зрения (FOV)', slider('fov', 80, 120, 1, v => v + '°'));
      row('Яркость', slider('brightness', 0.7, 1.4, 0.05, pct));
      row('Bloom', slider('bloomStrength', 0, 1.2, 0.05, pct), 'Свечение ярких источников (Высокая/Ультра)');
      row('Показывать FPS', toggle('showFps'));
    } else if (tab === 'audio') {
      row('Общая громкость', slider('masterVolume', 0, 1, 0.05, pct));
      row('Эффекты', slider('sfxVolume', 0, 1, 0.05, pct));
      row('Музыка', slider('musicVolume', 0, 1, 0.05, pct));
      row('Интерфейс', slider('uiVolume', 0, 1, 0.05, pct));
    } else if (tab === 'controls') {
      row('Чувствительность', slider('sensitivity', 0.2, 3, 0.05, v => v.toFixed(2)));
      row('Чувствительность в прицеле', slider('adsSensitivity', 0.2, 1.5, 0.05, v => v.toFixed(2)));
      row('Сглаживание обзора (сенсор)', slider('lookSmoothing', 0, 0.9, 0.05, pct), 'Убирает дрожание при свайпах');
      row('Инверсия по вертикали', toggle('invertY'));
      row('Вибрация', toggle('vibration'));
      row('Левая кнопка огня', toggle('leftFire'));
      row('Длительность матча', seg('matchMinutes', [[3, '3 мин'], [5, '5 мин'], [8, '8 мин'], [12, '12 мин']]));
    } else {
      row('Прозрачность HUD', slider('hudOpacity', 0.3, 1, 0.05, pct));
      row('Размер кнопок', slider('hudScale', 0.75, 1.3, 0.05, pct));
      const reset = document.createElement('button'); reset.className = 'btn-ghost danger'; reset.textContent = 'СБРОСИТЬ ВСЁ';
      reset.onclick = () => { st.reset(); this.renderSettings(tab); this.sound('back'); };
      row('Настройки по умолчанию', reset);
    }
  }

  renderStats() {
    const s = this.game.profile.stats, h = this.game.profile.data.history;
    const kd = s.deaths ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
    const acc = s.shots ? Math.round(s.hits / s.shots * 100) + '%' : '—';
    const fav = Object.entries(s.weaponKills).sort((a, b) => b[1] - a[1])[0];
    const cards = [['УБИЙСТВА', s.kills], ['СМЕРТИ', s.deaths], ['K/D', kd], ['ТОЧНОСТЬ', acc], ['В ГОЛОВУ', s.headshots], ['МАТЧИ', s.matches], ['ПОБЕДЫ', s.wins], ['ЛУЧШАЯ СЕРИЯ', s.bestStreak], ['ВРЕМЯ В БОЮ', Math.round(s.playTime / 60) + ' мин'], ['ЛЮБИМОЕ', fav ? WEAPON_ICONS[fav[0]] || fav[0] : '—']];
    const hist = h.length ? h.map(m => `<tr class="${m.won ? 'win' : 'loss'}"><td>${m.won ? 'ПОБЕДА' : 'ПОРАЖ.'}</td><td>${esc(m.mapName)}</td><td>${esc(MODES[m.mode]?.short || m.mode)}</td><td>${m.kills}/${m.deaths}</td><td>${esc(m.score)}</td><td>+${m.xp}</td><td>${new Date(m.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })}</td></tr>`).join('') : '<tr><td colspan="7" class="hint">Сыграйте первый матч</td></tr>';
    $('stats-body').innerHTML = `<div class="stat-grid">${cards.map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('')}</div>
      <h3>ПОСЛЕДНИЕ МАТЧИ</h3><table class="history"><thead><tr><th>ИТОГ</th><th>КАРТА</th><th>РЕЖИМ</th><th>У/С</th><th>СЧЁТ</th><th>XP</th><th>ДАТА</th></tr></thead><tbody>${hist}</tbody></table>`;
  }

  renderAchievements() {
    const got = this.game.profile.data.achievements;
    $('ach-body').innerHTML = ACHIEVEMENTS.map(a => `<div class="ach ${got[a.id] ? 'got' : ''}"><i>${a.icon}</i><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`).join('');
  }

  renderCharacter() {
    const st = this.settings, body = $('char-body');
    const outfits = Object.entries(OUTFITS).map(([k, o]) => `<button class="swatch ${st.get('character') === k ? 'active' : ''}" data-outfit="${k}"><i style="background:linear-gradient(135deg,#${o.cloth.toString(16).padStart(6, '0')},#${o.vest.toString(16).padStart(6, '0')})"></i>${o.label}</button>`).join('');
    const skins = Object.entries(SKINS).map(([k, l]) => `<button class="swatch skin-${k} ${st.get('skin') === k ? 'active' : ''}" data-skin="${k}"><i></i>${l}</button>`).join('');
    body.innerHTML = `<label>ЭКИПИРОВКА</label><div class="swatches">${outfits}</div><label>СКИН ОРУЖИЯ</label><div class="swatches">${skins}</div><p class="hint">Экипировку носят и ваши союзники в командном бою.</p>`;
    body.querySelectorAll('[data-outfit]').forEach(b => b.onclick = () => { st.set('character', b.dataset.outfit); this.sound('confirm'); this.renderCharacter(); this.buildMenu(); });
    body.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => { st.set('skin', b.dataset.skin); this.sound('confirm'); this.renderCharacter(); this.buildMenu(); });
  }

  setQualityLabel() { /* reflected inside settings panel */ }

  // ================================================================ LOADING
  showLoading(map, mode) {
    this.hideAllScreens();
    const l = $('loading'); l.classList.remove('hidden');
    $('loading-art').style.backgroundImage = `linear-gradient(90deg,#080b0fee 0%,#080b0f88 45%,#080b0f22 100%),url(./assets/previews/${map.id}.jpg)`;
    $('loading-map').textContent = map.name; $('loading-title').textContent = map.title; $('loading-mode').textContent = mode.name + ' · ' + DIFFICULTIES[this.settings.get('difficulty')].name;
    $('tip').textContent = '💡 ' + TIPS[Math.floor(Math.random() * TIPS.length)];
    this.progress(0, 'Подготовка');
  }
  progress(p, stage) {
    $('progress').style.width = Math.round(p * 100) + '%';
    $('progress-text').textContent = `ЗАГРУЗКА ${Math.round(p * 100)}%`;
    if (stage) $('progress-stage').textContent = stage;
  }
  hideLoading() { $('loading').classList.add('hidden'); }

  // ================================================================ HUD
  hud(show) {
    $('hud').classList.toggle('hidden', !show);
    document.body.classList.toggle('in-game', show);
    if (show) {
      const m = this.game.mode;
      $('scorebar').classList.toggle('ffa', m.id !== 'tdm');
      $('label-a').textContent = m.id === 'tdm' ? 'КОБРА' : m.id === 'ffa' ? 'ВЫ' : 'УБИЙСТВА';
      $('label-b').textContent = m.id === 'tdm' ? 'ФЕНИКС' : m.id === 'ffa' ? 'ЛИДЕР' : '';
      $('killfeed').replaceChildren(); $('respawn').classList.add('hidden');
      document.body.classList.toggle('touch', this.game.input.touchMode);
    }
  }
  applyHudPrefs() {
    const st = this.settings, r = document.documentElement.style;
    r.setProperty('--hud-opacity', st.get('hudOpacity')); r.setProperty('--hud-scale', st.get('hudScale'));
    $('left-fire').style.display = st.get('leftFire') ? '' : 'none';
    $('fps').classList.toggle('hidden', !st.get('showFps'));
  }
  slots(type) {
    document.querySelectorAll('#slots button').forEach(b => b.classList.toggle('active', b.dataset.weapon === type));
    $('weapon-name').textContent = SPECS[type]?.name || type;
  }
  toast(t) {
    const e = $('toast'); e.textContent = t; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show');
    clearTimeout(this._toastT); this._toastT = setTimeout(() => e.classList.remove('show'), 1800);
  }
  bigMessage(text, cls) {
    const e = $('big-message'); e.textContent = text; e.className = ''; void e.offsetWidth; e.className = 'show ' + cls;
    clearTimeout(this._bigT); this._bigT = setTimeout(() => { e.className = ''; }, cls === 'countdown' ? 700 : 1600);
  }
  hit(head, kill) {
    const e = $('hitmarker'); e.className = ''; void e.offsetWidth; e.className = 'show' + (head ? ' head' : '') + (kill ? ' kill' : '');
  }
  damage(angle, amount) {
    const v = $('damage-vignette'); v.style.opacity = Math.min(1, 0.35 + amount / 60); clearTimeout(this._dv); this._dv = setTimeout(() => v.style.opacity = 0, 220);
    if (angle === null) return;
    const d = document.createElement('i'); d.style.transform = `rotate(${-angle}rad)`;
    $('dmg-indicators').append(d); setTimeout(() => d.remove(), 1100);
  }
  killConfirm(name, head, streak, weapon) {
    const e = $('kill-confirm');
    e.innerHTML = `<b>${head ? '◎ ' : ''}УСТРАНЁН</b><span>${esc(name)}</span><em>+${100 + (head ? 25 : 0)}</em>`;
    e.className = ''; void e.offsetWidth; e.className = 'show';
    const names = { 2: 'ДВОЙНОЕ УБИЙСТВО', 3: 'ТРОЙНОЕ', 5: 'НЕУДЕРЖИМЫЙ', 7: 'БЕЗУМИЕ', 10: 'ЛЕГЕНДА' };
    if (names[streak]) { const s = $('streak'); s.textContent = names[streak]; s.className = ''; void s.offsetWidth; s.className = 'show'; }
  }
  killfeed(killer, victim, weapon, head) {
    const g = this.game, me = g.player;
    const cls = c => !c ? '' : c.isPlayer ? 'me' : (g.mode.id === 'tdm' ? (c.team === me.team ? 'ally' : 'enemy') : 'enemy');
    const d = document.createElement('div'); d.className = 'kf' + (killer?.isPlayer || victim.isPlayer ? ' mine' : '');
    d.innerHTML = killer && killer !== victim ? `<span class="${cls(killer)}">${esc(killer.name)}</span><em>${WEAPON_ICONS[weapon] || weapon}${head ? ' ◎' : ''}</em><span class="${cls(victim)}">${esc(victim.name)}</span>` : `<em>${WEAPON_ICONS[weapon] || '✖'}</em><span class="${cls(victim)}">${esc(victim.name)}</span>`;
    const f = $('killfeed'); f.prepend(d); while (f.children.length > 5) f.lastChild.remove();
    setTimeout(() => d.classList.add('fade'), 4500); setTimeout(() => d.remove(), 5200);
  }
  feedLine(text, cls) { const d = document.createElement('div'); d.className = 'kf radio ' + cls; d.textContent = text; const f = $('killfeed'); f.prepend(d); setTimeout(() => d.remove(), 3000); }
  respawn(t, killer) {
    const r = $('respawn');
    if (t === null) { r.classList.add('hidden'); return; }
    r.classList.remove('hidden');
    if (killer !== undefined) $('killer-name').textContent = killer || '—';
    $('respawn-t').textContent = Math.ceil(t);
  }
  pause(on) {
    $('pause').classList.toggle('hidden', !on);
    if (on) this.modals.push($('pause')); else this.modals = this.modals.filter(m => m.id !== 'pause');
  }
  scoreboard(show) {
    $('scoreboard').classList.toggle('hidden', !show);
    if (show) this.renderScoreboard($('sb-body'));
  }
  renderScoreboard(tbody, rank = false) {
    const g = this.game, me = g.player;
    tbody.innerHTML = g.scoreboard().map((r, i) => `<tr class="${r.isPlayer ? 'me' : g.mode.id === 'tdm' ? (r.team === me.team ? 'ally' : 'enemy') : ''}">${rank ? `<td>${i + 1}</td>` : ''}<td>${esc(r.name)}${r.persona && !r.isPlayer ? `<small> ${esc(r.persona)}</small>` : ''}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.hs}</td></tr>`).join('');
  }
  fps(v) { if (this.settings.get('showFps')) { this._fpsT = (this._fpsT || 0) + 1; if (this._fpsT % 20 === 0) $('fps').textContent = `${Math.round(v)} FPS · ${QUALITY_PRESETS[this.game.effectiveQuality()].label}`; } }

  updateHud(dt) {
    const g = this.game, p = g.player, w = g.weapon;
    const set = (id, v) => { if (this.hudEls[id] !== v) { this.hudEls[id] = v; $(id).textContent = v; } };
    set('hp', Math.max(0, Math.ceil(p.hp))); set('armor', Math.max(0, Math.ceil(p.armor)));
    const hpPct = Math.max(0, p.hp) + '%'; if (this.hudEls.hpbar !== hpPct) { this.hudEls.hpbar = hpPct; $('hpbar').style.width = hpPct; $('hpbar').classList.toggle('low', p.hp < 35); }
    const sp = w.spec, a = w.mag;
    set('ammo-mag', w.type === 'knife' ? '∞' : a.mag); set('ammo-res', w.type === 'knife' ? '' : w.type === 'grenade' ? '' : a.reserve);
    set('nades', w.ammo.grenade.mag);
    document.querySelector('.hud-br .ammo').classList.toggle('low', sp.mag > 0 && a.mag <= sp.mag * 0.2 && w.type !== 'grenade');
    // scores & timer
    if (g.mode.id === 'tdm') { set('score-a', g.scores.A); set('score-b', g.scores.B); }
    else if (g.mode.id === 'ffa') { set('score-a', p.kills); set('score-b', Math.max(...g.combatants.map(c => c.kills))); }
    else { set('score-a', p.kills); set('score-b', ''); }
    const t = g.mode.id === 'training' ? g.elapsed : g.matchTime;
    set('timer', `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);
    // dynamic crosshair
    const spread = w.currentSpread(p);
    const gap = Math.round(5 + spread * 900);
    if (this.hudEls.gap !== gap) { this.hudEls.gap = gap; document.documentElement.style.setProperty('--gap', gap + 'px'); }
    const scoped = w.scoped;
    if (this.hudEls.scoped !== scoped) { this.hudEls.scoped = scoped; $('scope').classList.toggle('hidden', !scoped); $('crosshair').classList.toggle('hidden', scoped || w.type === 'awp'); }
    $('crosshair').classList.toggle('hidden', scoped || (w.type === 'awp' && !scoped));
    $('btn-aim').classList.toggle('active', w.aiming);
    $('btn-crouch').classList.toggle('active', p.crouchWanted);
    if (this._touch !== g.input.touchMode) { this._touch = g.input.touchMode; document.body.classList.toggle('touch', this._touch); }
    this.minimap(dt);
  }

  minimap(dt) {
    this._mmT = (this._mmT || 0) + dt; if (this._mmT < 0.1) return; this._mmT = 0;
    const g = this.game, c = $('minimap'), x = c.getContext('2d'), W = c.width, p = g.player;
    const R = 32, s = W / 2 / R;
    x.clearRect(0, 0, W, W);
    x.save(); x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 1, 0, 7); x.clip();
    x.fillStyle = 'rgba(8,12,16,0.72)'; x.fillRect(0, 0, W, W);
    x.translate(W / 2, W / 2); x.rotate(p.yaw);
    // walls from nav grid (cached image)
    if (!this._navImg || this._navMap !== g.map) this.buildNavImage();
    const n = g.nav;
    x.globalAlpha = 0.9; x.imageSmoothingEnabled = false;
    x.drawImage(this._navImg, (n.minX - p.pos.x) * s, (n.minZ - p.pos.z) * s, n.w * n.cell * s, n.h * n.cell * s);
    x.globalAlpha = 1;
    for (const o of g.combatants) {
      if (o.isPlayer || !o.alive) continue;
      const ally = g.mode.id === 'tdm' && o.team === p.team;
      const spotted = !ally && g.time - (g.intel[p.team]?.get(o.id)?.time ?? -99) < 2.5;
      const firing = !ally && o.cooldown > -0.4 && o.visible && o.target === p;
      if (!ally && !spotted && !firing) continue;
      x.fillStyle = ally ? '#59e4ff' : '#ff4b3a';
      x.beginPath(); x.arc((o.pos.x - p.pos.x) * s, (o.pos.z - p.pos.z) * s, 3.6, 0, 7); x.fill();
    }
    x.restore();
    x.fillStyle = '#ffd24a'; x.beginPath(); x.moveTo(W / 2, W / 2 - 7); x.lineTo(W / 2 - 5, W / 2 + 5); x.lineTo(W / 2 + 5, W / 2 + 5); x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.25)'; x.lineWidth = 1.5; x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 1, 0, 7); x.stroke();
  }
  buildNavImage() {
    const n = this.game.nav, c = document.createElement('canvas'); c.width = n.w; c.height = n.h;
    const x = c.getContext('2d'), img = x.createImageData(n.w, n.h);
    for (let i = 0; i < n.w * n.h; i++) { const b = n.blocked[i]; img.data[i * 4] = b ? 150 : 40; img.data[i * 4 + 1] = b ? 160 : 48; img.data[i * 4 + 2] = b ? 170 : 56; img.data[i * 4 + 3] = b ? 230 : 120; }
    x.putImageData(img, 0, 0);
    this._navImg = c; this._navMap = this.game.map;
  }

  // ================================================================ RESULTS
  results(r) {
    this.hud(false); this.scoreboard(false);
    const el = $('results'); el.classList.remove('hidden');
    el.classList.toggle('won', r.won);
    $('res-mode').textContent = `${r.modeName} · ${r.mapName} · ${DIFFICULTIES[r.difficulty]?.name || ''}`;
    $('res-title').textContent = r.mode === 'training' ? 'ТРЕНИРОВКА ЗАВЕРШЕНА' : r.won ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ';
    $('res-sub').textContent = r.mode === 'tdm' ? `Счёт ${r.score}` : r.mode === 'ffa' ? `Ваши убийства: ${r.kills}` : `Время: ${Math.floor(r.duration / 60)}:${String(r.duration % 60).padStart(2, '0')}`;
    const acc = r.shots ? Math.round(r.hits / r.shots * 100) : 0;
    $('res-stats').innerHTML = [['УБИЙСТВА', r.kills], ['СМЕРТИ', r.deaths], ['K/D', r.deaths ? (r.kills / r.deaths).toFixed(2) : r.kills], ['В ГОЛОВУ', r.headshots], ['ТОЧНОСТЬ', acc + '%'], ['СЕРИЯ', r.bestStreak]].map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('');
    const tb = $('res-board'); this.renderScoreboard(tb, true);
    $('res-xp').textContent = '+' + r.xp; $('res-level').textContent = 'УР. ' + r.level;
    const p = this.game.profile, lvl = p.level, cur = 120 * (lvl - 1) ** 2, next = 120 * lvl ** 2;
    $('res-xpfill').style.width = '0%'; setTimeout(() => { $('res-xpfill').style.width = Math.min(100, (p.data.xp - cur) / (next - cur) * 100) + '%'; }, 300);
    $('res-ach').innerHTML = r.unlocked.map(a => `<div class="ach got pop"><i>${a.icon}</i><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`).join('');
    if (r.unlocked.length) setTimeout(() => this.game.audio.play('levelup', { bus: 'ui', volume: 0.5 }), 900);
  }
}
