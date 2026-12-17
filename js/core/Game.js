import * as THREE from 'three';
import { Settings, QUALITY_PRESETS } from '../settings/Settings.js';
import { Profile } from '../settings/Profile.js';
import { AssetManager } from '../assets/AssetManager.js';
import { MaterialLibrary } from '../assets/MaterialLibrary.js';
import { GameRenderer } from '../render/Renderer.js';
import { Physics, Projectile } from '../physics/Physics.js';
import { MapBuilder } from '../maps/MapBuilder.js';
import { MAP_BY_ID, MODES } from '../maps/index.js';
import { NavGrid } from '../ai/NavGrid.js';
import { Bot, BOT_NAMES } from '../ai/BotAI.js';
import { Player } from '../player/Player.js';
import { WeaponSystem } from '../weapons/WeaponSystem.js';
import { Effects, Atmosphere } from '../effects/Effects.js';
import { AudioEngine } from '../audio/AudioEngine.js';
import { Input } from '../input/Input.js';
import { UI } from '../ui/UI.js';
import { Showcase } from '../ui/Showcase.js';
import { PerfMonitor, detectTier } from '../optimization/PerfMonitor.js';
import { OUTFITS } from '../animation/CharacterRig.js';

const _v = new THREE.Vector3(), _m = new THREE.Matrix4();
const ALLY_OUTFIT = 'operator';

