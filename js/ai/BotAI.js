import * as THREE from 'three';
import { CharacterRig } from '../animation/CharacterRig.js';
import { Animator } from '../animation/Animator.js';
import { rayHitCombatant, headCenter } from '../core/Combat.js';
import { SPECS } from '../weapons/WeaponSystem.js';

export const DIFFICULTY = {
  easy: { reaction: 0.85, spread: 0.075, aimSpeed: 3.2, think: 0.34, cover: 0.15, flank: 0, hearing: 0.55, burst: [2, 4], pause: [0.6, 1.2], mistake: 0.2, strafe: 0, crouchPeek: 0, grenade: 0, view: 36, fov: 1.6, head: 0.04 },
  normal: { reaction: 0.5, spread: 0.045, aimSpeed: 5, think: 0.24, cover: 0.45, flank: 0.2, hearing: 0.8, burst: [3, 6], pause: [0.4, 0.85], mistake: 0.07, strafe: 0.35, crouchPeek: 0.15, grenade: 0.05, view: 50, fov: 1.9, head: 0.14 },
  hard: { reaction: 0.32, spread: 0.028, aimSpeed: 7.5, think: 0.17, cover: 0.65, flank: 0.45, hearing: 1, burst: [4, 8], pause: [0.25, 0.55], mistake: 0.03, strafe: 0.7, crouchPeek: 0.35, grenade: 0.18, view: 62, fov: 2.1, head: 0.28 },
  expert: { reaction: 0.2, spread: 0.017, aimSpeed: 10, think: 0.12, cover: 0.8, flank: 0.6, hearing: 1.25, burst: [5, 10], pause: [0.15, 0.4], mistake: 0.01, strafe: 1, crouchPeek: 0.5, grenade: 0.3, view: 78, fov: 2.3, head: 0.42, adaptive: true },
};
export const PERSONALITIES = {
  rusher: { label: 'штурмовик', aggression: 0.9, keepDist: 7, coverBias: 0.4, weapon: 'ak' },
  tactician: { label: 'тактик', aggression: 0.55, keepDist: 14, coverBias: 1, weapon: 'ak' },
  anchor: { label: 'опорный', aggression: 0.25, keepDist: 20, coverBias: 1.4, weapon: 'ak' },
  sniper: { label: 'снайпер', aggression: 0.15, keepDist: 28, coverBias: 1.2, weapon: 'awp' },
  pistol: { label: 'боец', aggression: 0.7, keepDist: 10, coverBias: 0.7, weapon: 'glock' },
};
export const BOT_NAMES = ['Вектор', 'Тень', 'Гром', 'Лис', 'Кедр', 'Шторм', 'Буран', 'Сокол', 'Кобра', 'Медведь', 'Ястреб', 'Рысь', 'Гранит', 'Дым', 'Пик', 'Ворон', 'Север', 'Аргон'];

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angleDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const rr = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _eye = new THREE.Vector3(), _tgt = new THREE.Vector3(), _hit = {};
const RADIUS = 0.32;

let idCounter = 0;
export class Bot {
  constructor(game, { name, team, outfit, difficulty = 'normal', personality = 'tactician', training = false }) {
    this.game = game; this.id = 'bot' + (++idCounter); this.name = name; this.team = team; this.isPlayer = false;
    this.diff = DIFFICULTY[difficulty]; this.diffName = difficulty; this.persona = PERSONALITIES[personality]; this.personality = personality; this.training = training;
    this.weapon = this.persona.weapon; this.spec = SPECS[this.weapon];
    this.rig = new CharacterRig(outfit, this.weapon); this.anim = new Animator(this.rig);
    this.group = this.rig.group; game.scene.add(this.group);
    this.pos = this.group.position; this.vel = new THREE.Vector3();
    this.yaw = 0; this.aimYaw = 0; this.aimPitch = 0; this.crouch = 0; this.crouchWanted = false; this.grounded = true;
    this.hp = 100; this.alive = false; this.kills = 0; this.deaths = 0; this.assists = 0; this.headshots = 0;
    this.state = 'idle'; this.stateT = 0; this.thinkT = Math.random() * 0.3;
    this.target = null; this.lastSeen = new THREE.Vector3(); this.lastSeenT = -99; this.visible = false; this.reactT = 0;
    this.path = null; this.pathI = 0; this.goal = new THREE.Vector3(); this.repathT = 0; this.stuckT = 0; this.lastPos = new THREE.Vector3();
    this.mag = this.spec.mag; this.cooldown = 0; this.burstLeft = 0; this.burstPause = 0; this.reloadT = 0;
    this.strafeDir = 1; this.strafeT = 0; this.cover = null; this.peekT = 0; this.grenadeCd = rr(8, 15);
    this.animAccum = 0; this.stepDist = 0; this.hurtT = 0; this.deadT = 0; this.pose = 'play'; this.spawnProtect = 0;
    this.mistakeT = 0;
  }

