import * as THREE from 'three';
import { Stage, Orbit } from './stage.js';
import { Bouquet, loadBouquetData } from './bouquet.js';
import { Butterfly } from './butterfly.js';
import { Room } from './room.js';
import { GiftBox } from './box.js';
import { Letter } from './letter.js';
import { Music } from './audio.js';
import { VERSION, BUILD, LETTER } from './config.js';
import { clamp, lerp, easeInOut, smooth, reducedMotion } from './util.js';

const $ = id => document.getElementById(id);
$('ver').textContent = `${VERSION} · ${BUILD}`; console.info('For Nony', VERSION, BUILD);

const canvas = $('gl'), tag = $('tag'), hint = $('hint');
const S = { phase: 'loading', bqT: 0, out: 0, resolve: 0, excited: 0, time: 0, hintAt: 0, q: 1, slow: 0, cellB: 3 };
let stage, bq, bf, bScene, bCam, bOrbit, room, box, letter, music;
const ndc = new THREE.Vector2(), rc = new THREE.Raycaster();

function setHint(t) { if (!t) { hint.classList.remove('on'); return; } hint.textContent = t; hint.classList.add('on'); }
function showTag(label, sub) { $('tagLabel').textContent = label; $('tagSub').textContent = sub; tag.hidden = false; }
const cellFor = () => clamp(innerWidth / 118, 3, 4.6);
const fitBouquet = () => { const a = innerWidth / innerHeight; return clamp(2.7 / (2 * Math.tan(THREE.MathUtils.degToRad(17.5)) * Math.min(a, 1)), 5.2, 10); };
const fitRoom = () => { const a = innerWidth / innerHeight; return clamp(1.55 / (Math.tan(THREE.MathUtils.degToRad(room.camera.fov / 2)) * Math.min(a, 1)), 6.2, 13); };

async function boot() {
  try { stage = new Stage(canvas); if (!stage.renderer.capabilities.isWebGL2) throw new Error('webgl2'); }
  catch (e) { $('loader').hidden = true; $('nogl').hidden = false; return; }
  const [buf] = await Promise.all([
    loadBouquetData('bouquet.bin', p => { $('thread').style.setProperty('--p', p * .92); $('loadlabel').textContent = `Loading ${Math.round(p * 92)}%`; }),
    Promise.all(['16px Pagella', 'italic 16px Pagella', '16px Cursor', 'italic 20px Chorus'].map(f => document.fonts.load(f))).catch(() => {})
  ]);
  bScene = new THREE.Scene(); bCam = new THREE.PerspectiveCamera(35, 1, .1, 60);
  bq = new Bouquet(buf); bf = new Butterfly(); bScene.add(bq.object, bf.object);
  const dist = fitBouquet(); bOrbit = new Orbit({ target: new THREE.Vector3(0, -.25, 0), dist, yaw: .35, pitch: .2, minDist: 3.2, maxDist: dist * 1.35, minPitch: -.1, maxPitch: 1.0 });
  $('loadlabel').textContent = 'Loading 96%'; $('thread').style.setProperty('--p', .96);
  await new Promise(r => setTimeout(r, 30));
  room = new Room(); room.camera.fov = innerWidth / innerHeight < .8 ? 38 : 32;
  box = new GiftBox(); room.scene.add(box.group);
  letter = new Letter(LETTER); letter.root.position.set(0, .6, .02); letter.root.rotation.y = .14; box.contents.add(letter.root);
  const rd = fitRoom(); room.orbit = new Orbit({ target: new THREE.Vector3(0, .5, .45), dist: rd, yaw: .12, pitch: .66, minDist: 3.2, maxDist: rd * 1.3, minPitch: .12, maxPitch: 1.32 });
  box.onUntie = () => setHint('Untied. Now lift the lid.');
  box.onProgress = p => { if (p > .08 && p < .12) setHint('Keep pulling.'); };
  box.onOpen = () => { S.excited = 1; setHint('Tap the letter.'); room.orbit.flyTo({ target: new THREE.Vector3(0, .55, .1), dist: rd * .72, pitch: .98, yaw: .0 }, 1.6); [0, 1, 2, 3, 4, 5, 6, 7].forEach(i => setTimeout(() => room.hop(i, S.time), 120 * i)); };
  music = new Music('music.mp3?v=' + BUILD, 'music_env.json');
  buildSheet(); resize(); $('loader').classList.add('done'); S.phase = 'ready'; showTag('Begin', 'Starts the music');
  requestAnimationFrame(loop);
}