export class Game {
  constructor() {
    this.settings = new Settings(); this.profile = new Profile();
    this.device = detectTier();
    this.time = 0; this.state = 'menu'; this.matchActive = false;
    this.scene = new THREE.Scene(); this.viewScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 400);
    this.camera.rotation.order = 'YXZ';
    this.gfx = new GameRenderer(document.getElementById('game'), this.settings, this.device.tier);
    this.renderer = this.gfx.renderer;
    this.assets = new AssetManager(this.renderer);
    this.materials = new MaterialLibrary(this.assets);
    this.physics = new Physics();
    this.audio = new AudioEngine(this.settings);
    this.perf = new PerfMonitor();
    this.perf.onDowngrade = (q, resOnly) => this.autoDowngrade(q, resOnly);
    this.ui = new UI(this);
    this.input = new Input({ hud: document.getElementById('hud'), moveZone: document.getElementById('move-zone'), lookZone: document.getElementById('look-zone'), stick: document.getElementById('joystick'), onAction: (a, on) => this.action(a, on) });
    this.combatants = []; this.bots = []; this.grenades = []; this.intel = { A: new Map(), B: new Map() };
    this.quality = QUALITY_PRESETS[this.effectiveQuality()];
    this.showcase = new Showcase(this);
    this.settings.onChange((k) => this.onSetting(k));
    addEventListener('resize', () => this.resize());
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.state === 'playing' && !this.input.touchMode && !this.ui.isOpen('settings')) this.pause(true); });
    this.last = performance.now();
    this.frameBound = t => this.frame(t);
    requestAnimationFrame(this.frameBound);
    this.ui.showMenu();
  }

  effectiveQuality() { const q = this.settings.get('quality'); return q === 'auto' ? (this.autoQ || this.device.tier) : q; }

  onSetting(k) {
    if (['masterVolume', 'sfxVolume', 'musicVolume', 'uiVolume'].includes(k)) this.audio.applyVolumes();
    if (['quality', 'renderScale'].includes(k)) { this.autoQ = null; this.gfx.scale = 1; this.applyQuality(true); }
    if (k === 'brightness' && this.map) this.gfx.setExposure(this.map.exposure);
    if (k === 'autoAdjust') this.perf.enabled = this.settings.get('autoAdjust');
    if (k === 'skin' || k === 'character') { this.weapon?.buildModels(this.settings.get('skin'), OUTFITS[this.settings.get('character')]); this.showcase.refresh(); }
  }

  applyQuality(reloadTextures = false) {
    const name = this.effectiveQuality();
    const q = this.quality = QUALITY_PRESETS[name];
    this.assets.setAnisotropy(Math.min(q.anisotropy, this.gfx.maxAnisotropy));
    this.gfx.apply(name, this.scene, this.viewScene, this.camera);
    if (this.sun) { this.sun.castShadow = q.shadows; this.sun.shadow.radius = q.softShadows ? 3 : 1; this.sun.shadow.mapSize.set(q.shadowMap || 512, q.shadowMap || 512); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.materials.setEnvReflections(q.envReflections);
    if (this.camera) { this.camera.far = q.drawDistance; this.camera.updateProjectionMatrix(); }
    if (reloadTextures && this.map) this.materials.load([...this.builder.usedMaterials], q);
    this.ui.setQualityLabel(name, this.settings.get('quality') === 'auto');
  }

  autoDowngrade(q, resOnly) {
    if (this.settings.get('quality') !== 'auto' || !this.settings.get('autoAdjust')) return;
    if (resOnly) { if (this.gfx.scale > 0.6) { this.gfx.scale -= 0.15; this.applyQuality(); this.ui.toast('Разрешение снижено для плавности'); } return; }
    this.autoQ = q; this.applyQuality(true);
    this.ui.toast(`Графика: ${QUALITY_PRESETS[q].label} (авто)`);
  }

  resize() { this.gfx.resize(); this.showcase.resize(); }

  // ================================================================== MAP LOADING
  async loadMap(id) {
    const def = MAP_BY_ID[id];
    this.unloadMap();
    const q = this.quality;
    this.assets.resetProgress();
    this.assets.onProgress = p => this.ui.progress(p * 0.6, 'Загрузка текстур и окружения');
    this.ui.progress(0.02, 'Подготовка');
    // textures + environment in parallel (lazy: only what this map needs)
    const envP = this.assets.environment(`./assets/sky/${def.env}.hdr`, `./assets/sky/${def.sky}.jpg`);
    await this.materials.load(def.materials, q);
    const { env, background } = await envP;
    // free textures of the previous map
    const keep = new Set(def.materials.flatMap(n => { const d = MaterialLibrary.def(n); return d?.tex ? ['diff', 'nor', 'arm'].map(k => new URL(`./assets/textures/${d.tex}/${k}.jpg`, location.href).href) : []; }));
    for (const url of this.assets.textures.keys()) if (url.includes('/textures/') && !keep.has(new URL(url, location.href).href)) { this.assets.textures.get(url).dispose(); this.assets.textures.delete(url); this.assets.cache.delete(url); }
    this.ui.progress(0.62, 'Строительство карты');
    await nextFrame();
    // scene setup
    const s = this.scene;
    s.background = background || new THREE.Color(def.fog.color);
    s.backgroundIntensity = def.skyIntensity; s.backgroundBlurriness = 0;
    s.environment = env; s.environmentIntensity = def.envIntensity;
    this.viewScene.environment = env; this.viewScene.environmentIntensity = Math.max(0.6, def.envIntensity);
    s.fog = new THREE.FogExp2(def.fog.color, def.fog.density * (q.drawDistance < 100 ? 1.4 : 1));
    const sun = this.sun = new THREE.DirectionalLight(def.sun.color, def.sun.intensity);
    const dir = _v.set(...def.sun.dir).normalize();
    const B = def.bounds, cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2, ext = Math.max(B.maxX - B.minX, B.maxZ - B.minZ) * 0.75;
    sun.position.set(cx + dir.x * 80, dir.y * 80, cz + dir.z * 80); sun.target.position.set(cx, 0, cz);
    sun.castShadow = q.shadows; sun.shadow.mapSize.set(q.shadowMap || 512, q.shadowMap || 512);
    Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 200 });
    sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.5;
    s.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight(def.hemi.sky, def.hemi.ground, def.hemi.intensity); s.add(hemi);
    const vs = this.viewScene; vs.clear();
    const vSun = new THREE.DirectionalLight(def.sun.color, def.sun.intensity * 0.55); vSun.position.copy(dir); vs.add(vSun, new THREE.HemisphereLight(def.hemi.sky, def.hemi.ground, 0.9));
    this.mapLights = [sun, sun.target, hemi];
    // geometry
    this.physics.clear(); this.physics.bounds = { ...def.bounds }; this.physics.groundSurface = def.groundSurface;
    const b = this.builder = new MapBuilder({ scene: s, physics: this.physics, materials: this.materials, quality: q, seed: def.id.length * 977 });
    def.build(b);
    b.finalize();
    this.map = { def, pois: b.pois, spawns: b.spawns, zones: b.zones, root: b.root };
    // make sure late-added materials (props) have textures too
    await this.materials.load([...b.usedMaterials], q);
    this.ui.progress(0.82, 'Навигация ИИ');
    await nextFrame();
    this.nav = new NavGrid(this.physics, def.bounds, 1);
    this.effects = new Effects(s, this.materials.textures, q);
    this.atmosphere = new Atmosphere(s, this.materials.textures, q, def);
    this.gfx.setGrade(def.grade); this.gfx.setExposure(def.exposure);
    this.applyQuality();
    this.ui.progress(0.9, 'Компиляция шейдеров');
    await nextFrame();
    // pre-compile every shader so the first seconds of play never stutter
    this.camera.position.set(cx, 2, cz);
    try { await this.renderer.compileAsync(s, this.camera); await this.renderer.compileAsync(this.viewScene, this.camera); } catch (e) { console.warn('compile', e); }
    this.ui.progress(1, 'Готово');
    if (this.assets.failed.length) this.ui.toast(`Резервные материалы: ${this.assets.failed.length}`);
  }

  unloadMap() {
    if (!this.map) return;
    for (const bot of this.bots) bot.dispose();
    this.bots = []; this.combatants = [];
    for (const g of this.grenades) this.scene.remove(g.mesh);
    this.grenades = [];
    this.effects?.dispose(); this.atmosphere?.dispose();
    const root = this.map.root;
    root.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.isLight) o.shadow?.map?.dispose();
      if (o.material && !this.materials.cache.has(o.material.name)) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    });
    this.scene.remove(root);
    for (const l of this.mapLights || []) { this.scene.remove(l); l.shadow?.map?.dispose(); l.dispose?.(); }
    this.mapLights = [];
    this.sun?.shadow.map?.dispose(); this.sun?.dispose?.();
    this.scene.environment = null; this.map = null;
  }

  // ================================================================== MATCH
  async startMatch() {
    const st = this.settings;
    this.audio.init();
    this.mode = MODES[st.get('mode')]; this.difficulty = st.get('difficulty');
    const mapId = st.get('map');
    this.state = 'loading';
    this.audio.stopAmbience();
    this.ui.showLoading(MAP_BY_ID[mapId], this.mode);
    this.showcase.active = false;
    try { await this.loadMap(mapId); }
    catch (e) { console.error(e); this.ui.toast('Ошибка загрузки карты'); this.toMenu(); return; }
    // participants
    this.player = this.player || new Player(this);
    Object.assign(this.player, { kills: 0, deaths: 0, headshots: 0, assists: 0, team: 'A', streak: 0, bestStreak: 0 });
    this.weapon = this.weapon || new WeaponSystem(this);
    this.weapon.buildModels(st.get('skin'), OUTFITS[st.get('character')]);
    this.weapon.resetAmmo(); this.weapon.stats = { shots: 0, hits: 0 }; this.weapon.set('ak', true);
    this.combatants = [this.player];
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const personas = ['rusher', 'tactician', 'anchor', 'sniper', 'tactician', 'pistol', 'rusher', 'anchor'];
    const addBot = (team, i, outfit) => {
      const bot = new Bot(this, { name: names[i % names.length], team, outfit, difficulty: this.difficulty, personality: this.mode.id === 'training' ? 'pistol' : personas[i % personas.length], training: this.mode.id === 'training' });
      this.bots.push(bot); this.combatants.push(bot);
    };
    if (this.mode.id === 'tdm') { for (let i = 0; i < 4; i++) addBot('A', i, st.get('character') === 'raider' ? ALLY_OUTFIT : st.get('character')); for (let i = 0; i < 5; i++) addBot('B', i + 4, 'raider'); }
    else if (this.mode.id === 'ffa') { const outfits = Object.keys(OUTFITS); for (let i = 0; i < 7; i++) { addBot('F' + i, i, outfits[i % outfits.length]); } this.player.team = 'P'; }
    else for (let i = 0; i < 6; i++) addBot('B', i, 'raider');
    this.intel = {}; for (const c of this.combatants) this.intel[c.team] = new Map();
    for (const c of this.combatants) this.spawnCombatant(c, true);
    this.scores = { A: 0, B: 0 };
    this.matchTime = this.mode.id === 'training' ? 0 : st.get('matchMinutes') * 60; this.elapsed = 0;
    this.respawns = new Map();
    this.state = 'countdown'; this.matchActive = false;
    this.ui.hideLoading(); this.ui.hud(true);
    this.audio.startAmbience(this.map.def.ambience);
    this.perf.reset(); this.perf.enabled = st.get('autoAdjust');
    this.input.setEnabled(true);
    for (let n = 3; n > 0; n--) { this.ui.bigMessage(String(n), 'countdown'); this.audio.play('beep', { bus: 'ui' }); await wait(800); if (this.state !== 'countdown') return; }
    this.audio.play('go', { bus: 'ui', volume: 0.6 });
    this.ui.bigMessage(this.mode.name, 'go');
    this.state = 'playing'; this.matchActive = true;
    this.lockPointer();
  }

  lockPointer() { if (!this.input.touchMode && this.state === 'playing') this.renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); }

  spawnCombatant(c, initial = false) {
    const teamKey = this.mode.id === 'tdm' ? c.team : (this.mode.id === 'training' ? (c.isPlayer ? 'A' : 'B') : null);
    let pts = teamKey ? this.map.spawns[teamKey] : [...this.map.spawns.A, ...this.map.spawns.B, ...this.map.pois.map(p => ({ x: p.x, z: p.z, yaw: Math.random() * 6 }))];
    // pick the spawn farthest from enemies (and not occupied)
    let best = pts[0], bestScore = -Infinity;
    for (const p of pts) {
      if (!this.nav.isFree(p.x, p.z)) continue;
      let minEnemy = 200, crowd = 0;
      for (const o of this.combatants) {
        if (o === c || !o.alive) continue;
        const d = Math.hypot(o.pos.x - p.x, o.pos.z - p.z);
        if (this.isEnemy(c, o)) minEnemy = Math.min(minEnemy, d); else if (d < 1.2) crowd++;
      }
      const score = Math.min(minEnemy, 40) - crowd * 50 + Math.random() * (initial ? 8 : 4);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    let yaw = best.yaw ?? 0;
    if (!teamKey) { yaw = Math.atan2(-(0 - best.x), -(0 - best.z)); }
    c.spawn({ x: best.x, z: best.z, yaw });
    if (c.isPlayer) { this.weapon.resetAmmo(); this.weapon.set('ak', true); this.ui.respawn(null); }
  }

  isEnemy(a, b) { return a.team !== b.team; }

  reportEnemy(team, enemy) { const m = this.intel[team]; if (m) m.set(enemy.id, { enemy, pos: enemy.pos.clone(), time: this.time }); }
  freshIntel(team, from, radius) {
    const m = this.intel[team]; if (!m) return null;
    let best = null, bd = radius;
    for (const it of m.values()) { if (this.time - it.time > 5 || !it.enemy.alive) continue; const d = it.pos.distanceTo(from); if (d < bd) { bd = d; best = it; } }
    return best;
  }

  notifyShot(shooter, origin, end) {
    const loud = shooter.isPlayer || shooter.weapon !== 'knife' ? 48 : 6;
    for (const b of this.bots) if (b !== shooter && b.alive && this.isEnemy(b, shooter)) {
      b.hear(origin, loud);
      // bullets whizzing past make bots react even without line of sight
      _v.subVectors(end, origin); const len = _v.length(); _v.multiplyScalar(1 / len);
      const t = THREE.MathUtils.clamp(_v.dot(_v2.subVectors(b.pos, origin)), 0, len);
      if (_v2.copy(origin).addScaledVector(_v, t).distanceTo(b.pos) < 2.5) b.onDamaged(0, shooter);
    }
  }
  notifyNoise(source, pos, radius) { for (const b of this.bots) if (b.alive && this.isEnemy(b, source)) b.hear(pos, radius); }

  damage(victim, amount, { attacker = null, weapon = '', head = false, dir = null, point = null } = {}) {
    if (!victim.alive || !this.matchActive) return;
    if (victim.spawnProtect > 0 && attacker) return;
    if (victim.isPlayer && this.mode.id === 'training' && attacker) return;
    let dmg = amount;
    if (victim.armor > 0 && attacker && weapon !== 'fall') { const absorbed = Math.min(victim.armor, dmg * (head ? 0.25 : 0.45)); victim.armor -= absorbed * 0.5; dmg -= absorbed * 0.5; }
    victim.hp -= dmg;
    if (attacker?.isPlayer) { this.ui.hit(head, victim.hp <= 0); this.audio.play(head ? 'headshot' : 'hit', { bus: 'ui', volume: head ? 0.55 : 0.4 }); }
    if (victim.isPlayer) {
      const ang = attacker ? Math.atan2(attacker.pos.x - victim.pos.x, attacker.pos.z - victim.pos.z) : null;
      this.ui.damage(ang === null ? null : ang - Math.atan2(-Math.sin(victim.yaw), -Math.cos(victim.yaw)), dmg);
      this.audio.play('hurt', { volume: 0.5 });
      this.player.addShake(Math.min(0.5, dmg / 60));
      if (this.settings.get('vibration')) navigator.vibrate?.(40);
      this.gfx.damage = Math.min(1, this.gfx.damage + dmg / 80);
    } else victim.onDamaged?.(dmg, attacker);
    if (victim.hp <= 0) this.kill(victim, attacker, weapon, head, dir);
  }

  kill(victim, killer, weapon, head, dir) {
    victim.hp = 0;
    if (victim.isPlayer) victim.die(killer);
    else {
      const d = dir ? Math.sign(_v.set(dir.x, 0, dir.z).dot(_v2.set(-Math.sin(victim.yaw), 0, -Math.cos(victim.yaw)))) || 1 : 1;
      victim.die(-d);
    }
    if (killer && killer !== victim) {
      killer.kills++;
      if (head) killer.headshots++;
      if (this.mode.id === 'tdm') this.scores[killer.team] = (this.scores[killer.team] || 0) + 1;
      if (killer.isPlayer) {
        killer.streak = (killer.streak || 0) + 1; killer.bestStreak = Math.max(killer.bestStreak || 0, killer.streak);
        this.weaponKills = this.weaponKills || {}; this.weaponKills[weapon] = (this.weaponKills[weapon] || 0) + 1;
        this.audio.play('kill', { bus: 'ui', volume: 0.45 });
        this.ui.killConfirm(victim.name, head, killer.streak, weapon);
        if (this.settings.get('vibration')) navigator.vibrate?.([30, 30, 30]);
      }
    }
    if (victim.isPlayer) victim.streak = 0;
    this.ui.killfeed(killer, victim, weapon, head);
    const delay = this.mode.id === 'training' && !victim.isPlayer ? 2.5 : 3.5;
    this.respawns.set(victim, delay);
    if (victim.isPlayer) this.ui.respawn(delay, killer?.name);
    this.checkWin();
  }

  checkWin() {
    if (!this.matchActive) return;
    const lim = this.mode.scoreLimit; if (!lim) return;
    if (this.mode.id === 'tdm' && (this.scores.A >= lim || this.scores.B >= lim)) this.endMatch();
    if (this.mode.id === 'ffa' && this.combatants.some(c => c.kills >= lim)) this.endMatch();
  }

  throwGrenade(pos, vel, owner) {
    const mesh = new THREE.Mesh(this._nadeGeo || (this._nadeGeo = new THREE.SphereGeometry(0.06, 10, 8)), this.materials.get('darkMetal'));
    mesh.castShadow = true; this.scene.add(mesh);
    this.grenades.push({ p: new Projectile(this.physics, pos, vel, 0.06), mesh, owner, fuse: 2.2 });
  }

  explode(g) {
    const pos = g.p.pos;
    this.effects.explosion(pos);
    this.audio.playAt('explosion', pos, { volume: 1.2, ref: 8, reverb: 0.8 });
    const dist = this.camera.position.distanceTo(pos);
    if (dist < 25) this.player.addShake(Math.max(0, 1.2 - dist / 20));
    for (const c of this.combatants) {
      if (!c.alive) continue;
      const d = _v.set(c.pos.x, c.pos.y + 1, c.pos.z).distanceTo(pos);
      if (d > 7) continue;
      if (!this.physics.lineOfSight(_v2.copy(pos).setY(pos.y + 0.3), _v)) continue;
      if (c !== g.owner && !this.isEnemy(c, g.owner)) continue; // no friendly fire (self damage allowed)
      this.damage(c, 105 * Math.pow(1 - d / 7, 1.3), { attacker: g.owner, weapon: 'grenade', dir: _v.clone().sub(pos).normalize() });
    }
    for (const body of this.physics.bodies) {
      const d = body.mesh.position.distanceTo(pos);
      if (d < 7) body.impulse(_v.subVectors(body.mesh.position, pos).normalize(), 220 * (1 - d / 7));
    }
    this.notifyNoise(g.owner, pos, 60);
  }

  endMatch() {
    if (!this.matchActive) return;
    this.matchActive = false; this.state = 'ended';
    document.exitPointerLock?.();
    this.input.setEnabled(false); this.weapon.setTrigger(false);
    const p = this.player;
    let won;
    if (this.mode.id === 'tdm') won = this.scores.A > this.scores.B;
    else if (this.mode.id === 'ffa') won = [...this.combatants].sort((a, b) => b.kills - a.kills)[0] === p;
    else won = true;
    for (const b of this.bots) b.pose = (this.mode.id === 'tdm' ? (b.team === 'A') === won : false) ? 'victory' : 'defeat';
    const record = {
      map: this.map.def.id, mapName: this.map.def.name, mode: this.mode.id, modeName: this.mode.name, difficulty: this.difficulty,
      kills: p.kills, deaths: p.deaths, headshots: p.headshots, shots: this.weapon.stats.shots, hits: this.weapon.stats.hits,
      bestStreak: p.bestStreak || 0, duration: Math.round(this.elapsed), won, score: this.mode.id === 'tdm' ? `${this.scores.A}:${this.scores.B}` : `${p.kills}`,
      weaponKills: this.weaponKills || {},
    };
    this.weaponKills = {};
    const { xp, unlocked } = this.profile.recordMatch(record);
    this.audio.play(won ? 'victory' : 'defeat', { bus: 'ui', volume: 0.6 });
    // slow-mo celebration, then the results screen
    this.ui.bigMessage(won ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ', won ? 'win' : 'lose');
    setTimeout(() => this.ui.results({ ...record, xp, unlocked, scoreboard: this.scoreboard(), level: this.profile.level }), 2600);
  }

  scoreboard() {
    return [...this.combatants].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map(c => ({ name: c.name, team: c.team, kills: c.kills, deaths: c.deaths, hs: c.headshots, isPlayer: c.isPlayer, alive: c.alive, persona: c.persona?.label }));
  }

  pause(on) {
    if (this.state !== 'playing' && this.state !== 'paused') return;
    this.state = on ? 'paused' : 'playing';
    this.input.setEnabled(!on); this.weapon?.setTrigger(false);
    this.ui.pause(on);
    if (on) document.exitPointerLock?.(); else this.lockPointer();
  }

  toMenu() {
    this.matchActive = false; this.state = 'menu';
    document.exitPointerLock?.();
    this.input.setEnabled(false);
    this.ui.hud(false); this.ui.pause(false);
    this.unloadMap();
    this.showcase.active = true;
    this.audio.startAmbience('menu');
    this.ui.showMenu();
  }

  // ================================================================== INPUT
  action(a, on) {
    if (a === 'pause') { if (on) { if (this.ui.closeTopModal()) return; this.pause(this.state === 'playing'); } return; }
    if (this.state !== 'playing') return;
    const w = this.weapon, p = this.player;
    if (a === 'scoreboard') { this.ui.scoreboard(on); return; }
    if (!p.alive) return;
    switch (a) {
      case 'fire': w.setTrigger(on); break;
      case 'aim': this.aimHeld = on; if (this.input.touchMode) { if (on) w.toggleAim(); } else w.setAim(on); break;
      case 'jump': if (on) p.jump(); break;
      case 'crouch': if (on) p.toggleCrouch(); break;
      case 'crouchHold': p.setCrouch(on); break;
      case 'reload': if (on) w.reload(); break;
      case 'inspect': if (on) w.inspect(); break;
      case 'grenade': if (on) { if (w.type === 'grenade') { w.setTrigger(true); w.setTrigger(false); } else w.set('grenade'); } break;
      case 'nextWeapon': w.next(1); break;
      case 'prevWeapon': w.next(-1); break;
      case 'lastWeapon': if (on) w.set(w.last); break;
      default: if (on && a.startsWith('slot:')) w.set(a.slice(5));
    }
  }

  // ================================================================== LOOP
  frame(now) {
    requestAnimationFrame(this.frameBound);
    const raw = (now - this.last) / 1000; this.last = now;
    const dt = Math.min(0.05, Math.max(0.0001, raw));
    this.time += dt;
    if (this.state === 'menu' || !this.map) {
      this.showcase.update(dt);
      return;
    }
    if (this.state === 'loading') return;
    const playing = this.state === 'playing' || this.state === 'countdown' || this.state === 'ended';
    if (playing) this.update(this.state === 'ended' ? dt * 0.35 : dt);
    this.gfx.damage = Math.max(0, this.gfx.damage - dt * 1.5);
    this.gfx.render(dt);
    if (this.state === 'playing') this.perf.frame(raw, this.effectiveQuality());
    this.ui.fps(this.perf.fps);
  }

  update(dt) {
    const p = this.player, w = this.weapon;
    if (this.state === 'playing') {
      this.elapsed += dt;
      if (this.matchTime > 0) { this.matchTime -= dt; if (this.matchTime <= 0) { this.matchTime = 0; this.endMatch(); } }
    }
    p.update(dt, this.input, w, this.settings);
    if (this.state !== 'ended') w.update(dt, p, p.lookDelta || { x: 0, y: 0 });
    this.camera.updateMatrixWorld();
    _m.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const frustum = this.frustum || (this.frustum = new THREE.Frustum());
    frustum.setFromProjectionMatrix(_m);
    for (const b of this.bots) b.update(dt, this.camera.position, frustum);
    this.physics.step(dt);
    // grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.p.update(dt, (speed) => { if (speed > 1.5) this.audio.playAt('bounce', g.p.pos, { volume: Math.min(0.6, speed / 10) }); });
      g.mesh.position.copy(g.p.pos); g.mesh.rotation.x += dt * 8;
      g.fuse -= dt;
      if (g.fuse <= 0) { this.explode(g); this.scene.remove(g.mesh); this.grenades.splice(i, 1); }
    }
    // respawns
    for (const [c, t] of this.respawns) {
      const nt = t - dt;
      if (nt <= 0) { this.respawns.delete(c); if (this.matchActive) this.spawnCombatant(c); }
      else { this.respawns.set(c, nt); if (c.isPlayer) this.ui.respawn(nt); }
    }
    this.effects.update(dt, this.gfx.height);
    this.atmosphere.update(dt, this.camera, this.gfx.height);
    // room acoustics
    let room = this.map.def.indoor ? 0.6 : 0;
    for (const z of this.map.zones) if (p.pos.x > z.min.x && p.pos.x < z.max.x && p.pos.z > z.min.z && p.pos.z < z.max.z) room = Math.max(room, z.reverb ?? 0.6);
    this.audio.setRoom(room);
    this.audio.updateListener(this.camera);
    // depth of field focus (ultra): what the crosshair sees
    if (this.gfx.bokeh) {
      const hit = this.physics.raycast(this.camera.position, _v.set(0, 0, -1).applyQuaternion(this.camera.quaternion), 120, this._dof || (this._dof = {}));
      this.gfx.setFocus(hit ? hit.distance : 60, w.aim > 0.5 && !w.scoped);
    }
    this.ui.updateHud(dt);
  }
}

const _v2 = new THREE.Vector3();
const wait = ms => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
