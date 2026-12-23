import * as THREE from 'three';
import { clamp, lerp, easeInOut, rng } from './util.js';

const SW = 1.0, SH = 1.35, PH = SH / 3;          // sheet width / height, panel height (tri-fold)

function paperCanvas(w, h, seed) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), r = rng(seed);
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#f8e4e4'); g.addColorStop(1, '#f2d3d8'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const id = x.getImageData(0, 0, w, h), d = id.data;               // fibre grain
  for (let i = 0; i < d.length; i += 4) { const n = (r() - .5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(id, 0, 0);
  x.globalAlpha = .06; x.strokeStyle = '#a56a74'; for (let k = 0; k < 260; k++) { x.beginPath(); const px = r() * w, py = r() * h, a = r() * 6.28, l = 6 + r() * 30; x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); } x.globalAlpha = 1;
  return c;
}
function creases(x, w, h) {                                           // natural fold shadows at the thirds
  for (const f of [1 / 3, 2 / 3]) {
    const y = h * f, g = x.createLinearGradient(0, y - 26, 0, y + 26); g.addColorStop(0, 'rgba(120,70,80,0)'); g.addColorStop(.46, 'rgba(120,70,80,.20)'); g.addColorStop(.5, 'rgba(255,255,255,.35)'); g.addColorStop(.54, 'rgba(120,70,80,.16)'); g.addColorStop(1, 'rgba(120,70,80,0)');
    x.fillStyle = g; x.fillRect(0, y - 26, w, 52);
  }
}
function wrap(ctx, text, maxW) { const words = text.split(' '), lines = []; let line = ''; for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; } if (line) lines.push(line); return lines; }

