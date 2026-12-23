import * as THREE from 'three';
import { DitherShader } from './dither.js';
import { INK } from './config.js';
import { clamp, damp, isCoarse } from './util.js';

// Owns the renderer, two render targets and the post pass. Scenes ask for `cell` (css px per dithered cell);
// cell <= 1 renders crisp (MSAA), cell > 1 renders into a low-res nearest target and the post pass expands it.
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(INK.bg, 1);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.dpr = Math.min(window.devicePixelRatio || 1, isCoarse() ? 2 : 2);
    const gl = this.renderer.getContext();
    this.floatOK = !!(this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float'));
    this.post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...DitherShader, uniforms: THREE.UniformsUtils.clone(DitherShader.uniforms), depthTest: false, depthWrite: false }));
    this.post.frustumCulled = false;
    this.postScene = new THREE.Scene(); this.postScene.add(this.post); this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.rtLow = null; this.rtHi = null; this.time = 0;
    this.resize();
  }
  resize() {
    const w = Math.max(2, Math.floor(innerWidth * this.dpr)), h = Math.max(2, Math.floor(innerHeight * this.dpr));
    this.w = w; this.h = h; this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false);
    this.canvas.style.width = innerWidth + 'px'; this.canvas.style.height = innerHeight + 'px';
    this.rtLow?.dispose(); this.rtHi?.dispose();
    this.rtLow = new THREE.WebGLRenderTarget(w, h, { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: true, type: THREE.UnsignedByteType });
    this.rtLow.texture.generateMipmaps = false;
    this.rtHi = new THREE.WebGLRenderTarget(w, h, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: true, samples: 4, type: this.floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType });
    const u = this.post.material.uniforms; u.uRes.value.set(w, h); u.uRT.value.set(w, h);
  }
  /** opts: cell (css px), dither 0..1, dots 0..1, linear (room), grain, exposure, vig, levels */
  render(scene, camera, opts, dt) {
    this.time += dt;
    const u = this.post.material.uniforms, r = this.renderer;
    const cell = Math.max(1, opts.cell * this.dpr), crisp = cell < 1.01;
    camera.aspect = this.w / this.h; camera.updateProjectionMatrix();
    if (crisp) { r.setRenderTarget(this.rtHi); r.setViewport(0, 0, this.w, this.h); r.clear(); r.render(scene, camera); u.tDiffuse.value = this.rtHi.texture; }
    else {
      const lw = Math.ceil(this.w / cell), lh = Math.ceil(this.h / cell);
      this.rtLow.viewport.set(0, 0, lw, lh); this.rtLow.scissor.set(0, 0, lw, lh); this.rtLow.scissorTest = true; r.setRenderTarget(this.rtLow);
      r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera); r.setClearColor(INK.bg, 1);
      u.tDiffuse.value = this.rtLow.texture;
    }
    u.uCell.value = crisp ? 1 : cell; u.uDither.value = opts.dither ?? 1; u.uDots.value = opts.dots ?? 1; u.uLinear.value = opts.linear ? 1 : 0;
    u.uExposure.value = opts.exposure ?? 1; u.uGrain.value = opts.grain ?? 0; u.uTime.value = this.time; u.uVig.value = opts.vig ?? 0; u.uLevels.value = opts.levels ?? 7;
    u.uBg.value.set(opts.bg ?? INK.bg); 
    r.setRenderTarget(null); r.setViewport(0, 0, this.w, this.h); r.render(this.postScene, this.postCam);
  }
}

// Damped orbit rig. Pointer routing is done by main.js so interactive props can claim a drag first.
export class Orbit {
  constructor({ target, dist, yaw, pitch, minDist, maxDist, minPitch = .05, maxPitch = 1.35 }) {
    Object.assign(this, { target: target.clone(), dist, yaw, pitch, minDist, maxDist, minPitch, maxPitch });
    this.vYaw = 0; this.vPitch = 0; this.vDist = 0; this.idle = 0; this.enabled = true;
    this.goal = { yaw: yaw, pitch: pitch, dist: dist, target: target.clone() }; this.follow = 0;   // follow>0 => ease toward goal
    this.swayAmt = 1;
  }
  drag(dx, dy) { if (!this.enabled) return; this.yaw -= dx * .0065; this.pitch = clamp(this.pitch + dy * .0048, this.minPitch, this.maxPitch); this.vYaw = -dx * .0065 * 60; this.vPitch = dy * .0048 * 60; this.idle = 0; this.follow = 0; }
  zoom(f) { if (!this.enabled) return; this.dist = clamp(this.dist * f, this.minDist, this.maxDist); this.idle = 0; this.follow = 0; }
  release() { /* inertia carried by v* */ }
  flyTo(goal, speed = 2.2) { Object.assign(this.goal, goal); if (goal.target) this.goal.target = goal.target.clone(); this.follow = speed; }
  update(dt, t, release) {
    this.idle += dt;
    if (this.follow > 0) {
      const k = this.follow;
      this.yaw = damp(this.yaw, this.goal.yaw, k, dt); this.pitch = damp(this.pitch, this.goal.pitch, k, dt); this.dist = damp(this.dist, this.goal.dist, k, dt);
      this.target.lerp(this.goal.target, 1 - Math.exp(-k * dt)); this.vYaw = this.vPitch = 0;
    } else if (!release) { // inertia
      this.yaw += this.vYaw * dt; this.pitch = clamp(this.pitch + this.vPitch * dt, this.minPitch, this.maxPitch);
      const f = Math.exp(-4.2 * dt); this.vYaw *= f; this.vPitch *= f;
    }
  }
  apply(camera, t) {
    const sw = this.swayAmt, yaw = this.yaw + Math.sin(t * .31) * .035 * sw, pitch = this.pitch + Math.sin(t * .23 + 1) * .012 * sw;
    const cp = Math.cos(pitch);
    camera.position.set(this.target.x + this.dist * cp * Math.sin(yaw), this.target.y + this.dist * Math.sin(pitch), this.target.z + this.dist * cp * Math.cos(yaw));
    camera.lookAt(this.target);
  }
}