function buildSheet() {
  const el = $('letterText'); el.innerHTML = '';
  LETTER.forEach((t, i) => { const p = document.createElement('p'); if (i === LETTER.length - 1) p.className = 'sign'; if (i === 0) { const m = t.match(/^(Heya Nony,)(.*)$/s); const g = document.createElement('span'); g.className = 'greet'; g.textContent = m[1]; p.append(g, document.createTextNode(m[2])); } else p.textContent = t; el.appendChild(p); });
}

/* ---------------- flow ---------------- */
tag.addEventListener('click', () => {
  if (S.phase === 'ready') { music.start(); tag.hidden = true; S.phase = 'assemble'; S.bqT = 0; setHint(''); }
  else if (S.phase === 'bouquet') { tag.hidden = true; setHint(''); S.phase = 'dissolve'; S.out = 0; bOrbit.flyTo({ dist: bOrbit.dist * 1.2, pitch: .1 }, .9); }
});
$('sound').addEventListener('click', () => { const on = music.toggle(); $('sound').textContent = on ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', on); });
document.addEventListener('visibilitychange', () => music?.pause(document.hidden));
function enterRoom() { S.phase = 'roomIntro'; S.resolve = 0; document.body.classList.add('room'); room.orbit.yaw = .5; room.orbit.dist = fitRoom() * 1.2; room.orbit.flyTo({ yaw: .12, dist: fitRoom(), pitch: .66 }, 1.5); }
function openSheet() { const s = $('sheet'); s.hidden = false; $('scroll').scrollTop = 0; requestAnimationFrame(() => s.classList.add('on')); $('fold').focus({ preventScroll: true }); }
function closeSheet() {
  const s = $('sheet'); s.classList.remove('on'); setTimeout(() => { s.hidden = true; }, 520); room.orbit.enabled = true; room.orbit.swayAmt = 1;
  letter.unfocus(room.camera, () => { S.phase = 'room'; setHint('That is all of it.'); });
}
$('fold').addEventListener('click', closeSheet); addEventListener('keydown', e => { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });

/* ---------------- pointer routing ---------------- */
const ptrs = new Map(); let down = null, grabbed = false, pinch0 = 0;
const activeOrbit = () => (S.phase === 'room' || S.phase === 'roomIntro' || S.phase === 'letter') ? room.orbit : (S.phase === 'bouquet' || S.phase === 'assemble') ? bOrbit : null;
function setRay(e, cam) { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); rc.setFromCamera(ndc, cam); }
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); down = null; return; }
  down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
  if (S.phase === 'room' && box && letter.state === 'rest') { setRay(e, room.camera); if (box.beginGrab(rc, room.camera)) { grabbed = true; room.orbit.enabled = false; setHint(''); } }
});
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  const orb = activeOrbit();
  if (ptrs.size === 2 && orb) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) orb.zoom(pinch0 / d); pinch0 = d; return; }
  if (grabbed) { setRay(e, room.camera); box.moveGrab(rc); return; }
  if (down) { down.moved += Math.abs(dx) + Math.abs(dy); if (orb && down.moved > 3) orb.drag(dx, dy); }
});
function pointerEnd(e) {
  const had = ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0;
  if (grabbed) { box.endGrab(); grabbed = false; room.orbit.enabled = true; if (box.state === 'untied') setHint('Untied. Now lift the lid.'); else if (box.state === 'tied') setHint('Pull a ribbon end.'); }
  else if (had && down && down.moved < 8 && performance.now() - down.t < 900) tapAt(e);
  if (!ptrs.size) down = null;
}
canvas.addEventListener('pointerup', pointerEnd); canvas.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('wheel', e => { const o = activeOrbit(); if (o) { e.preventDefault(); o.zoom(Math.exp(e.deltaY * .0012)); } }, { passive: false });
function tapAt(e) {
  if (S.phase !== 'room') return; setRay(e, room.camera);
  if (box.state === 'open' && letter.state === 'rest') { const lp = letter.root.getWorldPosition(new THREE.Vector3()), near = rc.ray.distanceToPoint(lp) < .6; const h = near || rc.intersectObject(letter.root, true)[0]; if (h) { S.phase = 'letter'; setHint(''); room.orbit.enabled = false; room.orbit.swayAmt = 0; room.orbit.follow = 0; room.orbit.vYaw = room.orbit.vPitch = 0; room.orbit.apply(room.camera, S.time); room.camera.updateMatrixWorld(true); letter.focus(room.camera, () => { openSheet(); }); return; } }
  const h = rc.intersectObjects(room.heartList, false)[0]; if (h) { room.hop(h.object.userData.i, S.time); navigator.vibrate?.(8); }
  else if (box.state === 'untied' && box.pickLid(rc)) setHint('Hold the lid and drag it up.');
}