  standHeight() { return 1.72 - this.crouch * 0.5; }
  eye(out = _eye) { return out.set(this.pos.x, this.pos.y + this.standHeight() - 0.12, this.pos.z); }

  spawn(sp) {
    this.pos.set(sp.x, 0.05, sp.z); this.vel.set(0, 0, 0);
    this.yaw = this.aimYaw = sp.yaw; this.aimPitch = 0;
    this.hp = 100; this.alive = true; this.state = 'patrol'; this.stateT = 0; this.target = null; this.path = null;
    this.mag = this.spec.mag; this.reloadT = 0; this.crouch = 0; this.crouchWanted = false; this.cover = null;
    this.group.visible = true; this.anim.reset(); this.rig.bones.root.rotation.set(0, 0, 0); this.rig.bones.root.position.set(0, 0, 0);
    this.spawnProtect = 2; this.pose = 'play'; this.lastSeenT = -99;
    this.pickPatrol();
  }

  // ------------------------------------------------------------------ events
  onDamaged(amount, attacker) {
    this.hurtT = 0.4;
    this.anim.onHit(Math.random() < 0.5 ? 1 : -1);
    if (!attacker || attacker === this) return;
    // instinct: turn to the shooter, remember the position, share it with the team
    this.lastSeen.copy(attacker.pos); this.lastSeenT = this.game.time;
    this.game.reportEnemy(this.team, attacker);
    if (!this.target || !this.visible) { this.target = attacker; this.reactT = Math.max(this.reactT, this.diff.reaction * 0.6); }
    if (this.state === 'patrol' || this.state === 'idle' || this.state === 'investigate') this.setState('engage');
    const coverChance = this.diff.cover * this.persona.coverBias * (this.hp < 50 ? 1.6 : 1);
    if (this.state === 'engage' && Math.random() < coverChance * 0.5) this.seekCover();
  }
  hear(pos, loud) {
    if (!this.alive || this.state === 'engage' || this.state === 'cover') return;
    const d = this.pos.distanceTo(pos);
    if (d > loud * this.diff.hearing) return;
    this.lastSeen.copy(pos); this.lastSeenT = this.game.time - 1;
    this.setState('investigate'); this.moveTo(pos, true);
  }
  die(dir) {
    this.alive = false; this.state = 'dead'; this.deadT = 0; this.deaths++;
    this.anim.onDeath(dir); this.target = null; this.path = null;
    if (this.cover) { this.cover.taken = null; this.cover = null; }
  }

  setState(s) { if (this.state !== s) { this.state = s; this.stateT = 0; } }

