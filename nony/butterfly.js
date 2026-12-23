import * as THREE from 'three';
import { clamp, lerp, smooth, rng } from './util.js';

const WING_VS = /* glsl */`
  attribute vec3 aW;               // x: polar rho, y: polar phi, z: wing kind (0 fore, 1 hind)
  uniform float uFlap; uniform float uTime; uniform float uSide;
  varying vec3 vW; varying float vFace;
  void main(){
    vec3 p = position; float kind = aW.z;
    float f = uFlap - kind * .22;                   // hind wings lag behind
    float a = f;
    float x = p.x * cos(a); float y = abs(p.x) * sin(a);
    p = vec3(x, y + p.y, p.z);
    vW = aW; vFace = normalize(normalMatrix * vec3(0., 1., 0.)).z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }`;
const WING_FS = /* glsl */`
  precision highp float; uniform float uTime; varying vec3 vW; varying float vFace;
  void main(){
    float rho = vW.x, phi = vW.y;
    vec3 rose = vec3(.97, .67, .76), peach = vec3(.99, .80, .72), lilac = vec3(.86, .68, .90), deep = vec3(.50, .20, .32);
    float sh = .5 + .5 * sin(phi * 3.2 + rho * 4. + uTime * .6 + vFace * 2.5);
    vec3 c = mix(mix(rose, peach, sh), lilac, smoothstep(.25, .95, abs(vFace)) * .35);
    float vein = smoothstep(.93, 1., sin(phi * 18.) * .5 + .5) * (1. - rho) * .12;
    c -= vein;
    float edge = smoothstep(.80, .93, rho); c = mix(c, deep, edge);
    float dots = step(.86, rho) * step(.5, sin(phi * 30.) * .5 + .5) * (1. - smoothstep(.97, 1., rho));
    c = mix(c, vec3(1., .95, .93), dots * .9);
    gl_FragColor = vec4(c, 1.);
  }`;

function wingGeometry(fore, sign) {
  const rings = 12, segs = 22, pos = [], aw = [], idx = [];
  const lo = fore ? 0.0 : 1.75, hi = fore ? 1.8 : 3.05;
  for (let r = 0; r <= rings; r++) for (let s = 0; s <= segs; s++) {
    const rho = r / rings, phi = lo + (hi - lo) * s / segs;
    const R = fore ? .36 * (1 + .16 * Math.cos(2 * phi - 1)) : .28 * (1 + .28 * Math.cos(3 * phi));
    const rr = rho * R; const x = rr * Math.sin(phi) * sign, z = rr * Math.cos(phi) - (fore ? 0 : .03);
    pos.push(x, 0, z); aw.push(rho, phi, fore ? 0 : 1);
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < segs; s++) { const a = r * (segs + 1) + s, b = a + 1, c = a + segs + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 3)); g.setIndex(idx); return g;
}

