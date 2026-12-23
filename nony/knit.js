// Procedural knitting: stitch height field -> normal map + cavity map, triplanar wool material, plush heart geometry.
import * as THREE from 'three';
import { rng } from './util.js';

/** kind: 'stockinette' (V stitches) | 'garter' (alternating knit / purl rows) | 'moss' */
export function makeKnitTextures(kind = 'stockinette', N = 512, nx = 8, ny = 10, seed = 3, { base = .66, grit = .02, S = 3.0 } = {}) {
  const H = new Float32Array(N * N), sw = N / nx, sh = N / ny, r = rng(seed);
  const put = (x, y, v) => { x = ((x % N) + N) % N; y = ((y % N) + N) % N; const i = y * N + x; if (v > H[i]) H[i] = v; };
  const leg = (cx, cy, dx, dy, A, B) => {
    const dl = Math.hypot(dx, dy); dx /= dl; dy /= dl; const px = -dy, py = dx, R = Math.ceil(Math.max(A, B) * 1.05);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const al = x * dx + y * dy, ac = x * px + y * py, d = (al / A) ** 2 + (ac / B) ** 2; if (d >= 1) continue;
      let h = Math.pow(1 - d, .72); h *= .86 + .14 * Math.sin(al * .75 + ac * .15);   // yarn ply
      put(Math.round(cx + x), Math.round(cy + y), h);
    }
  };
  const bump = (cx, cy, A, B) => {
    const R = Math.ceil(A * 1.05);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const yy = y + .22 * B * (x / A) ** 2 * 2, d = (x / A) ** 2 + (yy / B) ** 2; if (d >= 1) continue;
      put(Math.round(cx + x), Math.round(cy + y), Math.pow(1 - d, .7) * (.9 + .1 * Math.sin(x * .8)));
    }
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = (i + .5) * sw, cy = (j + .5) * sh;
    const knitRow = kind === 'stockinette' ? true : kind === 'garter' ? j % 2 === 0 : (i + j) % 2 === 0;
    if (knitRow) { leg(cx - sw * .2, cy, -.34, 1, sh * .66, sw * .31); leg(cx + sw * .2, cy, .34, 1, sh * .66, sw * .31); }
    else bump(cx, cy, sw * .62, sh * .52);
  }
  for (let i = 0; i < H.length; i++) H[i] = Math.max(H[i], .13) * .94 + (r() - .5) * grit;   // yarn backing so gaps are shallow, not holes
  // normal + cavity maps
  const nrm = new Uint8Array(N * N * 4), ao = new Uint8Array(N * N * 4);
  const at = (x, y) => H[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * S, dy = (at(x, y + 1) - at(x, y - 1)) * S, l = Math.hypot(dx, dy, 1), o = (y * N + x) * 4;
    nrm[o] = (-dx / l * .5 + .5) * 255; nrm[o + 1] = (-dy / l * .5 + .5) * 255; nrm[o + 2] = (1 / l * .5 + .5) * 255; nrm[o + 3] = 255;
    const h = at(x, y), c = Math.min(1, base + (1 - base) * 1.15 * Math.pow(h, .8)); ao[o] = ao[o + 1] = ao[o + 2] = c * 255; ao[o + 3] = 255;
  }
  const mk = (d, srgb) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t; };
  return { normal: mk(nrm, false), cavity: mk(ao, false), N, nx, ny };
}

/** Wool: MeshPhysicalMaterial (sheen = fibre halo) with triplanar knit normal + cavity darkening injected into the shader. */
export function woolMaterial(color, tex, { scale = 7, strength = 1.15, sheen = '#ffffff' } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: .96, metalness: 0, sheen: 1, sheenRoughness: .55, sheenColor: new THREE.Color(sheen), side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uKnitN = { value: tex.normal }; sh.uniforms.uKnitC = { value: tex.cavity }; sh.uniforms.uKnitS = { value: scale }; sh.uniforms.uKnitK = { value: strength };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vAX; varying vec3 vAY; varying vec3 vAZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vOP = transformed; vON = objectNormal; vAX = normalize(normalMatrix*vec3(1.,0.,0.)); vAY = normalize(normalMatrix*vec3(0.,1.,0.)); vAZ = normalize(normalMatrix*vec3(0.,0.,1.));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uKnitN; uniform sampler2D uKnitC; uniform float uKnitS; uniform float uKnitK; varying vec3 vOP; varying vec3 vON; varying vec3 vAX; varying vec3 vAY; varying vec3 vAZ;')
      .replace('#include <map_fragment>', `
        vec3 kw = pow(abs(normalize(vON)), vec3(9.)); kw /= (kw.x + kw.y + kw.z);
        vec2 kuvX = vOP.zy * uKnitS, kuvY = vOP.xz * uKnitS, kuvZ = vOP.xy * uKnitS;
        float kc = texture2D(uKnitC, kuvX).r * kw.x + texture2D(uKnitC, kuvY).r * kw.y + texture2D(uKnitC, kuvZ).r * kw.z;
        diffuseColor.rgb *= kc * 1.32;`)
      .replace('#include <normal_fragment_maps>', `
        vec3 nX = texture2D(uKnitN, kuvX).xyz * 2. - 1.; vec3 nY = texture2D(uKnitN, kuvY).xyz * 2. - 1.; vec3 nZ = texture2D(uKnitN, kuvZ).xyz * 2. - 1.;
        vec3 kp = kw.z * (nZ.x * vAX + nZ.y * vAY) + kw.x * (nX.x * vAZ + nX.y * vAY) + kw.y * (nY.x * vAX + nY.y * vAZ);
        normal = normalize(normal + uKnitK * kp);`);
  };
  m.customProgramCacheKey = () => 'wool-v1';
  return m;
}

