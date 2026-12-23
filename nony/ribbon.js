import * as THREE from 'three';

/** Flat satin strip that follows a list of points (updated every frame for physics). */
export class Strip {
  constructor(n, width, material) {
    this.n = n; this.width = width;
    const pos = new Float32Array(n * 2 * 3), idx = [];
    for (let i = 0; i < n - 1; i++) { const a = 2 * i, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this._t = new THREE.Vector3(); this._s = new THREE.Vector3(); this._ref = new THREE.Vector3();
  }
  update(pts, refAt) {
    const p = this.geo.attributes.position, n = this.n, t = this._t, s = this._s, ref = this._ref;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; t.subVectors(b, a).normalize();
      if (refAt) refAt(i, pts[i], ref); else ref.set(0, 1, 0);
      if (Math.abs(t.dot(ref)) > .93) ref.set(0, 0, 1);
      s.crossVectors(t, ref).normalize().multiplyScalar(this.width * .5);
      p.setXYZ(2 * i, pts[i].x - s.x, pts[i].y - s.y, pts[i].z - s.z); p.setXYZ(2 * i + 1, pts[i].x + s.x, pts[i].y + s.y, pts[i].z + s.z);
    }
    p.needsUpdate = true; this.geo.computeVertexNormals(); this.geo.computeBoundingSphere();
  }
}

/** Verlet chain with a pinned root, distance constraints and AABB collision. */
export class Chain {
  constructor(points, seg) {
    this.n = points.length; this.seg = seg; this.p = points.map(v => v.clone()); this.q = points.map(v => v.clone());
    this.pinned = new Array(this.n).fill(false); this.pinned[0] = true; this.grab = -1; this.grabTarget = new THREE.Vector3();
  }
  step(dt, colliders, root) {
    const g = -9.0 * dt * dt, damp = .988;
    if (this.pinned[0] && root) { this.p[0].copy(root); this.q[0].copy(root); }
    for (let i = 0; i < this.n; i++) {
      if (this.pinned[i] && i === 0) continue;
      if (i === this.grab) { this.p[i].lerp(this.grabTarget, .55); this.q[i].copy(this.p[i]); continue; }
      const v = this.p[i].clone().sub(this.q[i]).multiplyScalar(damp); this.q[i].copy(this.p[i]); this.p[i].add(v); this.p[i].y += g;
    }
    for (let it = 0; it < 14; it++) {
      for (let i = 0; i < this.n - 1; i++) {
        const a = this.p[i], b = this.p[i + 1], d = b.clone().sub(a), l = d.length() || 1e-6, k = (l - this.seg) / l;
        const wa = (i === 0 && this.pinned[0]) || i === this.grab ? 0 : 1, wb = (i + 1) === this.grab ? 0 : 1, ws = wa + wb || 1;
        a.addScaledVector(d, k * wa / ws); b.addScaledVector(d, -k * wb / ws);
      }
      for (let i = 0; i < this.n; i++) { if (i === 0 && this.pinned[0]) continue; this.collide(this.p[i], colliders); }
    }
  }
  collide(p, boxes) {
    for (const b of boxes) {
      if (p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z) {
        const dx = Math.min(p.x - b.min.x, b.max.x - p.x), dy = Math.min(p.y - b.min.y, b.max.y - p.y), dz = Math.min(p.z - b.min.z, b.max.z - p.z), m = Math.min(dx, dy, dz) + .004;
        if (m === dx + .004) p.x += (p.x - b.min.x < b.max.x - p.x) ? -m : m; else if (m === dy + .004) p.y += (p.y - b.min.y < b.max.y - p.y) ? -m : m; else p.z += (p.z - b.min.z < b.max.z - p.z) ? -m : m;
      }
    }
    if (p.y < .014) p.y = .014;
  }
}