  // ------------------------------------------------------------------ navigation helpers
  moveTo(p, urgent = false) {
    this.goal.copy(p); this.urgent = urgent;
    this.path = this.game.nav.findPath(this.pos, p); this.pathI = 0; this.repathT = 2.5;
    if (!this.path) { this.path = [p.clone()]; }
  }
  pickPatrol() {
    const pois = this.game.map.pois;
    let p;
    if (pois.length && Math.random() < 0.8) {
      // prefer points far from teammates so the team spreads out naturally
      let best = -1;
      for (let i = 0; i < 4; i++) {
        const c = pois[Math.floor(Math.random() * pois.length)];
        let score = Math.random() * 6;
        for (const m of this.game.combatants) if (m !== this && m.team === this.team && m.alive && m.goal) score += Math.min(12, m.goal.distanceTo(c)) * 0.5;
        if (score > best) { best = score; p = c; }
      }
      p = p.clone().add(_v.set(rr(-2, 2), 0, rr(-2, 2)));
    } else p = this.game.nav.randomPoint();
    this.moveTo(p, false);
  }
  seekCover() {
    if (!this.target) return false;
    const covers = this.game.nav.covers; let best = null, bestScore = Infinity;
    const threat = this.target.pos;
    for (let i = 0; i < covers.length; i++) {
      const c = covers[i]; if (c.taken && c.taken !== this) continue;
      const d = c.pos.distanceTo(this.pos); if (d > 14) continue;
      _d.subVectors(threat, c.pos); const td = _d.length(); _d.multiplyScalar(1 / td);
      const facing = -_d.dot(c.normal); if (facing < 0.5) continue;  // obstacle must sit between us and the threat
      if (td < 5) continue;
      const score = d + Math.abs(td - this.persona.keepDist) * 0.3 - facing * 3;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    if (!best) return false;
    if (this.cover) this.cover.taken = null;
    best.taken = this; this.cover = best;
    this.setState('cover'); this.moveTo(best.pos, true); this.peekT = rr(1, 2);
    return true;
  }
  flank() {
    if (!this.target) return false;
    const t = this.target.pos;
    _d.subVectors(t, this.pos).setY(0).normalize();
    const side = Math.random() < 0.5 ? 1 : -1;
    const p = _v.set(t.x - _d.z * side * 12 + _d.x * -4, 0, t.z + _d.x * side * 12 + _d.z * -4);
    if (!this.game.nav.isFree(p.x, p.z)) return false;
    this.setState('flank'); this.moveTo(p.clone(), true);
    return true;
  }

  // ------------------------------------------------------------------ perception (throttled)
  think() {
    const g = this.game, d = this.diff;
    const eye = this.eye(new THREE.Vector3());
    let best = null, bestD = Infinity;
    const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
    let checks = 0;
    for (const e of g.combatants) {
      if (e === this || !e.alive || !g.isEnemy(this, e)) continue;
      const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
      if (dist > d.view * (e.crouch > 0.5 ? 0.85 : 1)) continue;
      const cos = (dx * fwdX + dz * fwdZ) / (dist || 1);
      const inFov = dist < 4 || cos > Math.cos(d.fov / 2) || (e === this.target && g.time - this.lastSeenT < 2);
      if (!inFov) continue;
      if (++checks > 4) break; // budget LOS raycasts per think
      headCenter(e, _tgt);
      let vis = g.physics.lineOfSight(eye, _tgt);
      if (!vis) { _tgt.y -= 0.55; vis = g.physics.lineOfSight(eye, _tgt); }
      if (vis && dist < bestD) { best = e; bestD = dist; }
    }
    const wasVisible = this.visible;
    this.visible = !!best;
    if (best) {
      if (this.target !== best || !wasVisible) this.reactT = d.reaction * (this.state === 'engage' ? 0.5 : 1) * rr(0.8, 1.3) + (best.isPlayer && best.spawnProtect > 0 ? 0.6 : 0);
      this.target = best; this.lastSeen.copy(best.pos); this.lastSeenT = g.time;
      g.reportEnemy(this.team, best);
      if (this.state === 'patrol' || this.state === 'idle' || this.state === 'investigate' || this.state === 'regroup') {
        this.setState('engage');
        if (Math.random() < d.cover * this.persona.coverBias * 0.35) this.seekCover();
      }
    } else {
      // team intel: go help teammates in contact
      if (this.state === 'patrol' || this.state === 'idle') {
        const intel = g.freshIntel(this.team, this.pos, 45);
        if (intel) {
          this.target = intel.enemy; this.lastSeen.copy(intel.pos); this.lastSeenT = g.time - 1;
          if (Math.random() < d.flank * 1.2 && this.flank()) return;
          this.setState('investigate'); this.moveTo(intel.pos, true);
        }
      }
    }
    this.thinkState();
  }

  thinkState() {
    const g = this.game, d = this.diff, t = g.time;
    if (this.state === 'engage' && !this.visible) {
      const lost = t - this.lastSeenT;
      if (lost > 0.8) {
        // grenade the last known position behind cover
        if (d.grenade && this.grenadeCd <= 0 && lost < 4 && Math.random() < d.grenade && !this.training) {
          const dist = this.pos.distanceTo(this.lastSeen);
          if (dist > 8 && dist < 26) { this.throwGrenade(this.lastSeen); this.grenadeCd = rr(12, 20); }
        }
        if (this.persona.aggression > 0.5 || Math.random() < 0.3) { this.setState('investigate'); this.moveTo(this.lastSeen, true); }
        else if (Math.random() < d.flank && this.flank()) { /* flanking */ }
        else if (lost > 4) { this.setState('investigate'); this.moveTo(this.lastSeen, false); }
      }
    }
    if (this.state === 'investigate' && this.stateT > 9) { this.target = null; this.setState('patrol'); this.pickPatrol(); }
    if (this.state === 'flank' && (!this.path || this.stateT > 10)) { this.setState('investigate'); this.moveTo(this.lastSeen, true); }
    if (this.state === 'cover' && !this.visible && t - this.lastSeenT > 6) { if (this.cover) this.cover.taken = null; this.cover = null; this.setState('investigate'); this.moveTo(this.lastSeen, false); }
    if (this.state === 'engage' && this.visible && this.target) {
      const dist = this.pos.distanceTo(this.target.pos);
      // adaptive expert: if the player keeps winning fights, play safer
      const caution = d.adaptive && this.target.isPlayer ? Math.min(0.4, (this.game.player.kills - this.game.player.deaths) * 0.04) : 0;
      if (this.hp < 40 && this.state !== 'cover' && Math.random() < d.cover * this.persona.coverBias + caution) this.seekCover();
      else if (this.mag < this.spec.mag * 0.25 && Math.random() < d.cover + caution) this.seekCover();
      else if (dist > this.persona.keepDist * 1.5 && this.persona.aggression > Math.random()) this.chaseT = 1;
    }
    if (this.state === 'patrol' && (!this.path || this.pathI >= this.path.length)) {
      if (this.stateT > 1.5 || Math.random() < 0.5) { this.pickPatrol(); this.stateT = 0; }
    }
  }

  throwGrenade(target) {
    const g = this.game, from = this.eye(new THREE.Vector3());
    _d.subVectors(target, from); const D = Math.hypot(_d.x, _d.z);
    const theta = 0.62, v = Math.min(22, Math.sqrt(19 * D / Math.sin(2 * theta)));
    const vel = new THREE.Vector3(_d.x / D * Math.cos(theta) * v, Math.sin(theta) * v, _d.z / D * Math.cos(theta) * v);
    g.throwGrenade(from, vel, this);
    g.ui.feedLine(`${this.name}: «Граната!»`, this.team === g.player.team ? 'ally' : 'enemy');
  }

  // ------------------------------------------------------------------ per-frame
  update(dt, camPos, frustum) {
    const g = this.game;
    if (!this.alive) {
      this.deadT += dt;
      if (this.deadT < 5) this.animate(dt, camPos, frustum, true);
      else this.group.visible = false;
      return;
    }
    this.spawnProtect = Math.max(0, this.spawnProtect - dt);
    this.stateT += dt; this.grenadeCd -= dt; this.hurtT -= dt;
    this.thinkT -= dt;
    if (this.thinkT <= 0 && g.matchActive) { this.thinkT = this.diff.think * rr(0.85, 1.15); this.think(); }

    // ---------- desired movement
    let wantX = 0, wantZ = 0, speed = 0;
    const run = this.urgent || this.state === 'engage' || this.state === 'cover' || this.state === 'flank';
    if (this.path && this.pathI < this.path.length && this.state !== 'engage') {
      const wp = this.path[this.pathI];
      _d.set(wp.x - this.pos.x, 0, wp.z - this.pos.z); const l = _d.length();
      if (l < 0.55) { this.pathI++; if (this.pathI >= this.path.length) this.onArrive(); }
      else { wantX = _d.x / l; wantZ = _d.z / l; speed = run ? 4.6 : 2.3; }
    }
    if (this.state === 'engage' && this.target) {
      const dist = this.pos.distanceTo(this.target.pos);
      _d.set(this.target.pos.x - this.pos.x, 0, this.target.pos.z - this.pos.z).normalize();
      // strafe dance (harder bots), approach or back off to preferred distance
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeDir = Math.random() < 0.5 ? -1 : 1; this.strafeT = rr(0.35, 1.1); this.crouchWanted = Math.random() < this.diff.crouchPeek * 0.5; }
      const strafe = Math.random() < this.diff.strafe ? 1 : 0.35;
      let fwd = 0;
      if (!this.visible && this.chaseT) fwd = 1;
      else if (dist > this.persona.keepDist + 4) fwd = this.persona.aggression;
      else if (dist < this.persona.keepDist - 4) fwd = -0.6;
      wantX = _d.x * fwd + -_d.z * this.strafeDir * strafe * (this.diff.strafe > 0 ? 1 : 0.2);
      wantZ = _d.z * fwd + _d.x * this.strafeDir * strafe * (this.diff.strafe > 0 ? 1 : 0.2);
      const l = Math.hypot(wantX, wantZ); if (l > 0.01) { wantX /= l; wantZ /= l; }
      speed = this.reloadT > 0 ? 2.6 : (fwd > 0.5 ? 4.2 : 2.9);
      if (this.weapon === 'awp' && this.visible) speed *= 0.3; // snipers hold still to shoot
      if (this.crouchWanted) speed = Math.min(speed, 1.8);
      if (!this.visible && this.game.time - this.lastSeenT > 0.8) { speed = 0; }
    }
    if (this.state === 'cover' && this.cover && (!this.path || this.pathI >= this.path.length)) {
      // in cover: peek out to shoot, duck to reload
      speed = 0; this.peekT -= dt;
      if (this.peekT <= 0) { this.peeking = !this.peeking; this.peekT = this.peeking ? rr(1.2, 2.4) : rr(0.8, 1.6); }
      const low = this.cover.height < 1.6;
      this.crouchWanted = low ? !this.peeking || this.reloadT > 0 : false;
      if (!low && !this.peeking) { // tall cover: step back in, then lean out sideways
        wantX = 0; wantZ = 0;
      } else if (!low && this.peeking && this.target) {
        _d.set(this.target.pos.x - this.pos.x, 0, this.target.pos.z - this.pos.z).normalize();
        wantX = -_d.z * this.strafeDir; wantZ = _d.x * this.strafeDir; speed = this.stateT % 2 < 1 ? 1.6 : 0;
      }
    } else if (this.state !== 'engage') this.crouchWanted = false;
    if (this.mistakeT > 0) { this.mistakeT -= dt; speed *= 0.3; }
    else if (Math.random() < this.diff.mistake * dt * 0.5) this.mistakeT = rr(0.4, 1.2); // hesitation / fumble (easy bots)
    if (this.training) speed = Math.min(speed, 2.4);

    // separation from friends
    for (const o of g.combatants) {
      if (o === this || !o.alive) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, dd = dx * dx + dz * dz;
      if (dd < 1.1 && dd > 1e-4) { const k = (1.05 - Math.sqrt(dd)) * 2; wantX += dx * k; wantZ += dz * k; }
    }
    const crouchK = this.crouchWanted ? 1 : 0;
    this.crouch = damp(this.crouch, crouchK, 10, dt);
    const targetVX = wantX * speed, targetVZ = wantZ * speed;
    const acc = this.grounded ? 14 : 2;
    this.vel.x = damp(this.vel.x, targetVX, acc, dt); this.vel.z = damp(this.vel.z, targetVZ, acc, dt);
    const res = g.physics.moveCharacter(this.pos, this.vel, dt, RADIUS, this.standHeight(), this.grounded);
    if (res.landed > 3) this.anim.onLand(res.landed);
    this.grounded = res.grounded;

    // stuck detection
    this.stuckT += dt;
    if (this.stuckT > 1) {
      if (speed > 1 && this.lastPos.distanceTo(this.pos) < 0.3) {
        if (this.state === 'engage') this.strafeDir *= -1;
        else if (this.path) this.moveTo(this.goal, this.urgent); else this.pickPatrol();
      }
      this.lastPos.copy(this.pos); this.stuckT = 0;
    }
    this.repathT -= dt;
    if ((this.state === 'investigate' || this.state === 'flank') && this.repathT <= 0 && this.path) this.moveTo(this.goal, true);

    // ---------- aiming / facing
    const hs = Math.hypot(this.vel.x, this.vel.z);
    let faceYaw = this.yaw, aimPitch = 0;
    const lookAtTarget = this.target && (this.visible || this.game.time - this.lastSeenT < 1.5) && (this.state === 'engage' || this.state === 'cover');
    if (lookAtTarget) {
      const tp = this.visible ? this.aimPoint(_tgt) : _tgt.copy(this.lastSeen).setY(this.lastSeen.y + 1.3);
      const e = this.eye();
      faceYaw = Math.atan2(-(tp.x - e.x), -(tp.z - e.z));
      aimPitch = Math.atan2(tp.y - e.y, Math.hypot(tp.x - e.x, tp.z - e.z));
    } else if (hs > 0.3) faceYaw = Math.atan2(-this.vel.x, -this.vel.z);
    else if (this.state === 'investigate' || this.state === 'idle' || (this.state === 'patrol' && this.pathI >= (this.path?.length ?? 0))) faceYaw = this.yaw + Math.sin(this.game.time * 0.7 + this.id.length) * 0.02; // look around
    const aimSp = lookAtTarget ? this.diff.aimSpeed : 6;
    const prevYaw = this.yaw;
    this.yaw += angleDiff(this.yaw, faceYaw) * (1 - Math.exp(-aimSp * dt));
    this.aimPitch = damp(this.aimPitch, aimPitch, aimSp, dt);
    this.turnRate = angleDiff(prevYaw, this.yaw) / Math.max(dt, 1e-4);
    this.aimError = Math.abs(angleDiff(this.yaw, faceYaw)) + Math.abs(this.aimPitch - aimPitch);

    // ---------- shooting
    this.cooldown -= dt;
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.mag = this.spec.mag; }
    if (this.reactT > 0) this.reactT -= dt;
    if (!this.training && g.matchActive && this.visible && this.target && this.reactT <= 0 && this.reloadT <= 0) {
      const inCoverHidden = this.state === 'cover' && this.cover && !this.peeking && this.pathI >= (this.path?.length ?? 0);
      if (!inCoverHidden && this.aimError < 0.09) {
        if (this.burstLeft <= 0) { this.burstPause -= dt; if (this.burstPause <= 0) { this.burstLeft = Math.round(rr(...this.diff.burst)); } }
        else if (this.cooldown <= 0) this.shoot(hs);
      }
    }
    if (this.mag <= 0 && this.reloadT <= 0) { this.reloadT = this.weapon === 'awp' ? 3 : 2.3; this.game.audio.playAt('magOut', this.pos, { volume: 0.4, ref: 1.5 }); }

