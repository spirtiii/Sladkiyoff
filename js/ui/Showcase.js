import * as THREE from 'three';
import { CharacterRig, OUTFITS } from '../animation/CharacterRig.js';
import { Animator } from '../animation/Animator.js';

/** Live 3D operator preview behind the main menu (character customisation). */
export class Showcase {
  constructor(game) {
    this.game = game; this.active = true; this.t = 0; this.poseT = 0;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x0a0e13);
    s.fog = new THREE.Fog(0x0a0e13, 6, 16);
    this.camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 50);
    // studio lighting: key, rim, fill
    const key = new THREE.DirectionalLight(0xffe2c0, 4.2); key.position.set(2.5, 4, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1, near: 0.5, far: 12 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025;
    const rim = new THREE.DirectionalLight(0x5ad1ff, 4); rim.position.set(-3, 2.5, -2.5);
    const rim2 = new THREE.DirectionalLight(0xff9a3c, 2.2); rim2.position.set(3, 1.5, -3);
    s.add(key, rim, rim2, new THREE.HemisphereLight(0x9fb4c8, 0x2a2018, 1.1));
    // environment for reflections (procedural studio)
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: 0x1b222b, side: THREE.BackSide })));
    for (const [x, y, z, c] of [[5, 5, 5, 0xffffff], [-6, 3, -4, 0x5ad1ff], [6, 2, -5, 0xff9a3c]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m); }
    const pm = new THREE.PMREMGenerator(game.renderer);
    s.environment = pm.fromScene(envScene, 0.04).texture; pm.dispose();
    // pedestal
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.82, 0.18, 48), new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: 0.35, metalness: 0.8 }));
    ped.position.y = -0.09; ped.receiveShadow = true; s.add(ped);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.77, 0.01, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffb000, toneMapped: false }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.005; s.add(ring); this.ring = ring;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshStandardMaterial({ color: 0x0c1015, roughness: 0.6, metalness: 0.4 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.18; floor.receiveShadow = true; s.add(floor);
    this.refresh();
    this.resize();
  }

  refresh() {
    if (this.rig) { this.scene.remove(this.rig.group); this.rig.dispose(); }
    const outfit = this.game.settings.get('character');
    this.rig = new CharacterRig(OUTFITS[outfit] ? outfit : 'operator', 'ak');
    this.anim = new Animator(this.rig);
    this.rig.group.rotation.y = -0.5;
    this.scene.add(this.rig.group);
    this.poseT = 1.6; // flourish on change
    this.ring.material.color.set(OUTFITS[outfit]?.accent === 0xff7a2a ? 0xff7a2a : 0xffb000);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.wide = innerWidth / innerHeight > 1.2;
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt; this.poseT -= dt;
    const st = { speed: 0, forward: 1, side: 0, crouch: 0, grounded: true, turn: 0, aimPitch: -0.05 + Math.sin(this.t * 0.4) * 0.05, reloading: 0, pose: this.poseT > 0 ? 'victory' : 'play' };
    // occasional reload flourish
    const cyc = this.t % 9; if (cyc > 6 && cyc < 8.3) st.reloading = (cyc - 6) / 2.3;
    this.anim.update(dt, st);
    this.rig.group.rotation.y = -0.45 + Math.sin(this.t * 0.25) * 0.35;
    const orbit = Math.sin(this.t * 0.12) * 0.25;
    const offX = this.wide ? -1.05 : 0;
    this.camera.position.set(Math.sin(orbit) * 5.2 + offX, 1.45, Math.cos(orbit) * 5.2);
    this.camera.lookAt(offX, 1.0, 0);
    this.ring.material.opacity = 0.7 + Math.sin(this.t * 2) * 0.3;
    this.game.renderer.shadowMap.enabled = true;
    this.game.gfx.renderSimple(this.scene, this.camera);
  }
}