function noise3(x, y, z) { return Math.sin(x * 4.1 + Math.sin(y * 3.3)) * Math.cos(y * 3.7 + z * 2.9) * Math.sin(z * 5.1 + x * 1.7); }

/** Plump hand-stuffed heart: ring-meshed pillow, front and back sharing one seam ring (like a sewn toy), slightly lumpy. ~1 unit wide. */
export function plushHeartGeometry(seed = 1, { rings = 36, segs = 120, T = .29 } = {}) {
  const r = rng(seed * 17), ox = r() * 10, oy = r() * 10, cy = 0;
  const outline = [];
  for (let j = 0; j < segs; j++) {
    const t = j / segs * Math.PI * 2;
    const dc = Math.min(t, Math.PI * 2 - t); outline.push([16 * Math.pow(Math.sin(t), 3) / 32, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 32 + .05 * Math.exp(-Math.pow(dc / .4, 2))]);
  }
  const pos = [], idx = [];
  const ring = (i, side) => { // ring i of one face; i=rings is the shared seam
    const s = i / rings, zf = Math.pow(Math.max(0, 1 - Math.pow(s, 2.5)), .55) * T * side;
    return outline.map(([x, y]) => { const px = x * s, py = (y - cy) * s + cy; return [px, py, zf]; });
  };
  const idOf = []; // [side][ring][seg]
  const verts = [];
  const add = p => { verts.push(p); return verts.length - 1; };
  const face = side => {
    const rows = [];
    for (let i = 0; i <= rings; i++) {
      if (i === rings && side === -1) { rows.push(idOf[0][rings]); continue; }   // share seam ring
      if (i === 0 && side === -1) { rows.push(idOf[0][0]); continue; }            // share centre
      const rr = ring(i, side); rows.push(i === 0 ? Array(segs).fill(add(rr[0])) : rr.map(add));
    }
    idOf.push(rows);
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs, a = rows[i][j], b = rows[i][j2], c = rows[i + 1][j], d = rows[i + 1][j2];
      if (side === 1) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  };
  face(1); face(-1);
  const g = new THREE.BufferGeometry();
  const arr = new Float32Array(verts.length * 3);
  verts.forEach((v, i) => {
    const d = noise3(v[0] * 2 + ox, v[1] * 2 + oy, v[2] * 2) * .016; arr[3 * i] = v[0] + d * .6; arr[3 * i + 1] = v[1] + d * .6; arr[3 * i + 2] = v[2] + d;
  });
  // relax the mesh (keeps the seam ring and centre) so the cleft reads as a soft dip, not a crease
  const nb = Array.from({ length: verts.length }, () => new Set());
  for (let i = 0; i < idx.length; i += 3) for (let a = 0; a < 3; a++) { const u = idx[i + a], v = idx[i + (a + 1) % 3]; nb[u].add(v); nb[v].add(u); }
  const seam = new Set(idOf[0][rings]); const tmp = new Float32Array(arr.length);
  for (let it = 0; it < 26; it++) {
    for (let i = 0; i < verts.length; i++) {
      if (seam.has(i) || !nb[i].size) { tmp[3 * i] = arr[3 * i]; tmp[3 * i + 1] = arr[3 * i + 1]; tmp[3 * i + 2] = arr[3 * i + 2]; continue; }
      let x = 0, y = 0, z = 0; for (const j of nb[i]) { x += arr[3 * j]; y += arr[3 * j + 1]; z += arr[3 * j + 2]; } const c = nb[i].size;
      tmp[3 * i] = arr[3 * i] * .5 + x / c * .5; tmp[3 * i + 1] = arr[3 * i + 1] * .5 + y / c * .5; tmp[3 * i + 2] = arr[3 * i + 2] * .5 + z / c * .5;
    }
    arr.set(tmp);
  }
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export const YARN = { pink: '#fbbdd0', lilac: '#bba6ee', mint: '#aee6c8', cream: '#fbf0e0', peach: '#fbc09c' };
