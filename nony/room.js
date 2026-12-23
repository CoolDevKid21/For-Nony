import * as THREE from 'three';
import { ROOM } from './config.js';
import { makeKnitTextures, woolMaterial, plushHeartGeometry, YARN } from './knit.js';
import { isCoarse, rng } from './util.js';

/** The blush wool room: knitted blanket floor, soft key light with real shadows, knitted hearts around the box. */
export class Room {
  constructor() {
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(ROOM.bg); this.scene.fog = new THREE.FogExp2(ROOM.fog, .028);
    this.camera = new THREE.PerspectiveCamera(32, 1, .1, 60);
    this.scene.add(new THREE.HemisphereLight(0xfff0ee, 0xe9a9b6, 1.45));
    const key = new THREE.DirectionalLight(0xffeadf, 3.0); key.position.set(-3.2, 5.6, 3.6); key.castShadow = true;
    const ms = isCoarse() ? 1024 : 2048; key.shadow.mapSize.set(ms, ms);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 }); key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.radius = 5;
    this.scene.add(key); const fill = new THREE.DirectionalLight(0xffd6de, .7); fill.position.set(4, 2.5, -1.5); this.scene.add(fill);
    this.key = key;
    this.tex = { stock: makeKnitTextures('stockinette', 512, 8, 10, 3, { base: .74 }), garter: makeKnitTextures('garter', 512, 8, 10, 9, { base: .74 }), blanket: makeKnitTextures('stockinette', 512, 6, 8, 21, { base: .8, grit: .012, S: 1.6 }) };
    const ft = this.tex.blanket; ft.normal.repeat.set(95, 95); ft.cavity.repeat.set(95, 95);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xf6d3d6, roughness: 1, normalMap: ft.normal, normalScale: new THREE.Vector2(.55, .55), map: ft.cavity });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floorMat); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.hearts = new THREE.Group(); this.scene.add(this.hearts); this.heartList = [];
    this._hearts();
    this._yarn();
  }
  _hearts() {
    const r = rng(5), geo = [plushHeartGeometry(1), plushHeartGeometry(2), plushHeartGeometry(3)];
    // [colour, knit, x, z, size, yawDeg, leanBack, onFloorTilt]
    const spec = [
      ['pink', 'garter', -1.25, 1.05, 1.0, 16], ['lilac', 'stock', 1.2, 1.1, .94, -22], ['mint', 'stock', -.42, 1.75, .82, 8],
      ['cream', 'garter', .58, 1.95, .86, -10], ['peach', 'stock', -1.62, -.05, .72, 62], ['pink', 'stock', 1.62, .12, .7, -52],
      ['lilac', 'garter', 1.1, 2.55, .6, 18], ['mint', 'garter', -1.15, 2.5, .58, -28]
    ];
    spec.forEach(([c, k, x, z, s, yaw], i) => {
      const m = new THREE.Mesh(geo[i % 3], woolMaterial(YARN[c], k === 'garter' ? this.tex.garter : this.tex.stock, { scale: 1.5 + (i % 3) * .1, strength: 1.55, sheen: '#fff6f6' }));
      m.scale.setScalar(s); m.castShadow = true; m.receiveShadow = true;
      m.rotation.set(-.62 + r() * .1, THREE.MathUtils.degToRad(yaw), (r() - .5) * .22); m.rotation.order = 'YXZ';   // lying on the blanket, face up and leaning
      m.position.set(x, s * .33, z); m.userData = { base: m.position.clone(), baseRot: m.rotation.clone(), phase: r() * 6.28, hop: -9, i };
      this.hearts.add(m); this.heartList.push(m);
    });
  }
  _yarn() {
    const g = new THREE.SphereGeometry(.4, 48, 32), m = woolMaterial('#efa9bb', this.tex.stock, { scale: 2.2, strength: 1.4 });
    const ball = new THREE.Mesh(g, m); ball.position.set(-1.75, .4, -1.1); ball.castShadow = ball.receiveShadow = true; ball.rotation.set(.4, .8, .2); this.scene.add(ball);
    this.ball = ball;
  }
  hop(i, t) { const h = this.heartList[i]; if (h) h.userData.hop = t; }
  update(t, dt, excited = 0) {
    for (const h of this.heartList) {
      const u = h.userData, hs = t - u.hop, p = u.phase;
      let y = u.base.y + Math.sin(t * .8 + p) * .006 * (1 + excited);
      if (hs >= 0 && hs < .9) { const w = hs / .9; y += Math.abs(Math.sin(w * Math.PI * 2)) * .32 * (1 - w); h.rotation.z = u.baseRot.z + Math.sin(w * Math.PI * 2) * .35 * (1 - w); } else h.rotation.z = u.baseRot.z + Math.sin(t * .6 + p) * .015 * (1 + excited);
      h.position.y = y;
    }
  }
}