export class Letter {
  constructor(paragraphs) {
    this.root = new THREE.Group(); this.fold = { a1: 1, a3: 1 };
    const W = 1024, H = Math.round(W * SH / SW);
    const front = paperCanvas(W, H, 11), fx = front.getContext('2d');
    fx.fillStyle = '#26151a'; fx.font = '34px "Pagella", Georgia, serif'; fx.textBaseline = 'alphabetic'; let y = 120;
    paragraphs.forEach((p, i) => { const ls = wrap(fx, p, W - 150); ls.forEach(l => { fx.fillText(l, 75, y); y += 50; }); y += 26; });
    creases(fx, W, H);
    const back = paperCanvas(W, H, 12), bx = back.getContext('2d');
    bx.fillStyle = '#2a1519'; bx.font = 'italic 190px "Chorus", Georgia, serif'; bx.textAlign = 'center'; bx.fillText('Nony', W / 2, H * .17); bx.font = '90px "Pagella", serif'; bx.fillStyle = '#c9687f'; bx.fillText('♥', W / 2, H * .245);
    creases(bx, W, H);
    this.texFront = new THREE.CanvasTexture(front); this.texBack = new THREE.CanvasTexture(back);
    for (const t of [this.texFront, this.texBack]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
    const mk = (tex, v0, face) => { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(1, 1 / 3); t.offset.set(0, v0); const g = new THREE.PlaneGeometry(SW, PH); g.rotateX(face * -Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: .95 })); m.castShadow = m.receiveShadow = true; return m; };
    const panel = (v0, back0) => { const g = new THREE.Group(); const f = mk(this.texFront, v0, 1); f.position.y = .0006; const b = mk(this.texBack, back0, -1); b.position.y = -.0006; g.add(f, b); return g; };
    this.s2 = panel(1 / 3, 1 / 3);
    this.h3 = new THREE.Group(); this.h3.position.z = PH / 2; this.s3 = panel(0, 0); this.s3.position.z = PH / 2; this.h3.add(this.s3);
    this.h1 = new THREE.Group(); this.h1.position.z = -PH / 2; this.s1 = panel(2 / 3, 2 / 3); this.s1.position.z = -PH / 2; this.h1.add(this.s1);
    this.root.add(this.s2, this.h3, this.h1); this.setFold(1, 1);
    this.state = 'rest'; this.u = 0; this.root.userData.isLetter = true; this.anim = null;
  }
  setFold(a1, a3) { this.fold.a1 = a1; this.fold.a3 = a3; this.h3.rotation.x = -a3 * Math.PI; this.h1.rotation.x = a1 * Math.PI; this.h3.position.y = .0035 * a3; this.h1.position.y = .0075 * a1; }
  /** Fly to a pose in front of the camera, then unfold. `then` fires when fully open. */
  focus(camera, then) {
    this.from = { p: this.root.position.clone(), q: this.root.quaternion.clone(), s: this.root.scale.x, par: this.root.parent };
    // reparent to scene root keeping world transform
    const scene = this.root.parent.parent.parent || this.root.parent; this.root.updateWorldMatrix(true, false);
    const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3(); this.root.matrixWorld.decompose(wp, wq, ws);
    this.holder = this.from.par; let top = this.holder; while (top.parent) top = top.parent; top.add(this.root); this.root.position.copy(wp); this.root.quaternion.copy(wq); this.root.scale.copy(ws); this.top = top;
    this.w0 = { p: wp.clone(), q: wq.clone(), s: ws.x };
    const fwd = camera.getWorldDirection(new THREE.Vector3()), right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize(), up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const m = new THREE.Matrix4().makeBasis(right, fwd.clone().negate(), up.clone().negate()); const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const vh = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), dist = Math.max((SH * 1.0) / (vh * .86), SW / (vh * camera.aspect * .88));
    this.to = { p: camera.position.clone().addScaledVector(fwd, dist), q, s: 1 };
    this.anim = { t: 0, phase: 'rise', then, dir: 1 }; this.state = 'moving';
  }
  unfocus(camera, then) { this.anim = { t: 0, phase: 'fold', then, dir: -1 }; this.state = 'moving'; }
  update(dt) {
    const a = this.anim; if (!a) return;
    if (a.dir > 0) {
      if (a.phase === 'rise') { a.t = Math.min(1, a.t + dt / 1.2); const u = easeInOut(a.t), L = this.root; L.position.lerpVectors(this.w0.p, this.to.p, u); L.position.y += Math.sin(Math.PI * u) * .5; L.quaternion.slerpQuaternions(this.w0.q, this.to.q, u); L.scale.setScalar(lerp(this.w0.s, 1.0, u)); if (a.t >= 1) { a.phase = 'u1'; a.t = 0; } }
      else if (a.phase === 'u1') { a.t = Math.min(1, a.t + dt / .9); this.setFold(1 - easeInOut(a.t), 1); if (a.t >= 1) { a.phase = 'u3'; a.t = 0; } }
      else if (a.phase === 'u3') { a.t = Math.min(1, a.t + dt / .9); this.setFold(0, 1 - easeInOut(a.t)); if (a.t >= 1) { this.anim = null; this.state = 'open'; a.then?.(); } }
    } else {
      if (a.phase === 'fold') { a.t = Math.min(1, a.t + dt / 1.1); const u = easeInOut(a.t); this.setFold(u * 0 + (u < .5 ? 0 : (u - .5) * 2), 1 - Math.min(1, u * 2) * 0 - (u < .5 ? (1 - u * 2) * 0 : 0)); this.setFold(clamp((u - .45) * 1.8, 0, 1), clamp(u * 1.8, 0, 1)); if (a.t >= 1) { a.phase = 'sink'; a.t = 0; } }
      else if (a.phase === 'sink') { a.t = Math.min(1, a.t + dt / 1.1); const u = easeInOut(a.t); this.root.position.lerpVectors(this.to.p, this.w0.p, u); this.root.position.y += Math.sin(Math.PI * u) * .4; this.root.quaternion.slerpQuaternions(this.to.q, this.w0.q, u); if (a.t >= 1) { this.holder.add(this.root); this.root.position.copy(this.from.p); this.root.quaternion.copy(this.from.q); this.root.scale.setScalar(this.from.s); this.anim = null; this.state = 'rest'; a.then?.(); } }
    }
  }
}