    // footsteps (audible, give away position)
    if (this.grounded && hs > 2.6) {
      this.stepDist += hs * dt;
      if (this.stepDist > 1.9) { this.stepDist = 0; g.audio.footstep(this.surfaceUnder(res), this.pos, 0.6); }
    }
    this.animate(dt, camPos, frustum, false);
  }

  surfaceUnder(res) { return res.surface || 'concrete'; }

  aimPoint(out) {
    const t = this.target;
    // choose head or chest per difficulty, re-rolled per burst
    if (this.burstLeft <= 0 || this.aimHead === undefined) this.aimHead = Math.random() < this.diff.head;
    if (this.aimHead) headCenter(t, out); else out.set(t.pos.x, t.pos.y + (t.standHeight ? t.standHeight() : 1.6) * 0.62, t.pos.z);
    return out;
  }

  onArrive() {
    if (this.state === 'investigate') { this.stateT = Math.max(this.stateT, 5); this.path = null; }
    else if (this.state === 'flank') { this.setState('investigate'); this.moveTo(this.lastSeen, true); }
    else if (this.state === 'cover') { this.path = null; }
    else if (this.state === 'patrol') { this.path = null; this.stateT = 0; }
  }

  shoot(moveSpeed) {
    const g = this.game, sp = this.spec;
    this.mag--; this.burstLeft--; this.cooldown = sp.delay * (this.weapon === 'ak' ? rr(1.05, 1.4) : 1);
    if (this.burstLeft <= 0) this.burstPause = rr(...this.diff.pause);
    this.anim.onFire();
    const eye = this.eye(new THREE.Vector3());
    let spread = this.diff.spread * (1 + moveSpeed * 0.25) * (this.crouch > 0.5 ? 0.75 : 1);
    if (this.hurtT > 0) spread *= 1.6;
    if (this.weapon === 'awp') spread *= moveSpeed > 0.5 ? 3 : 0.6;
    this.aimPoint(_tgt);
    _d.subVectors(_tgt, eye).normalize();
    _d.x += (Math.random() - 0.5) * 2 * spread; _d.y += (Math.random() - 0.5) * 2 * spread; _d.z += (Math.random() - 0.5) * 2 * spread;
    _d.normalize();
    const world = g.physics.raycast(eye, _d, 150, _hit);
    const maxD = world ? world.distance : 150;
    let best = null, victim = null;
    for (const c of g.combatants) {
      if (c === this || !c.alive || !g.isEnemy(this, c)) continue;
      const h = rayHitCombatant(eye, _d, maxD, c);
      if (h && (!best || h.distance < best.distance)) { best = h; victim = c; }
    }
    const end = new THREE.Vector3().copy(_d).multiplyScalar(best ? best.distance : maxD).add(eye);
    // muzzle (approx at gun bone) for flash, tracer, sound
    const muzzle = _v.copy(eye).addScaledVector(_d, 0.7); muzzle.y -= 0.15;
    g.effects.muzzle(muzzle, this.weapon === 'awp');
    if (Math.random() < 0.5) g.effects.tracer(muzzle, end, 0xffc880);
    const occluded = !g.physics.lineOfSight(g.camera.position, muzzle);
    g.audio.playAt(this.weapon + '_3p', muzzle, { volume: this.weapon === 'awp' ? 1 : 0.8, ref: 5, occluded, far: 'shotFar', reverb: 0.6 });
    if (best) {
      let dmg = sp.damage * Math.pow(sp.falloff || 1, best.distance / 10);
      if (best.head) dmg *= sp.head || 2; else if (best.legs) dmg *= 0.75;
      g.damage(victim, dmg, { attacker: this, weapon: this.weapon, head: best.head, dir: _d.clone(), point: end });
      if (!victim.isPlayer) g.effects.impact(end, _v.copy(_d).negate(), 'flesh', { hole: false, strength: 0.6 });
    } else if (world) {
      g.effects.impact(world.point, world.normal, world.box.surface, { strength: 0.7 });
      if (world.distance < 30 || Math.random() < 0.3) g.audio.playAt('imp_' + (world.box.surface || 'concrete'), world.point, { volume: 0.4, ref: 1.5 });
      if (world.box.body) world.box.body.impulse(_d, 14);
    }
    g.notifyShot(this, eye, end);
  }

  // ------------------------------------------------------------------ animation LOD
  animate(dt, camPos, frustum, dead) {
    const dist = this.pos.distanceTo(camPos);
    const inView = frustum.intersectsSphere(_sphere.set(_v.copy(this.pos).setY(this.pos.y + 1), 1.4));
    this.rig.mesh.castShadow = dist < 32 && this.game.quality.shadows;
    this.animAccum += dt;
    const every = !inView ? 0.25 : dist > 55 ? 0.066 : dist > 30 ? 0.033 : 0;
    const rate = this.game.quality.animRate;
    if (this.animAccum < every / rate) return;
    const adt = this.animAccum; this.animAccum = 0;
    const s = this._as || (this._as = {});
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    s.speed = hs; s.forward = hs > 0.1 ? (this.vel.x * fx + this.vel.z * fz) / hs : 1; s.side = hs > 0.1 ? (this.vel.x * -fz + this.vel.z * fx) / hs : 0;
    s.side = -s.side;
    s.crouch = this.crouch; s.grounded = this.grounded; s.turn = this.turnRate || 0; s.aimPitch = this.aimPitch;
    s.reloading = this.reloadT > 0 ? 1 - this.reloadT / (this.weapon === 'awp' ? 3 : 2.3) : 0;
    s.pose = this.pose;
    this.anim.update(adt, s);
    this.group.rotation.y = this.yaw + Math.PI; // rig faces +z, game forward is -z
  }

  dispose() { this.game.scene.remove(this.group); this.rig.dispose(); }
}
const _sphere = new THREE.Sphere();