export class Butterfly {
  constructor() {
    this.object = new THREE.Group(); this.flapPhase = 0; this.state = 'fly'; this.stateT = 0; this.r = rng(77);
    this.mats = [];
    const mk = () => { const m = new THREE.ShaderMaterial({ vertexShader: WING_VS, fragmentShader: WING_FS, side: THREE.DoubleSide, uniforms: { uFlap: { value: .4 }, uTime: { value: 0 }, uSide: { value: 1 } } }); this.mats.push(m); return m; };
    this.wings = new THREE.Group();
    for (const [fore, sign] of [[true, 1], [true, -1], [false, 1], [false, -1]]) this.wings.add(new THREE.Mesh(wingGeometry(fore, sign), mk()));
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(.012, .2, 4, 8), new THREE.MeshBasicMaterial({ color: 0x6a3040 })); body.rotation.x = Math.PI / 2; body.position.z = -.07;
    this.rig = new THREE.Group(); this.rig.add(this.wings, body);
    for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(.002, .002, .16, 4), new THREE.MeshBasicMaterial({ color: 0x6a3040 })); a.position.set(s * .035, .02, .2); a.rotation.set(Math.PI / 2 - .5, 0, s * .35); this.rig.add(a); }
    this.rig.scale.setScalar(.9); this.object.add(this.rig);
    // dust trail
    const N = 260; this.N = N; this.tp = new Float32Array(N * 3); this.tc = new Float32Array(N * 3); this.tl = new Float32Array(N); this.tv = new Float32Array(N * 3); this.tk = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.tp, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.tc, 3));
    this.trail = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true })); this.trail.frustumCulled = false;
    this.object.add(this.trail);
    this.pos = new THREE.Vector3(-2.2, -1.2, .8); this.vel = new THREE.Vector3(); this.landAt = new THREE.Vector3(.12, 1.07, .22);
    this.energy = 1;
  }
  /** assemble: 0..1 progress of the build (butterfly attends the growing front) */
  update(dt, t, assemble, beat = 0) {
    this.stateT += dt; const goal = new THREE.Vector3();
    const front = lerp(-1.4, 1.0, clamp(assemble, 0, 1));
    if (this.state === 'fly') {
      const a = t * .62, rad = 1.35 + .25 * Math.sin(t * .37);
      goal.set(Math.sin(a) * rad, assemble < 1 ? front + .55 + .25 * Math.sin(t * 1.7) : .55 + .55 * Math.sin(t * .43 + 1) + .35, Math.cos(a * 1.0) * rad * .9 + .15);
      if (assemble >= 1 && this.stateT > 13) { this.state = 'land'; this.stateT = 0; }
    } else if (this.state === 'land') {
      goal.copy(this.landAt); if (this.stateT > 7) { this.state = 'fly'; this.stateT = 0; }
    }
    const to = goal.clone().sub(this.pos); const dist = to.length();
    const accel = to.multiplyScalar(this.state === 'land' ? 3.2 : 2.3); this.vel.addScaledVector(accel, dt); this.vel.multiplyScalar(Math.exp(-(this.state === 'land' ? 3.2 : 1.9) * dt));
    const sp = this.vel.length(), max = 2.1; if (sp > max) this.vel.multiplyScalar(max / sp);
    this.pos.addScaledVector(this.vel, dt);
    // orient along velocity
    const landed = this.state === 'land' && dist < .05;
    if (this.vel.lengthSq() > .004 && !landed) { const yaw = Math.atan2(this.vel.x, this.vel.z); this.rig.rotation.y += Math.atan2(Math.sin(yaw - this.rig.rotation.y), Math.cos(yaw - this.rig.rotation.y)) * Math.min(1, dt * 5); }
    this.rig.rotation.z = lerp(this.rig.rotation.z, clamp(-this.vel.x * .12, -.5, .5) + (landed ? 0 : 0), Math.min(1, dt * 4));
    this.rig.rotation.x = lerp(this.rig.rotation.x, landed ? -.35 : clamp(-this.vel.y * .18, -.5, .5), Math.min(1, dt * 4));
    const rate = landed ? 1.4 : 9 + sp * 3 + beat * 3; this.flapPhase += dt * rate;
    const flap = landed ? .5 + .25 * Math.sin(this.flapPhase * .5) : .15 + (.5 + .5 * Math.sin(this.flapPhase * 2 * Math.PI * .5 * 1.0)) * 1.05;
    for (const m of this.mats) { m.uniforms.uFlap.value = flap; m.uniforms.uTime.value = t; }
    this.object.position.set(0, 0, 0); this.rig.position.copy(this.pos);
    this.rig.position.y += Math.sin(t * 7) * .008 * (landed ? 0 : 1);
    // trail
    if (!landed) for (let k = 0; k < 2; k++) {
      const j = this.tk++ % this.N; const rr = this.r; this.tp.set([this.pos.x + (rr() - .5) * .07, this.pos.y + (rr() - .5) * .07, this.pos.z + (rr() - .5) * .07], j * 3);
      this.tv.set([(rr() - .5) * .25, -.05 - rr() * .2, (rr() - .5) * .25], j * 3); this.tl[j] = .9 + rr() * 1.3;
    }
    for (let j = 0; j < this.N; j++) {
      if (this.tl[j] > 0) { this.tl[j] -= dt; this.tp[j * 3] += this.tv[j * 3] * dt; this.tp[j * 3 + 1] += this.tv[j * 3 + 1] * dt; this.tp[j * 3 + 2] += this.tv[j * 3 + 2] * dt; }
      const l = clamp(this.tl[j] / 1.2, 0, 1); this.tc[j * 3] = 1 * l + .1 * (1 - l) * 0; this.tc[j * 3 + 1] = .82 * l; this.tc[j * 3 + 2] = .86 * l;
      if (this.tl[j] <= 0) { this.tc[j * 3] = this.tc[j * 3 + 1] = this.tc[j * 3 + 2] = 0; this.tp[j * 3 + 1] = 99; }
    }
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.attributes.color.needsUpdate = true;
  }
}
