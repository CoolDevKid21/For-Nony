import * as THREE from 'three';

/** Streams the point cloud with progress (works on GitHub Pages; falls back to plain arrayBuffer). */
export async function loadBouquetData(url, onProgress) {
  const res = await fetch(url); if (!res.ok) throw new Error('bouquet.bin ' + res.status);
  const total = +res.headers.get('Content-Length') || 0;
  if (!res.body || !total) { const b = await res.arrayBuffer(); onProgress?.(1); return b; }
  const reader = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress?.(got / total); }
  const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}

const VS = /* glsl */`
  attribute vec3 aN; attribute vec3 aC; attribute vec4 aM;
  uniform float uTime, uOut, uSize, uScale, uSway, uBeat, uPulse, uMin;
  varying vec3 vCol;
  float h11(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  void main(){
    float id = float(gl_VertexID);
    float birth = aM.x / 30.; float gid = aM.y; float flag = aM.z;
    if (uTime < birth) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vCol = vec3(0.); return; }
    vec3 p = position / 8000.;
    float e = smoothstep(0., 1., clamp((uTime - birth) / 1.15, 0., 1.));
    float inv = 1. - e;
    vec3 rv = vec3(h11(id + .1), h11(id + 7.3), h11(id + 19.9)) * 2. - 1.;
    float ang = inv * inv * 2.4; float ca = cos(ang), sa = sin(ang);
    p.xz = mat2(ca, -sa, sa, ca) * p.xz;
    p += rv * (.35 + .9 * h11(id + 3.)) * inv * inv;
    float eo = smoothstep(0., 1., clamp(uOut * 1.55 - h11(id + 5.) * .55, 0., 1.));
    p += (rv + vec3(0., .9, 0.)) * eo * eo * 2.6;
    float isFlower = step(.5, gid) * (1. - step(249.5, gid));
    float hh = smoothstep(-.6, .9, p.y);
    float ph = gid * 1.713; float amp = uSway * (.010 + .012 * h11(gid + 2.)) * hh * (isFlower + .35 * step(249.5, gid));
    p.x += sin(uTime * 1.1 + ph) * amp; p.z += cos(uTime * .9 + ph * 1.3) * amp; p.y += sin(uTime * 1.4 + ph) * amp * .35;
    p *= 1. + .006 * sin(uTime * 1.2) + .01 * uBeat;
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mv;
    vec3 n = normalize(normalMatrix * aN); if (n.z < 0.) n = -n;
    vec3 L = normalize(vec3(-.45, .62, .64)); vec3 H = normalize(L + vec3(0., 0., 1.));
    float diff = max(dot(n, L), 0.); float rim = pow(1. - n.z, 2.); float spec = pow(max(dot(n, H), 0.), 28.);
    float fog = 1.06 - .2 * clamp((-mv.z - 3.2) / 2.2, 0., 1.);
    vec3 c = aC * (.46 + .82 * diff + .2 * rim) * fog + vec3(1., .93, .92) * .22 * spec;
    float tw = max(sin(uTime * 5. + id * .37) - .55, 0.) * 1.4;
    c += vec3(1., .94, .92) * tw * flag * (.7 + .8 * uPulse);
    c *= .45 + .55 * e;
    vCol = c;
    gl_PointSize = clamp(uSize * uScale / -mv.z * (1. + .6 * eo) * (1. - step(.995, eo)), 0., 10.) * step(.001, 1. - eo * .0);
    gl_PointSize = max(gl_PointSize, uMin * (1. - step(.995, eo)));
  }`;
const FS = /* glsl */`
  precision highp float; varying vec3 vCol;
  void main(){ gl_FragColor = vec4(vCol, 1.); }`;

export class Bouquet {
  constructor(buf) {
    const n = buf.byteLength / 16 | 0; this.count = n;
    const dv = new DataView(buf);
    const pos = new Int16Array(n * 3), nrm = new Int8Array(n * 3), col = new Uint8Array(n * 3), meta = new Uint8Array(n * 4);
    for (let i = 0, o = 0; i < n; i++, o += 16) {
      pos[3 * i] = dv.getInt16(o, true); pos[3 * i + 1] = dv.getInt16(o + 2, true); pos[3 * i + 2] = dv.getInt16(o + 4, true);
      nrm[3 * i] = dv.getInt8(o + 6); nrm[3 * i + 1] = dv.getInt8(o + 7); nrm[3 * i + 2] = dv.getInt8(o + 8);
      col[3 * i] = dv.getUint8(o + 9); col[3 * i + 1] = dv.getUint8(o + 10); col[3 * i + 2] = dv.getUint8(o + 11);
      meta[4 * i] = dv.getUint8(o + 12); meta[4 * i + 1] = dv.getUint8(o + 13); meta[4 * i + 2] = dv.getUint8(o + 14);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Int16BufferAttribute(pos, 3, false));
    g.setAttribute('aN', new THREE.Int8BufferAttribute(nrm, 3, true));
    g.setAttribute('aC', new THREE.Uint8BufferAttribute(col, 3, true));
    g.setAttribute('aM', new THREE.Uint8BufferAttribute(meta, 4, false));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -.4, 0), 3);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: true, depthWrite: true,
      uniforms: { uTime: { value: 0 }, uOut: { value: 0 }, uSize: { value: .0105 }, uScale: { value: 300 }, uSway: { value: 1 }, uBeat: { value: 0 }, uPulse: { value: 0 }, uMin: { value: 1 } }
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    this.object = new THREE.Group(); this.object.add(this.points);
    this.quality = 1;
  }
  setQuality(q) { this.quality = q; this.points.geometry.setDrawRange(0, Math.floor(this.count * q)); this.mat.uniforms.uSize.value = .0105 / Math.sqrt(q); }
  update(time, { out = 0, scale, beat = 0, pulse = 0, sway = 1 } = {}) {
    const u = this.mat.uniforms; u.uTime.value = time; u.uOut.value = out; u.uBeat.value = beat; u.uPulse.value = pulse; u.uSway.value = sway; if (scale) u.uScale.value = scale;
  }
  /** assembled time (s) at which the last point is born */
  static get DURATION() { return 8.6; }
}
