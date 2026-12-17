/**
 * Unified input: touch (floating joystick, look area, buttons that also steer the camera while held)
 * and keyboard + mouse with pointer lock. Look deltas are delivered in "radians at sensitivity 1".
 */
const TOUCH_LOOK = 0.0052;   // rad per css px at sensitivity 1 (scaled by screen size)
const MOUSE_LOOK = 0.0022;

export class Input {
  constructor({ hud, moveZone, lookZone, stick, onAction }) {
    this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 };
    this.sprint = false; this.walk = false; this.crouchHeld = false;
    this.onAction = onAction; this.enabled = false; this.touchMode = matchMedia('(pointer: coarse)').matches;
    this.stick = stick; this.knob = stick.firstElementChild;
    this.touches = new Map(); // identifier -> {type, x, y, ox, oy, action}
    this.keys = new Set();
    this.bindTouch(moveZone, lookZone, hud);
    this.bindDesktop();
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) { this.move.x = this.move.y = 0; this.look.x = this.look.y = 0; this.touches.clear(); this.stick.classList.remove('on'); this.keys.clear(); }
  }

  scale() { return 900 / Math.max(500, Math.min(innerWidth, 1400)); }

  // ------------------------------------------------------------------ touch
  bindTouch(moveZone, lookZone, hud) {
    const opts = { passive: false };
    moveZone.addEventListener('touchstart', e => {
      e.preventDefault(); this.touchMode = true;
      for (const t of e.changedTouches) {
        if ([...this.touches.values()].some(v => v.type === 'move')) continue;
        this.touches.set(t.identifier, { type: 'move', ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY });
        this.stick.style.left = t.clientX + 'px'; this.stick.style.top = t.clientY + 'px';
        this.stick.classList.add('on'); this.knob.style.transform = 'translate(-50%,-50%)';
      }
    }, opts);
    lookZone.addEventListener('touchstart', e => {
      e.preventDefault(); this.touchMode = true;
      for (const t of e.changedTouches) this.touches.set(t.identifier, { type: 'look', x: t.clientX, y: t.clientY });
    }, opts);
    hud.querySelectorAll('[data-action]').forEach(el => {
      el.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation(); this.touchMode = true;
        const t = e.changedTouches[0];
        const action = el.dataset.action;
        // fire/aim buttons double as look pads (drag while shooting)
        const steer = action === 'fire' || action === 'aim';
        this.touches.set(t.identifier, { type: steer ? 'look' : 'button', x: t.clientX, y: t.clientY, action, el });
        el.classList.add('pressed');
        if (this.enabled) this.onAction(action, true);
      }, opts);
    });
    const move = e => {
      if (!this.touches.size) return;
      let used = false;
      for (const t of e.changedTouches) {
        const s = this.touches.get(t.identifier); if (!s) continue; used = true;
        if (s.type === 'move') {
          let dx = t.clientX - s.ox, dy = t.clientY - s.oy; const len = Math.hypot(dx, dy), cap = 52;
          if (len > cap * 1.6) { s.ox = t.clientX - dx / len * cap * 1.6; s.oy = t.clientY - dy / len * cap * 1.6; this.stick.style.left = s.ox + 'px'; this.stick.style.top = s.oy + 'px'; dx = t.clientX - s.ox; dy = t.clientY - s.oy; }
          const l2 = Math.hypot(dx, dy), k = Math.min(1, l2 / cap);
          const vis = Math.min(l2, cap);
          this.knob.style.transform = `translate(-50%,-50%) translate(${l2 ? dx / l2 * vis : 0}px,${l2 ? dy / l2 * vis : 0}px)`;
          const dead = 0.12, mag = k < dead ? 0 : (k - dead) / (1 - dead);
          this.move.x = l2 ? dx / l2 * mag : 0; this.move.y = l2 ? -dy / l2 * mag : 0;
          this.sprint = mag > 0.92;
        } else if (s.type === 'look') {
          const dx = t.clientX - s.x, dy = t.clientY - s.y;
          if (this.enabled) { const k = TOUCH_LOOK * this.scale(); this.look.x += dx * k; this.look.y += dy * k; }
        }
        s.x = t.clientX; s.y = t.clientY;
      }
      if (used) e.preventDefault();
    };
    const end = e => {
      for (const t of e.changedTouches) {
        const s = this.touches.get(t.identifier); if (!s) continue;
        if (s.type === 'move') { this.move.x = this.move.y = 0; this.sprint = false; this.stick.classList.remove('on'); }
        if (s.action) { s.el.classList.remove('pressed'); if (this.enabled) this.onAction(s.action, false); }
        this.touches.delete(t.identifier);
      }
    };
    window.addEventListener('touchmove', move, opts);
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
    // mouse clicks on HUD buttons (desktop testing of touch UI)
    hud.querySelectorAll('[data-action]').forEach(el => {
      el.addEventListener('mousedown', e => { if (this.touchMode) return; e.stopPropagation(); if (this.enabled) this.onAction(el.dataset.action, true); });
      el.addEventListener('mouseup', e => { if (this.touchMode) return; e.stopPropagation(); if (this.enabled) this.onAction(el.dataset.action, false); });
    });
  }

  // ------------------------------------------------------------------ desktop
  bindDesktop() {
    const keyMap = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
    const updateMove = () => {
      if (this.touchMode && !this.keys.size) return;
      const x = (this.keys.has('r') ? 1 : 0) - (this.keys.has('l') ? 1 : 0), y = (this.keys.has('f') ? 1 : 0) - (this.keys.has('b') ? 1 : 0);
      const l = Math.hypot(x, y) || 1; this.move.x = x / l; this.move.y = y / l; this.sprint = !this.walk && (x || y);
    };
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.code === 'Escape') { this.onAction('pause', true); return; }
      if (!this.enabled) return;
      this.touchMode = false;
      if (keyMap[e.code]) { this.keys.add(keyMap[e.code]); updateMove(); e.preventDefault(); return; }
      if (e.repeat) return;
      const map = { Space: 'jump', KeyR: 'reload', KeyF: 'inspect', KeyG: 'grenade', Digit1: 'slot:ak', Digit2: 'slot:glock', Digit3: 'slot:knife', Digit4: 'slot:awp', Digit5: 'slot:grenade', KeyQ: 'lastWeapon', Tab: 'scoreboard', KeyV: 'aim' };
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { this.walk = true; updateMove(); return; }
      if (e.code === 'ControlLeft' || e.code === 'KeyC') { this.onAction('crouchHold', true); e.preventDefault(); return; }
      if (map[e.code]) { e.preventDefault(); this.onAction(map[e.code], true); }
    });
    addEventListener('keyup', e => {
      if (keyMap[e.code]) { this.keys.delete(keyMap[e.code]); updateMove(); return; }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { this.walk = false; updateMove(); return; }
      if (!this.enabled) return;
      if (e.code === 'ControlLeft' || e.code === 'KeyC') this.onAction('crouchHold', false);
      if (e.code === 'Tab') { e.preventDefault(); this.onAction('scoreboard', false); }
      if (e.code === 'KeyV') this.onAction('aim', false);
    });
    // Chrome may report a large bogus jump on the first events after pointer lock: drop them
    document.addEventListener('pointerlockchange', () => { this.skipMouse = 2; });
    addEventListener('mousemove', e => {
      if (!this.enabled || document.pointerLockElement == null) return;
      if (this.skipMouse > 0) { this.skipMouse--; return; }
      if (Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 350) return;
      this.look.x += e.movementX * MOUSE_LOOK; this.look.y += e.movementY * MOUSE_LOOK;
    });
    addEventListener('mousedown', e => {
      if (!this.enabled || this.touchMode) return;
      if (document.pointerLockElement == null) return;
      if (e.button === 0) this.onAction('fire', true); else if (e.button === 2) this.onAction('aim', true);
    });
    addEventListener('mouseup', e => {
      if (!this.enabled || this.touchMode) return;
      if (e.button === 0) this.onAction('fire', false); else if (e.button === 2) this.onAction('aim', false);
    });
    addEventListener('wheel', e => { if (this.enabled && document.pointerLockElement) this.onAction(e.deltaY > 0 ? 'nextWeapon' : 'prevWeapon', true); }, { passive: true });
    addEventListener('contextmenu', e => { if (this.enabled) e.preventDefault(); });
    addEventListener('blur', () => { this.keys.clear(); this.move.x = this.move.y = 0; if (this.enabled) { this.onAction('fire', false); } });
  }

  consumeLook() { const v = { x: this.look.x, y: this.look.y }; this.look.x = this.look.y = 0; return v; }
}
