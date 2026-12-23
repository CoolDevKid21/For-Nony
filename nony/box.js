import * as THREE from 'three';
import { RoundedBoxGeometry } from './RoundedBoxGeometry.js';
import { Strip, Chain } from './ribbon.js';
import { clamp, lerp, smooth, easeInOut, rng } from './util.js';

const BW = 1.6, BH = .8, LW = 1.74, LH = .22, T = .05;

function grainNormal(N = 256, seed = 4) {
  const r = rng(seed), H = new Float32Array(N * N);
  for (let k = 0; k < 900; k++) { let x = r() * N, y = r() * N, a = r() * 6.28, l = 6 + r() * 22; for (let s = 0; s < l; s++) { const i = ((y | 0) % N) * N + ((x | 0) % N); H[i] += .35; x += Math.cos(a); y += Math.sin(a); a += (r() - .5) * .5; } }
  for (let i = 0; i < H.length; i++) H[i] += r() * .35;
  const d = new Uint8Array(N * N * 4), at = (x, y) => H[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (at(x + 1, y) - at(x - 1, y)) * .9, dy = (at(x, y + 1) - at(x, y - 1)) * .9, l = Math.hypot(dx, dy, 1), o = (y * N + x) * 4; d[o] = (-dx / l * .5 + .5) * 255; d[o + 1] = (-dy / l * .5 + .5) * 255; d[o + 2] = (1 / l * .5 + .5) * 255; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

function tissue(w, seg, amp, y, color, seed) {
  const g = new THREE.PlaneGeometry(w, w, seg, seg); g.rotateX(-Math.PI / 2); const p = g.attributes.position, r = rng(seed), ph = [r() * 9, r() * 9, r() * 9, r() * 9];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), e = Math.max(Math.abs(x), Math.abs(z)) / (w / 2);
    const h = (Math.sin(x * 7 + ph[0]) * Math.cos(z * 6 + ph[1]) + .6 * Math.sin(x * 15 + z * 11 + ph[2]) + .35 * Math.sin(z * 24 + ph[3] + x * 5)) * amp * (.35 + .9 * e * e);
    p.setY(i, y + h);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide })); m.receiveShadow = true; m.castShadow = true; return m;
}