/* ---------------- loop ---------------- */
function resize() { if (!stage) return; stage.resize(); bCam.aspect = innerWidth / innerHeight; room.camera.fov = innerWidth / innerHeight < .8 ? 38 : 32; S.cellB = cellFor(); }
addEventListener('resize', resize);
let last = performance.now();
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; S.time += dt;
  const lv = music.update(dt), beat = clamp(lv.low * .6 + lv.onset * .4, 0, 1);
  // adaptive quality: a steady frame time over ~28 ms steps the point count and the cell size down
  S.slow = lerp(S.slow, dt, .04); if (S.slow > .029 && S.time - (S.qAt || 0) > 2) { S.qAt = S.time; S.q = Math.max(.4, S.q * .8); bq.setQuality(S.q); S.cellB = Math.min(5, S.cellB + .25); }
  const P = S.phase;
  if (P === 'assemble') { S.bqT += dt; if (S.bqT > Bouquet.DURATION) { S.phase = 'bouquet'; S.hintAt = S.time; setHint('Drag to turn it. Pinch to come closer.'); } }
  if (P === 'bouquet' && S.time - S.hintAt > 2.2 && tag.hidden) showTag('Open the box', 'No. 01');
  if (P === 'bouquet' && S.time - S.hintAt > 9) setHint('');
  if (P === 'dissolve') { S.out = Math.min(1, S.out + dt / 2.6); if (S.out >= 1) enterRoom(); }
  if (P === 'roomIntro') { S.resolve = Math.min(1, S.resolve + dt / 2.6); if (S.resolve >= 1) { S.phase = 'room'; setHint('Pull a ribbon end.'); } }

  const inBouquet = P === 'ready' || P === 'assemble' || P === 'bouquet' || P === 'dissolve';
  if (inBouquet) {
    const t = P === 'ready' ? 0 : S.bqT + (P === 'dissolve' ? 0 : 0) + (P === 'bouquet' || P === 'dissolve' ? Bouquet.DURATION - S.bqT + S.bqT : 0);
    const tt = P === 'ready' ? -1 : (P === 'assemble' ? S.bqT : 99);
    bOrbit.update(dt, S.time, false); bOrbit.apply(bCam, S.time);
    const cell = S.cellB, scale = (stage.h / (cell * stage.dpr)) / (2 * Math.tan(THREE.MathUtils.degToRad(17.5)));
    bq.update(tt, { out: S.out, scale, beat: beat * .6, pulse: lv.rms, sway: reducedMotion() ? .2 : 1 });
    if (P !== 'ready') bf.update(dt, S.time, clamp(tt / Bouquet.DURATION, 0, 1), beat);
    bf.object.visible = P !== 'ready' && S.out < .85;
    stage.render(bScene, bCam, { cell, dither: 1, dots: 1, levels: 7 }, dt);
  } else {
    room.orbit.update(dt, S.time, false); room.orbit.apply(room.camera, S.time);
    room.update(S.time, dt, S.excited); box.update(dt, S.time); letter.update(dt);
    if (S.excited > 0 && box.state === 'open') S.excited = Math.max(0, S.excited - dt * .08);
    const e = P === 'roomIntro' ? easeInOut(S.resolve) : 1;
    const cell = lerp(S.cellB, 1, e), crisp = e >= 1;
    stage.render(room.scene, room.camera, { cell: crisp ? 1 : cell, dither: 1 - e, dots: 1 - e, linear: true, exposure: 1.1, grain: crisp ? .016 : 0, vig: .12, levels: 9, bg: 0xf1cdd2 }, dt);
  }
  requestAnimationFrame(loop);
}

// test hooks (harmless in production)
if (location.search.includes('debug')) {
const proj = (v, cam) => { const p = v.clone().project(cam); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; };
window.__gift = { S, tailScreen: (k, i) => proj(box.chains[k].p[i], room.camera), lidScreen: () => proj(box.lid.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(.5, .1, .6)), room.camera), letterScreen: () => proj(letter.root.getWorldPosition(new THREE.Vector3()), room.camera), get box() { return box; }, get room() { return room; }, get letter() { return letter; }, get stage() { return stage; }, get bq() { return bq; },
  skip(to) { if (to === 'room') { S.out = 1; enterRoom(); S.resolve = 1; S.phase = 'room'; tag.hidden = true; $('loader').classList.add('done'); setHint('Pull a ribbon end.'); } if (to === 'bouquet') { S.phase = 'bouquet'; S.bqT = 99; tag.hidden = true; } },
  tapLetter() { S.phase = 'letter'; room.orbit.enabled = false; room.orbit.swayAmt = 0; room.orbit.follow = 0; room.orbit.apply(room.camera, S.time); room.camera.updateMatrixWorld(true); letter.focus(room.camera, () => openSheet()); } };
}
boot();