function loopGeo(M, L, H, tau, width) {
  const pos = [], idx = [], W = new THREE.Vector3(0, Math.sin(tau), Math.cos(tau));
  const P = th => { const x = L * (1 - Math.cos(th)) / 2, y = H * Math.sin(th) * (.35 + .65 * (x / L)); return new THREE.Vector3(x, y, .05 * (x / L) ** 2); };
  for (let i = 0; i <= M; i++) {
    const th = i / M * Math.PI * 2, a = P(th - .01), b = P(th + .01), t = b.clone().sub(a).normalize(), w = W.clone().sub(t.clone().multiplyScalar(W.dot(t))).normalize().multiplyScalar(width / 2), p = P(th);
    pos.push(p.x - w.x, p.y - w.y, p.z - w.z, p.x + w.x, p.y + w.y, p.z + w.z);
  }
  for (let i = 0; i < M; i++) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function tagTexture(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320; const x = c.getContext('2d');
  x.fillStyle = '#f8e9e4'; x.fillRect(0, 0, 512, 320);
  x.strokeStyle = '#c9687f'; x.lineWidth = 3; x.setLineDash([12, 9]); x.strokeRect(22, 22, 468, 276);
  x.setLineDash([]); x.fillStyle = '#2b171c'; x.font = 'italic 110px "Chorus", "Pagella", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 150);
  x.font = '22px "Cursor", monospace'; x.fillStyle = '#7b4a55'; x.fillText('NO. 01  —  OPEN CAREFULLY', 256, 255);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class GiftBox {
  constructor() {
    this.group = new THREE.Group(); this.state = 'tied'; this.progress = 0; this.lift = 0; this.open = 0; this.settle = 0;
    const grain = grainNormal(); grain.repeat.set(2, 2);
    const card = new THREE.MeshStandardMaterial({ color: 0xf2b4c1, roughness: .8, normalMap: grain, normalScale: new THREE.Vector2(.5, .5) });
    const cardIn = new THREE.MeshStandardMaterial({ color: 0xe398ab, roughness: .9, normalMap: grain, normalScale: new THREE.Vector2(.4, .4), side: THREE.DoubleSide });
    this.satin = new THREE.MeshPhysicalMaterial({ color: 0xf9d3da, roughness: .36, sheen: 1, sheenRoughness: .3, sheenColor: new THREE.Color(0xffffff), clearcoat: .25, clearcoatRoughness: .5, side: THREE.DoubleSide });
    const mk = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; this.group.add(m); return m; };
    // body: hollow card box
    mk(new RoundedBoxGeometry(BW, T, BW, 3, .015), card, 0, T / 2, 0);
    for (const s of [-1, 1]) {
      mk(new RoundedBoxGeometry(BW, BH, T, 3, .015), card, 0, BH / 2, s * (BW / 2 - T / 2));
      mk(new RoundedBoxGeometry(T, BH, BW - 2 * T, 3, .015), card, s * (BW / 2 - T / 2), BH / 2, 0);
    }
    const inner = new THREE.Mesh(new THREE.BoxGeometry(BW - 2 * T - .002, .02, BW - 2 * T - .002), cardIn); inner.position.y = T + .01; inner.receiveShadow = true; this.group.add(inner);
    // tissue
    this.tissue = new THREE.Group(); this.tissue.add(tissue(BW - 2 * T - .01, 56, .05, .56, 0xf9d9df, 2), tissue(BW - 2 * T - .01, 56, .05, .53, 0xfbe9ec, 5)); this.group.add(this.tissue);
    this.contents = new THREE.Group(); this.group.add(this.contents);
    // lid: hollow cap, pivot at lid bottom centre
    this.lid = new THREE.Group(); this.group.add(this.lid); this.lid.position.y = BH;
    const lm = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; this.lid.add(m); return m; };
    lm(new RoundedBoxGeometry(LW, T * .9, LW, 3, .02), card, 0, LH - T * .45, 0);
    for (const s of [-1, 1]) { lm(new RoundedBoxGeometry(LW, LH, .04, 3, .012), card, 0, LH / 2, s * (LW / 2 - .02)); lm(new RoundedBoxGeometry(.04, LH, LW - .08, 3, .012), card, s * (LW / 2 - .02), LH / 2, 0); }
    // lid ribbon (glued: crosses the lid top and wraps the skirt)
    const band = (w, d) => { const g = new THREE.Group(); const top = new THREE.Mesh(new THREE.BoxGeometry(w, .008, d), this.satin); top.position.y = LH + .004 - T * .1; g.add(top); return g; };
    const bx = band(.17, LW + .01), bz = band(LW + .01, .17); this.lid.add(bx, bz);
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.17, LH, .008), this.satin); f.position.set(0, LH / 2, s * (LW / 2 + .002)); const f2 = new THREE.Mesh(new THREE.BoxGeometry(.008, LH, .17), this.satin); f2.position.set(s * (LW / 2 + .002), LH / 2, 0); this.lid.add(f, f2); }
    [bx, bz].forEach(b => b.traverse(o => { o.castShadow = true; }));
    // bow: two ribbon loops + knot, standing on the lid
    this.bow = new THREE.Group(); this.bow.position.set(0, LH + .012, 0); this.lid.add(this.bow);
    this.loops = [];
    for (const s of [1, -1]) { const g = loopGeo(48, .46, .19, .62, .2), m = new THREE.Mesh(g, this.satin); m.castShadow = true; const h = new THREE.Group(); h.add(m); h.rotation.z = s * .30; if (s < 0) h.scale.x = -1; this.bow.add(h); this.loops.push(h); }
    this.knot = new THREE.Mesh(new THREE.SphereGeometry(.062, 24, 16), this.satin); this.knot.scale.set(1.25, .9, 1); this.knot.position.y = .03; this.knot.castShadow = true; this.bow.add(this.knot);
    // gift tag lying on the lid
    const tag = new THREE.Mesh(new THREE.BoxGeometry(.34, .004, .21), [0, 1, 2, 3, 4, 5].map(i => new THREE.MeshStandardMaterial({ color: 0xf8e9e4, roughness: .9, map: i === 2 ? tagTexture('Nony') : null })));
    tag.position.set(-.42, LH - T * .1 + .01 + .008, .5); tag.rotation.y = .5; tag.castShadow = tag.receiveShadow = true; this.lid.add(tag);
    // tails: physics chains from the knot
    this.chains = []; this.strips = [];
    const N = 17, seg = .105;
    [[-.045, -.28], [.045, .22]].forEach(([dx, ang], k) => {
      const pts = [], top = BH + LH + .045;
      for (let i = 0; i < N; i++) { const s = i / (N - 1); pts.push(new THREE.Vector3(dx + Math.sin(ang) * s * .9, top - .02 + s * .0, s * 1.2)); }
      const ch = new Chain(pts, seg); this.chains.push(ch);
      const st = new Strip(N, .11, this.satin); this.group.add(st.mesh); this.strips.push(st);
    });
    this.rest = { lidY: BH };
    this.tmp = new THREE.Vector3(); this.colliders = [{ min: new THREE.Vector3(-BW / 2 - .01, 0, -BW / 2 - .01), max: new THREE.Vector3(BW / 2 + .01, BH, BW / 2 + .01) }, { min: new THREE.Vector3(), max: new THREE.Vector3() }];
    this._lidBox(); for (let i = 0; i < 240; i++) this._physics(1 / 60);
    this.refUp = (i, p, out) => { if (p.z > BW / 2 - .02 && p.y < BH + LH - .01 && Math.abs(p.x) < LW / 2) out.set(0, 0, 1); else out.set(0, 1, 0); };
    this._strips();
    this.dragLid = null; this.onOpen = null; this.onUntie = null; this.onProgress = null;
  }
  _lidBox() { const c = this.colliders[1], y = this.lid.position.y, h = LW / 2 + .012; c.min.set(-h, y, -h); c.max.set(h, y + LH + .012, h); }
  _root(k) { return this.tmp.set(k === 0 ? -.045 : .045, this.lid.position.y + LH + .05, 0).applyMatrix4(this.lid.matrixWorld.clone().identity().makeTranslation(0, 0, 0)); }
  _rootPos(k, out) { out.set(k === 0 ? -.04 : .04, LH + .05, 0).applyQuaternion(this.lid.quaternion).add(this.lid.position); return out; }
  _physics(dt) {
    this._lidBox(); const root = new THREE.Vector3();
    this.chains.forEach((c, k) => { this._rootPos(k, root); c.step(dt, this.colliders, root); });
  }
  _strips() { this.chains.forEach((c, k) => this.strips[k].update(c.p, this.refUp)); }
  /* -------- pointer interaction (called by main with a THREE.Raycaster) -------- */
  pickTail(rc) {
    const hit = rc.intersectObjects(this.strips.map(s => s.mesh), false)[0]; if (!hit) return null;
    const k = this.strips.findIndex(s => s.mesh === hit.object), ch = this.chains[k]; let best = 1, bd = 1e9;
    ch.p.forEach((p, i) => { const d = p.distanceToSquared(hit.point); if (d < bd && i > 0) { bd = d; best = i; } });
    return { k, i: best, point: hit.point };
  }
  pickLid(rc) { return rc.intersectObject(this.lid, true)[0] || null; }
  beginGrab(rc, camera) {
    if (this.state === 'tied') {
      const h = this.pickTail(rc); if (!h) return false; const ch = this.chains[h.k]; ch.grab = Math.max(3, h.i); ch.grabTarget.copy(ch.p[ch.grab]);
      this.g = { k: h.k, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), ch.p[ch.grab]), last: ch.p[ch.grab].clone() }; return true;
    }
    if (this.state === 'untied') {
      const h = this.pickLid(rc); if (!h) return false;
      const n = camera.getWorldDirection(new THREE.Vector3()).negate(); n.y = 0; n.normalize();
      const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, h.point); const p0 = new THREE.Vector3(); rc.ray.intersectPlane(pl, p0);
      this.dragLid = { plane: pl, y0: p0.y, lift0: this.lift }; this.state = 'lifting'; return true;
    }
    return false;
  }
  moveGrab(rc) {
    if (this.g) {
      const ch = this.chains[this.g.k], p = new THREE.Vector3(); if (!rc.ray.intersectPlane(this.g.plane, p)) return;
      p.y = Math.max(.02, p.y); ch.grabTarget.copy(p);
      const root = ch.p[0], d = p.distanceTo(this.g.last); this.g.last.copy(p);
      if (p.distanceTo(root) > .5) { const before = this.progress; this.progress = clamp(this.progress + d * .55, 0, 1); if (Math.floor(before * 4) !== Math.floor(this.progress * 4)) navigator.vibrate?.(12); this.onProgress?.(this.progress); }
      if (this.progress >= 1) this._untie();
    } else if (this.dragLid) {
      const p = new THREE.Vector3(); if (!rc.ray.intersectPlane(this.dragLid.plane, p)) return;
      this.lift = clamp(this.dragLid.lift0 + (p.y - this.dragLid.y0), 0, 1.7);
    }
  }
  endGrab() {
    if (this.g) { this.chains[this.g.k].grab = -1; this.g = null; }
    if (this.dragLid) { this.dragLid = null; if (this.lift > .5) this._release(); else this.state = 'untied'; }
  }
  _untie() {
    if (this.state !== 'tied') return; this.state = 'untied'; this.untieT = 0;
    this.chains.forEach(c => { c.pinned[0] = false; c.grab = -1; }); this.g = null; navigator.vibrate?.([20, 30, 20]); this.onUntie?.();
  }
  _release() { this.state = 'opening'; this.openT = 0; this.from = { y: this.lid.position.y, ry: this.lid.rotation.y, rz: this.lid.rotation.z }; }
  get isTied() { return this.state === 'tied'; }
  update(dt, t) {
    // lid pose
    if (this.state === 'untied' || this.state === 'lifting') {
      if (!this.dragLid) this.lift = lerp(this.lift, 0, 1 - Math.exp(-9 * dt));
      this.lid.position.set(0, BH + this.lift, 0); this.lid.rotation.set(Math.sin(t * 7) * .004 * this.lift, 0, -this.lift * .12);
    } else if (this.state === 'opening') {
      this.openT = Math.min(1, this.openT + dt / 1.5); const u = easeInOut(this.openT), e = this.openT;
      const end = { x: 1.55, y: .0, z: -.95 }; const y0 = this.from.y;
      this.lid.position.set(lerp(0, end.x, u), lerp(y0, end.y, u * u) + Math.sin(Math.PI * Math.min(1, e * 1.0)) * .65 * (1 - u), lerp(0, end.z, u));
      this.lid.rotation.set(0, lerp(this.from.ry, .55, u), lerp(this.from.rz, 0, u));
      if (this.openT >= 1) { this.state = 'open'; this.onOpen?.(); this.settleT = 0; }
    } else if (this.state === 'open') { this.settleT = (this.settleT || 0) + dt; const b = Math.exp(-this.settleT * 6) * Math.sin(this.settleT * 22) * .03; this.lid.position.y = Math.max(0, b); }
    // bow reacts to the pull
    const p = this.progress, loose = smooth(0, 1, p), done = this.state !== 'tied';
    const collapse = done ? Math.min(1, (this.untieT = (this.untieT || 0) + dt) / .55) : 0;
    this.loops.forEach((h, i) => { const s = 1 - .55 * loose - .45 * collapse; h.scale.set((i ? -1 : 1) * s, Math.max(.06, s * (1 - collapse * .9)), s); h.rotation.z = (i ? -1 : 1) * (.30 - .5 * loose - .4 * collapse); });
    this.knot.scale.set(1.25 * (1 - .5 * collapse), .9 * (1 - .6 * collapse), 1 - .5 * collapse); this.knot.rotation.z = Math.sin(t * 30) * .1 * (this.g ? 1 : 0) + loose * .6;
    this.bow.visible = !(collapse >= 1 && false);
    // tails
    const steps = 2; for (let i = 0; i < steps; i++) this._physics(Math.min(dt, 1 / 30) / steps);
    if (done && this.state !== 'tied') { /* free tails slide down; keep them from tunnelling when lid leaves */ }
    this._strips();
  }
}
