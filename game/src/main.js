// Ember Coast — a golden-hour ring run over a coastline you learn by heart.
// Twelve rings: out over the surf, round the lighthouse, up the river valley,
// through the mountain pass, then grease it onto the strip before the light
// goes. Custom canvas 3D projection, no libraries, no network, no images.

import {
  terrainHeight, terrainColor, coastX, RINGS, RUNWAY, LIGHTHOUSE,
  TREES, HOUSES, BOATS, CLOUDS, noise2,
} from './world.js';
import { drawChasePlane, drawCockpitFrame } from './aircraft.js';
import {
  drawCompass, drawTape, drawHorizon, drawAltimeter, drawAirspeed,
  drawVsi, drawThrottle, drawCourseBanner, drawRingGuide, drawToast,
} from './hud.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = 180 / Math.PI;

let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize);
resize();

// ---------------- game state ----------------
const plane = {
  x: 120, y: 170, z: 300, heading: 0, pitch: 0.02, roll: 0,
  speed: 54, throttle: 0.68, vy: 0,
};
const game = {
  state: 'title', // title | flying | rollout | finished | crashed
  paused: false,
  view: 'chase', // chase | cockpit
  time: 0, score: 0, ringsDone: 0,
  toast: null, shake: 0, flash: 0,
  best: Number(localStorage.getItem('ember-coast-best') || 0),
  landingQuality: '', finishGrade: '',
  prevRingSide: 0, warnedBounds: false,
};
const audio = new FlightAudio();
const particles = []; // 3D burst particles {x,y,z,vx,vy,vz,life,color,size}
const vapor = [];     // screen-space wingtip trails {x,y,life}

function resetFlight() {
  plane.x = 120; plane.y = 175; plane.z = 260;
  plane.heading = 0; plane.pitch = 0.03; plane.roll = 0;
  plane.speed = 54; plane.throttle = 0.68; plane.vy = 0;
  game.time = 0; game.score = 0; game.ringsDone = 0;
  game.toast = null; game.shake = 0; game.flash = 0;
  game.prevRingSide = ringSide(RINGS[0]);
  particles.length = 0; vapor.length = 0;
}

function ringSide(ring) {
  return (plane.x - ring.x) * ring.nx + (plane.z - ring.z) * ring.nz;
}

function toast(text, sub = '', color = '#ffd23d', ttl = 1.9) {
  game.toast = { text, sub, color, age: 0, ttl };
}

// ---------------- input ----------------
const keys = new Set();
const mouse = { down: false, x: 0, y: 0 };
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Enter' || e.code === 'Space') {
    if (game.state === 'title' || game.state === 'finished' || game.state === 'crashed') startRun();
  }
  if (e.code === 'KeyC') game.view = game.view === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (game.state === 'flying') game.paused = !game.paused;
  }
  if (e.code === 'KeyM') toast(audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '', '#eaf6f8', 1.1);
  if (e.code === 'KeyR' && game.state !== 'title') startRun();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY;
  if (game.state === 'title' || game.state === 'finished' || game.state === 'crashed') startRun();
});
window.addEventListener('pointerup', () => { mouse.down = false; });
window.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener('wheel', (e) => {
  plane.throttle = clamp(plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: true });

function startRun() {
  resetFlight();
  game.state = 'flying';
  game.paused = false;
  audio.start();
  toast('RING RUN — GO!', 'Thread all 12 rings, then land on the strip', '#ffd23d', 2.2);
  statusEl.textContent = 'Flight started. Fly through the gold rings.';
}

// ---------------- camera + projection ----------------
const cam = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, rx: 1, rz: 0, ux: 0, uy: 1, uz: 0, focal: 600, roll: 0 };

function updateCamera() {
  const h = plane.heading;
  const camPitch = plane.pitch * (game.view === 'cockpit' ? 0.92 : 0.52);
  const fx = Math.sin(h) * Math.cos(camPitch);
  const fy = Math.sin(camPitch);
  const fz = Math.cos(h) * Math.cos(camPitch);
  if (game.view === 'cockpit') {
    cam.x = plane.x + fx * 2.2;
    cam.y = plane.y + 1.6;
    cam.z = plane.z + fz * 2.2;
    cam.roll = plane.roll * 0.96;
  } else {
    const back = 30, up = 8.5;
    cam.x = plane.x - Math.sin(h) * back;
    cam.y = plane.y + up - plane.pitch * 10;
    cam.z = plane.z - Math.cos(h) * back;
    cam.roll = plane.roll * 0.72;
  }
  cam.fx = fx; cam.fy = fy; cam.fz = fz;
  cam.rx = Math.cos(h); cam.rz = -Math.sin(h);
  // up = forward × right
  cam.ux = fy * cam.rz - fz * 0;
  cam.uy = fz * cam.rx - fx * cam.rz;
  cam.uz = fx * 0 - fy * cam.rx;
  const speedKick = clamp((plane.speed - 55) / 45, 0, 1) * 0.07;
  cam.focal = H * 0.88 * (1 - speedKick);
}

// Project a world point. Returns {x, y, z(depth), scale} or null if behind.
function project(x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cz = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  if (cz < 1.2) return null;
  const cx = dx * cam.rx + dz * cam.rz;
  const cy = dx * cam.ux + dy * cam.uy + dz * cam.uz;
  let sx = cx / cz * cam.focal;
  let sy = -cy / cz * cam.focal;
  if (cam.roll !== 0) {
    const c = Math.cos(-cam.roll), s = Math.sin(-cam.roll);
    const rx = sx * c - sy * s, ry = sx * s + sy * c;
    sx = rx; sy = ry;
  }
  return { x: W / 2 + sx, y: H / 2 + sy, z: cz, scale: cam.focal / cz };
}

function projectClamped(x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  let cz = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  cz = Math.max(cz, 2.5);
  const cx = dx * cam.rx + dz * cam.rz;
  const cy = dx * cam.ux + dy * cam.uy + dz * cam.uz;
  let sx = cx / cz * cam.focal;
  let sy = -cy / cz * cam.focal;
  if (cam.roll !== 0) {
    const c = Math.cos(-cam.roll), s = Math.sin(-cam.roll);
    const rx = sx * c - sy * s, ry = sx * s + sy * c;
    sx = rx; sy = ry;
  }
  return { x: W / 2 + sx, y: H / 2 + sy, z: cz };
}

// ---------------- sky ----------------
const SUN_AZ = -1.15; // radians of heading: west-northwest, low over the sea
const SUN_EL = 0.13;

function drawSky(t) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#2a63a8');
  grad.addColorStop(0.34, '#5f9fd0');
  grad.addColorStop(0.52, '#a8cfe4');
  grad.addColorStop(0.62, '#f6cf9a');
  grad.addColorStop(0.72, '#f2b57e');
  grad.addColorStop(1, '#e8956d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Warm glow around the sun's azimuth, even when it is off-frame.
  const sunDir = {
    x: cam.x + Math.sin(SUN_AZ) * Math.cos(SUN_EL) * 6000,
    y: cam.y + Math.sin(SUN_EL) * 6000,
    z: cam.z + Math.cos(SUN_AZ) * Math.cos(SUN_EL) * 6000,
  };
  const sp = project(sunDir.x, sunDir.y, sunDir.z);
  if (sp) {
    const glowR = H * 0.85;
    const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, glowR);
    glow.addColorStop(0, 'rgba(255,214,150,0.85)');
    glow.addColorStop(0.18, 'rgba(255,178,110,0.45)');
    glow.addColorStop(0.55, 'rgba(255,150,90,0.14)');
    glow.addColorStop(1, 'rgba(255,150,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    const discR = H * 0.045;
    const disc = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, discR * 2.6);
    disc.addColorStop(0, 'rgba(255,252,238,1)');
    disc.addColorStop(0.38, 'rgba(255,236,190,0.98)');
    disc.addColorStop(0.42, 'rgba(255,205,130,0.55)');
    disc.addColorStop(1, 'rgba(255,205,130,0)');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, discR * 2.6, 0, 6.29); ctx.fill();
  }
  void t;
}

// ---------------- terrain ----------------
const STEP = 62, RADIUS = 2080;
const heightCache = new Map();
function cachedHeight(ix, iz) {
  const key = ix * 100000 + iz;
  let h = heightCache.get(key);
  if (h === undefined) {
    if (heightCache.size > 60000) heightCache.clear();
    h = terrainHeight(ix * STEP, iz * STEP);
    heightCache.set(key, h);
  }
  return h;
}

const FOG = [246, 205, 158]; // warm haze the distance melts into
function fogMix(color, dist) {
  const f = clamp((dist - 700) / 1500, 0, 1);
  const k = f * f * 0.78;
  return `rgb(${Math.round(lerp(color[0], FOG[0], k))},${Math.round(lerp(color[1], FOG[1], k))},${Math.round(lerp(color[2], FOG[2], k))})`;
}

function drawTerrain(t) {
  const cix = Math.round(cam.x / STEP), ciz = Math.round(cam.z / STEP);
  const n = Math.ceil(RADIUS / STEP);
  const quads = [];
  for (let iz = ciz - n; iz < ciz + n; iz++) {
    for (let ix = cix - n; ix < cix + n; ix++) {
      const x0 = ix * STEP, z0 = iz * STEP;
      const mx = x0 + STEP / 2, mz = z0 + STEP / 2;
      const dxm = mx - cam.x, dzm = mz - cam.z;
      const distSq = dxm * dxm + dzm * dzm;
      if (distSq > RADIUS * RADIUS) continue;
      // Cheap frustum cull: behind the camera plane.
      if (dxm * cam.fx + dzm * cam.fz < -STEP * 1.5) continue;
      quads.push({ ix, iz, distSq });
    }
  }
  quads.sort((a, b) => b.distSq - a.distSq);

  for (const q of quads) {
    const { ix, iz } = q;
    const h00 = cachedHeight(ix, iz), h10 = cachedHeight(ix + 1, iz);
    const h01 = cachedHeight(ix, iz + 1), h11 = cachedHeight(ix + 1, iz + 1);
    const x0 = ix * STEP, z0 = iz * STEP, x1 = x0 + STEP, z1 = z0 + STEP;
    const avgH = (h00 + h10 + h01 + h11) / 4;
    const water = avgH < 0.4;
    const y00 = water ? 0 : h00, y10 = water ? 0 : h10;
    const y01 = water ? 0 : h01, y11 = water ? 0 : h11;
    const p00 = projectClamped(x0, y00, z0), p10 = projectClamped(x1, y10, z0);
    const p11 = projectClamped(x1, y11, z1), p01 = projectClamped(x0, y01, z1);
    if (p00.z <= 2.6 && p10.z <= 2.6 && p11.z <= 2.6 && p01.z <= 2.6) continue;

    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / STEP;
    let color = terrainColor(x0 + STEP / 2, z0 + STEP / 2, avgH, slope);
    if (water) {
      // Sun glitter: animated sparkle cells on the swell.
      const glint = noise2((x0 + t * 26) * 0.016, (z0 - t * 9) * 0.016);
      if (glint > 0.78) {
        const k = (glint - 0.78) * 2.6;
        color = [lerp(color[0], 255, k * 0.55), lerp(color[1], 214, k * 0.55), lerp(color[2], 150, k * 0.5)];
      }
    } else {
      // West-facing slopes catch the evening sun; east faces fall to shade.
      const facing = clamp((h00 - h10) / STEP, -1, 1);
      const shade = 1 + facing * 0.34;
      color = [color[0] * shade, color[1] * shade, color[2] * (2 - shade) * 0.96];
    }
    ctx.fillStyle = fogMix(color, Math.sqrt(q.distSq));
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fill();
    // Hairline same-colour stroke hides seams between quads.
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// ---------------- scenery (depth-sorted billboards & structures) ----------------
function drawScenery(t) {
  const items = [];
  const push = (x, y, z, draw) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const depth = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    if (depth > 26 && depth < 2600) items.push({ depth, draw });
  };

  for (const tree of TREES) {
    if (Math.abs(tree.x - cam.x) > 1500 || Math.abs(tree.z - cam.z) > 1500) continue;
    push(tree.x, tree.y + 9 * tree.s, tree.z, () => drawTree(tree));
  }
  for (const house of HOUSES) {
    if (Math.abs(house.x - cam.x) > 1500 || Math.abs(house.z - cam.z) > 1500) continue;
    push(house.x, house.y + 6, house.z, () => drawHouse(house));
  }
  for (const boat of BOATS) {
    if (Math.abs(boat.x - cam.x) > 1700 || Math.abs(boat.z - cam.z) > 1700) continue;
    push(boat.x, 6, boat.z, () => drawBoat(boat, t));
  }
  push(LIGHTHOUSE.x, 70, LIGHTHOUSE.z, () => drawLighthouse(t));
  push(RUNWAY.x + 150, RUNWAY.height + 12, -240, () => drawHangar());
  push(RUNWAY.x - 90, RUNWAY.height + 8, 300, () => drawWindsock(t));

  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) item.draw();
}

function drawTree(tree) {
  const base = project(tree.x, tree.y, tree.z);
  if (!base) return;
  const hPx = 17 * tree.s * base.scale;
  if (hPx < 2.2) return;
  const wPx = hPx * 0.34;
  const greens = ['#2e6b3e', '#35784a', '#2a5f45', '#3d8552'];
  const green = greens[Math.floor(tree.tone * greens.length) % greens.length];
  ctx.fillStyle = 'rgba(70,48,30,0.9)';
  ctx.fillRect(base.x - hPx * 0.03, base.y - hPx * 0.16, hPx * 0.06, hPx * 0.16);
  ctx.fillStyle = green;
  for (let i = 0; i < 3; i++) {
    const tierY = base.y - hPx * (0.12 + i * 0.27);
    const tierW = wPx * (1 - i * 0.24);
    const tierH = hPx * 0.42;
    ctx.beginPath();
    ctx.moveTo(base.x - tierW, tierY);
    ctx.lineTo(base.x, tierY - tierH);
    ctx.lineTo(base.x + tierW, tierY);
    ctx.closePath();
    ctx.fill();
  }
  // Sunlit edge.
  ctx.strokeStyle = 'rgba(255,205,130,0.4)';
  ctx.lineWidth = Math.max(1, hPx * 0.03);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y - hPx * 0.96);
  ctx.lineTo(base.x - wPx * 0.52, base.y - hPx * 0.4);
  ctx.stroke();
}

function drawHouse(house) {
  const base = project(house.x, house.y, house.z);
  if (!base) return;
  const wPx = 15 * house.s * base.scale;
  if (wPx < 3) return;
  const hPx = wPx * 0.62;
  const walls = ['#f3e5c8', '#eed9b8', '#f7ecd9', '#e8cfae'][Math.floor(house.tone * 4) % 4];
  ctx.fillStyle = walls;
  ctx.fillRect(base.x - wPx / 2, base.y - hPx, wPx, hPx);
  ctx.fillStyle = house.tone > 0.5 ? '#b5502f' : '#9c4a30';
  ctx.beginPath();
  ctx.moveTo(base.x - wPx * 0.62, base.y - hPx);
  ctx.lineTo(base.x, base.y - hPx - wPx * 0.42);
  ctx.lineTo(base.x + wPx * 0.62, base.y - hPx);
  ctx.closePath();
  ctx.fill();
  // Lit windows — dusk is coming.
  ctx.fillStyle = 'rgba(255,196,92,0.95)';
  const winW = Math.max(1.4, wPx * 0.13);
  ctx.fillRect(base.x - wPx * 0.3, base.y - hPx * 0.66, winW, winW * 1.25);
  ctx.fillRect(base.x + wPx * 0.17, base.y - hPx * 0.66, winW, winW * 1.25);
}

function drawBoat(boat, t) {
  const bob = Math.sin(t * 0.9 + boat.phase) * 0.5;
  const base = project(boat.x, bob, boat.z);
  if (!base) return;
  const s = 13 * boat.s * base.scale;
  if (s < 2.5) return;
  ctx.fillStyle = '#274b52';
  ctx.beginPath();
  ctx.moveTo(base.x - s, base.y);
  ctx.lineTo(base.x + s, base.y);
  ctx.lineTo(base.x + s * 0.68, base.y + s * 0.3);
  ctx.lineTo(base.x - s * 0.68, base.y + s * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,45,35,0.9)';
  ctx.lineWidth = Math.max(1, s * 0.06);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(base.x, base.y - s * 1.9);
  ctx.stroke();
  ctx.fillStyle = 'rgba(252,248,238,0.96)';
  ctx.beginPath();
  ctx.moveTo(base.x + s * 0.08, base.y - s * 1.85);
  ctx.lineTo(base.x + s * 0.08, base.y - s * 0.12);
  ctx.lineTo(base.x + s * 0.95, base.y - s * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(244,222,196,0.92)';
  ctx.beginPath();
  ctx.moveTo(base.x - s * 0.08, base.y - s * 1.6);
  ctx.lineTo(base.x - s * 0.08, base.y - s * 0.12);
  ctx.lineTo(base.x - s * 0.72, base.y - s * 0.12);
  ctx.closePath();
  ctx.fill();
}

function drawLighthouse(t) {
  const groundY = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const base = project(LIGHTHOUSE.x, groundY, LIGHTHOUSE.z);
  const top = project(LIGHTHOUSE.x, groundY + 46, LIGHTHOUSE.z);
  if (!base || !top) return;
  const hPx = base.y - top.y;
  if (hPx < 4) return;
  const wBase = hPx * 0.17, wTop = hPx * 0.105;
  // Rotating beam first, behind the tower.
  const beamA = t * 0.55;
  const lampX = top.x, lampY = top.y + hPx * 0.06;
  for (const dir of [0, Math.PI]) {
    const a = beamA + dir;
    const len = hPx * 4.6;
    const ex = lampX + Math.cos(a) * len;
    const ey = lampY + Math.sin(a) * len * 0.16 + hPx * 0.5;
    const grad = ctx.createLinearGradient(lampX, lampY, ex, ey);
    grad.addColorStop(0, 'rgba(255,240,190,0.34)');
    grad.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(lampX, lampY);
    ctx.lineTo(ex, ey - hPx * 0.55);
    ctx.lineTo(ex, ey + hPx * 0.55);
    ctx.closePath();
    ctx.fill();
  }
  // Striped tower.
  const stripes = 5;
  for (let i = 0; i < stripes; i++) {
    const f0 = i / stripes, f1 = (i + 1) / stripes;
    const y0 = base.y - hPx * f0, y1 = base.y - hPx * f1;
    const wa = lerp(wBase, wTop, f0), wb = lerp(wBase, wTop, f1);
    ctx.fillStyle = i % 2 === 0 ? '#f4ede0' : '#c8402a';
    ctx.beginPath();
    ctx.moveTo(base.x - wa, y0);
    ctx.lineTo(base.x + wa, y0);
    ctx.lineTo(base.x + wb, y1);
    ctx.lineTo(base.x - wb, y1);
    ctx.closePath();
    ctx.fill();
  }
  // Gallery + lamp room + cap.
  ctx.fillStyle = '#274b52';
  ctx.fillRect(top.x - wTop * 1.5, top.y - hPx * 0.015, wTop * 3, hPx * 0.035);
  const lampGlow = ctx.createRadialGradient(lampX, lampY - hPx * 0.05, 0, lampX, lampY - hPx * 0.05, hPx * 0.34);
  lampGlow.addColorStop(0, 'rgba(255,248,210,0.95)');
  lampGlow.addColorStop(1, 'rgba(255,248,210,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(lampX, lampY - hPx * 0.05, hPx * 0.34, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(top.x - wTop * 0.72, top.y - hPx * 0.115, wTop * 1.44, hPx * 0.1);
  ctx.fillStyle = '#17363d';
  ctx.beginPath();
  ctx.moveTo(top.x - wTop * 1.15, top.y - hPx * 0.115);
  ctx.lineTo(top.x, top.y - hPx * 0.21);
  ctx.lineTo(top.x + wTop * 1.15, top.y - hPx * 0.115);
  ctx.closePath();
  ctx.fill();
  // Keeper's cottage.
  const cot = project(LIGHTHOUSE.x + 34, groundY, LIGHTHOUSE.z + 18);
  if (cot) {
    const cw = hPx * 0.34;
    ctx.fillStyle = '#f3e5c8';
    ctx.fillRect(cot.x - cw / 2, cot.y - cw * 0.5, cw, cw * 0.5);
    ctx.fillStyle = '#9c4a30';
    ctx.beginPath();
    ctx.moveTo(cot.x - cw * 0.62, cot.y - cw * 0.5);
    ctx.lineTo(cot.x, cot.y - cw * 0.86);
    ctx.lineTo(cot.x + cw * 0.62, cot.y - cw * 0.5);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHangar() {
  const cx = RUNWAY.x + 150, cz = -240, gy = RUNWAY.height;
  const corners = [
    projectClamped(cx - 34, gy, cz - 46), projectClamped(cx + 34, gy, cz - 46),
    projectClamped(cx + 34, gy + 17, cz - 46), projectClamped(cx - 34, gy + 17, cz - 46),
    projectClamped(cx - 34, gy, cz + 46), projectClamped(cx + 34, gy, cz + 46),
    projectClamped(cx + 34, gy + 17, cz + 46), projectClamped(cx - 34, gy + 17, cz + 46),
  ];
  const face = (idx, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    idx.forEach((i, k) => k === 0 ? ctx.moveTo(corners[i].x, corners[i].y) : ctx.lineTo(corners[i].x, corners[i].y));
    ctx.closePath(); ctx.fill();
  };
  face([0, 1, 2, 3], '#7d94a0');       // south gable
  face([1, 5, 6, 2], '#68828e');       // east wall
  face([3, 2, 6, 7], '#a8432a');       // roof
  face([4, 5, 6, 7], '#8ba2ac');       // north gable
  // Big door, slightly open with warm light inside.
  const d0 = projectClamped(cx - 20, gy, cz + 46.4), d1 = projectClamped(cx + 20, gy, cz + 46.4);
  const d2 = projectClamped(cx + 20, gy + 13, cz + 46.4), d3 = projectClamped(cx - 20, gy + 13, cz + 46.4);
  ctx.fillStyle = '#3a2c20';
  ctx.beginPath();
  ctx.moveTo(d0.x, d0.y); ctx.lineTo(d1.x, d1.y); ctx.lineTo(d2.x, d2.y); ctx.lineTo(d3.x, d3.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,190,100,0.85)';
  const slit = projectClamped(cx, gy, cz + 46.6), slitTop = projectClamped(cx, gy + 13, cz + 46.6);
  ctx.lineWidth = Math.max(1.5, 1.6 * slit.z ? 2.2 : 2.2);
  ctx.strokeStyle = 'rgba(255,190,100,0.9)';
  ctx.beginPath(); ctx.moveTo(slit.x, slit.y); ctx.lineTo(slitTop.x, slitTop.y); ctx.stroke();
}

function drawWindsock(t) {
  const x = RUNWAY.x - 90, z = 300, gy = RUNWAY.height;
  const base = project(x, gy, z);
  const top = project(x, gy + 13, z);
  if (!base || !top) return;
  ctx.strokeStyle = 'rgba(240,240,235,0.9)';
  ctx.lineWidth = Math.max(1.2, 0.35 * base.scale);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const flutter = Math.sin(t * 5.2) * 0.14;
  const len = 7.5 * base.scale;
  const dirX = Math.cos(flutter + 0.5), dirY = Math.sin(flutter) * 0.4 + 0.16;
  for (let i = 0; i < 4; i++) {
    const f0 = i / 4, f1 = (i + 1) / 4;
    const w0 = (1 - f0 * 0.65) * 1.5 * base.scale, w1 = (1 - f1 * 0.65) * 1.5 * base.scale;
    ctx.fillStyle = i % 2 === 0 ? '#e4572e' : '#f6ead2';
    ctx.beginPath();
    ctx.moveTo(top.x + dirX * len * f0, top.y + dirY * len * f0 - w0);
    ctx.lineTo(top.x + dirX * len * f1, top.y + dirY * len * f1 - w1);
    ctx.lineTo(top.x + dirX * len * f1, top.y + dirY * len * f1 + w1);
    ctx.lineTo(top.x + dirX * len * f0, top.y + dirY * len * f0 + w0);
    ctx.closePath();
    ctx.fill();
  }
}

// ---------------- runway ----------------
function drawRunway(t) {
  const { x, z0, z1, width, height } = RUNWAY;
  const hw = width / 2;
  const quad = (ax, az, bx, bz, cx2, cz2, dx, dz, color, y = height + 0.25) => {
    const pts = [projectClamped(ax, y, az), projectClamped(bx, y, bz),
                 projectClamped(cx2, y, cz2), projectClamped(dx, y, dz)];
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath(); ctx.fill();
  };
  // Apron + strip.
  quad(x - hw - 26, z0 - 30, x + hw + 26, z0 - 30, x + hw + 26, z1 + 30, x - hw - 26, z1 + 30, '#5c6658', height + 0.12);
  quad(x - hw, z0, x + hw, z0, x + hw, z1, x - hw, z1, '#33383e');
  // Edge stripes.
  quad(x - hw, z0, x - hw + 1.6, z0, x - hw + 1.6, z1, x - hw, z1, '#e8e2d2', height + 0.4);
  quad(x + hw - 1.6, z0, x + hw, z0, x + hw, z1, x + hw - 1.6, z1, '#e8e2d2', height + 0.4);
  // Centreline dashes.
  for (let z = z0 + 60; z < z1 - 60; z += 90) {
    quad(x - 1.1, z, x + 1.1, z, x + 1.1, z + 42, x - 1.1, z + 42, '#f2ecd8', height + 0.4);
  }
  // Threshold piano keys at both ends.
  for (const zEnd of [z0 + 14, z1 - 44]) {
    for (let i = 0; i < 6; i++) {
      const kx = x - hw + 4 + i * ((width - 8) / 6);
      quad(kx, zEnd, kx + 3.4, zEnd, kx + 3.4, zEnd + 30, kx, zEnd + 30, '#f2ecd8', height + 0.4);
    }
  }
  // Touchdown zone marks.
  for (const zMark of [z1 - 190, z1 - 260]) {
    quad(x - 11, zMark, x - 5, zMark, x - 5, zMark + 34, x - 11, zMark + 34, '#e8e2d2', height + 0.4);
    quad(x + 5, zMark, x + 11, zMark, x + 11, zMark + 34, x + 5, zMark + 34, '#e8e2d2', height + 0.4);
  }
  // Edge lights, glowing amber; threshold greens; far-end reds.
  const light = (lx, lz, color, r = 0.85) => {
    const p = project(lx, height + 1.1, lz);
    if (!p) return;
    const rad = Math.max(1.6, r * p.scale);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 3.4);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, rad * 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff8e8';
    ctx.beginPath(); ctx.arc(p.x, p.y, rad * 0.55, 0, 6.29); ctx.fill();
  };
  for (let z = z0; z <= z1; z += 100) {
    light(x - hw - 4, z, 'rgba(255,190,90,0.9)');
    light(x + hw + 4, z, 'rgba(255,190,90,0.9)');
  }
  for (let i = 0; i < 6; i++) {
    light(x - hw + i * (width / 5), z1 + 6, 'rgba(70,255,140,0.95)', 1);
    light(x - hw + i * (width / 5), z0 - 6, 'rgba(255,80,70,0.95)', 1);
  }
  // Approach light bar leading in from the north.
  for (let i = 1; i <= 5; i++) {
    const blink = (t * 1.6 - i * 0.14) % 1 < 0.5 ? 1 : 0.35;
    light(x, z1 + i * 55, `rgba(255,240,200,${0.95 * blink})`, 1.05);
  }
  // PAPI boxes beside the touchdown zone.
  for (let i = 0; i < 4; i++) {
    light(x - hw - 13, z1 - 210 + i * 9, i < 2 ? 'rgba(255,255,240,0.95)' : 'rgba(255,70,60,0.95)', 0.8);
  }
}

// ---------------- rings ----------------
function drawRings(t) {
  const sorted = RINGS.map((ring, i) => {
    const dx = ring.x - cam.x, dy = ring.y - cam.y, dz = ring.z - cam.z;
    return { ring, i, depth: dx * cam.fx + dy * cam.fy + dz * cam.fz };
  }).filter((r) => r.depth > 6 && r.i >= game.ringsDone - 1).sort((a, b) => b.depth - a.depth);

  for (const { ring, i } of sorted) {
    const isNext = i === game.ringsDone;
    const isDone = i < game.ringsDone;
    const center = project(ring.x, ring.y, ring.z);
    if (!center) continue;
    const rx = ring.nz, rz = -ring.nx; // ring-plane right vector
    const pts = [];
    const SEG = 30;
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const px = ring.x + rx * Math.cos(a) * ring.r;
      const py = ring.y + Math.sin(a) * ring.r;
      const pz = ring.z + rz * Math.cos(a) * ring.r;
      pts.push(projectClamped(px, py, pz));
    }
    const radiusPx = ring.r * center.scale;
    const tube = clamp(radiusPx * 0.085, 1.6, 15);

    if (isNext) {
      // Beacon pillar so the target reads from a kilometre away.
      const groundY = Math.max(0, terrainHeight(ring.x, ring.z));
      const topP = projectClamped(ring.x, ring.y + 190, ring.z);
      const botP = projectClamped(ring.x, groundY, ring.z);
      const beamW = clamp(radiusPx * 0.5, 3, 60);
      const grad = ctx.createLinearGradient(0, topP.y, 0, botP.y);
      grad.addColorStop(0, 'rgba(255,210,61,0)');
      grad.addColorStop(0.5, 'rgba(255,210,61,0.20)');
      grad.addColorStop(1, 'rgba(255,210,61,0.05)');
      ctx.fillStyle = grad;
      ctx.fillRect(center.x - beamW / 2, topP.y, beamW, botP.y - topP.y);
    }

    const strokeRing = (width, style) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((p, k) => k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();
    };
    if (isDone) {
      strokeRing(tube, 'rgba(61,220,116,0.4)');
    } else if (isNext) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 4.2);
      strokeRing(tube * 2.6, `rgba(255,170,40,${0.30 * pulse})`);
      strokeRing(tube, '#ffb02e');
      strokeRing(tube * 0.45, '#fff3d0');
      // Orbiting chevrons pointing the way through.
      for (let c = 0; c < 4; c++) {
        const a = t * 1.7 + c * Math.PI / 2;
        const px = ring.x + rx * Math.cos(a) * (ring.r + 7);
        const py = ring.y + Math.sin(a) * (ring.r + 7);
        const pz = ring.z + rz * Math.cos(a) * (ring.r + 7);
        const p = project(px, py, pz);
        if (!p) continue;
        const s = clamp(4.5 * p.scale, 3, 20);
        ctx.fillStyle = '#ffd23d';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -s); ctx.lineTo(s * 0.75, s * 0.7); ctx.lineTo(-s * 0.75, s * 0.7);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      // Ring number floating above.
      if (radiusPx > 26) {
        ctx.font = `800 ${clamp(radiusPx * 0.42, 15, 44)}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#fff3d0';
        ctx.fillText(String(i + 1), center.x, center.y - radiusPx - clamp(radiusPx * 0.3, 12, 34));
        ctx.shadowBlur = 0;
      }
    } else {
      strokeRing(tube, 'rgba(64,196,196,0.55)');
      strokeRing(tube * 0.4, 'rgba(200,250,250,0.5)');
    }
  }
}

// ---------------- clouds ----------------
function drawClouds(t) {
  const sorted = CLOUDS.map((cloud) => {
    const dx = cloud.x - cam.x, dy = cloud.y - cam.y, dz = cloud.z - cam.z;
    return { cloud, depth: dx * cam.fx + dy * cam.fy + dz * cam.fz };
  }).filter((c) => c.depth > 30).sort((a, b) => b.depth - a.depth);

  for (const { cloud, depth } of sorted) {
    const drift = ((t * 4.5 + cloud.phase * 60) % 1400) - 700;
    const p = project(cloud.x + drift * 0.14, cloud.y, cloud.z);
    if (!p) continue;
    const s = cloud.s * p.scale;
    if (s < 6 || p.x < -s * 2 || p.x > W + s * 2) continue;
    const alpha = clamp(1.0 - depth / 2800, 0.2, 0.8);
    const puffs = 7;
    for (let i = 0; i < puffs; i++) {
      const f = i / (puffs - 1) - 0.5;
      const px = p.x + f * s * 1.5;
      const py = p.y + Math.sin(cloud.phase + i * 1.7) * s * 0.1 + Math.abs(f) * s * 0.16;
      const pr = s * (0.34 - Math.abs(f) * 0.22);
      const g = ctx.createRadialGradient(px, py - pr * 0.35, pr * 0.1, px, py, pr);
      g.addColorStop(0, `rgba(255,246,232,${alpha})`);
      g.addColorStop(0.65, `rgba(250,226,204,${alpha * 0.75})`);
      g.addColorStop(1, 'rgba(250,226,204,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.55, pr * 0.52, 0, 0, 6.29);
      ctx.fill();
    }
  }
}

// ---------------- particles ----------------
function burst(x, y, z, count, colors, speed = 16) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = (Math.random() - 0.5) * Math.PI;
    const v = speed * (0.35 + Math.random() * 0.85);
    particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(e) * v,
      vy: Math.sin(e) * v + 4,
      vz: Math.sin(a) * Math.cos(e) * v,
      life: 0, ttl: 0.9 + Math.random() * 0.9,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: 0.5 + Math.random() * 0.9,
    });
  }
}

function drawParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life > p.ttl) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 7 * dt;
    p.vx *= (1 - dt * 0.9); p.vz *= (1 - dt * 0.9);
    const s = project(p.x, p.y, p.z);
    if (!s) continue;
    const fade = 1 - p.life / p.ttl;
    ctx.globalAlpha = fade;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1, p.size * s.scale * 0.55), 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------- flight model ----------------
function updateFlight(dt) {
  const pitchIn = (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0)
                - (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0);
  const rollIn = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0)
               - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  let pitchCmd = pitchIn, rollCmd = rollIn;
  if (mouse.down && game.state === 'flying') {
    rollCmd = clamp((mouse.x - W / 2) / (W * 0.30), -1, 1);
    pitchCmd = clamp((H * 0.46 - mouse.y) / (H * 0.30), -1, 1);
  }
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('PageUp')) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('PageDown')) plane.throttle = clamp(plane.throttle - dt * 0.55, 0, 1);

  const authority = clamp(plane.speed / 42, 0.35, 1.15);
  // Roll eases toward the commanded bank; releasing levels the wings slowly.
  const targetRoll = rollCmd * 1.02;
  const rollRate = rollCmd !== 0 ? 2.6 : 1.5;
  plane.roll += clamp(targetRoll - plane.roll, -rollRate * dt * authority, rollRate * dt * authority);
  // Pitch: direct control with gentle self-levelling.
  plane.pitch += pitchCmd * 0.85 * dt * authority;
  if (pitchCmd === 0) plane.pitch -= plane.pitch * dt * 0.55;
  plane.pitch = clamp(plane.pitch, -0.62, 0.58);

  // Coordinated turn from bank.
  const turnRate = Math.tan(clamp(plane.roll, -1.1, 1.1)) * 9.81 / Math.max(26, plane.speed);
  plane.heading += turnRate * dt * 1.12;

  // Energy: thrust, drag, gravity along the flight path.
  const thrust = plane.throttle * 15.5;
  const drag = 0.00185 * plane.speed * plane.speed * (1 + Math.abs(plane.roll) * 0.35);
  plane.speed += (thrust - drag - Math.sin(plane.pitch) * 9.4) * dt;
  plane.speed = clamp(plane.speed, 12, 98);

  const stalling = plane.speed < 25;
  if (stalling) {
    plane.pitch -= dt * 0.5; // nose drops
    game.shake = Math.max(game.shake, 0.35);
  }

  const fwdX = Math.sin(plane.heading) * Math.cos(plane.pitch);
  const fwdZ = Math.cos(plane.heading) * Math.cos(plane.pitch);
  plane.vy = Math.sin(plane.pitch) * plane.speed - (stalling ? 7 : 0);
  plane.x += fwdX * plane.speed * dt;
  plane.z += fwdZ * plane.speed * dt;
  plane.y += plane.vy * dt;
  plane.y = Math.min(plane.y, 1450);

  // Soft world bounds: a nudge home instead of an invisible wall.
  const distHome = Math.hypot(plane.x - 200, plane.z - 600);
  if (distHome > 4300 && !game.warnedBounds) {
    game.warnedBounds = true;
    toast('TURN BACK', 'The light is fading — the course is behind you', '#ff9a5c');
  }
  if (distHome < 3800) game.warnedBounds = false;

  checkRing();
  checkGround(dt);
  audio.update(plane.throttle, plane.speed, game.state === 'flying');
}

function checkRing() {
  if (game.ringsDone >= RINGS.length) return;
  const ring = RINGS[game.ringsDone];
  const side = ringSide(ring);
  if (game.prevRingSide < 0 && side >= 0) {
    const radial = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
    if (radial <= ring.r) {
      const centreBonus = Math.round((1 - radial / ring.r) * 500);
      const gained = 600 + centreBonus;
      game.score += gained;
      game.ringsDone++;
      burst(ring.x, ring.y, ring.z, 42, ['#ffd23d', '#ffb02e', '#fff3d0', '#3ddc74'], 17);
      audio.chime(true);
      if (game.ringsDone >= RINGS.length) {
        toast('ALL 12 RINGS!', 'Now land on runway 18 — gentle, and slow', '#3ddc74', 2.6);
        statusEl.textContent = 'All rings complete. Land on the runway.';
      } else {
        toast(`RING ${game.ringsDone} · +${gained}`, centreBonus > 380 ? 'Dead centre!' : '', '#ffd23d', 1.5);
      }
      if (game.ringsDone < RINGS.length) game.prevRingSide = ringSide(RINGS[game.ringsDone]);
      return;
    }
    if (radial <= ring.r * 2.1) {
      toast('SO CLOSE — MISSED', 'Loop back and thread it clean', '#ff9a5c', 1.6);
      audio.chime(false);
    }
  }
  game.prevRingSide = side;
}

function onRunway() {
  return Math.abs(plane.x - RUNWAY.x) <= RUNWAY.width / 2 + 4
    && plane.z >= RUNWAY.z0 - 10 && plane.z <= RUNWAY.z1 + 10;
}

function checkGround(dt) {
  const ground = Math.max(0, terrainHeight(plane.x, plane.z));
  const agl = plane.y - ground;
  if (agl > 2.4) return;

  const headingDeg = ((plane.heading * DEG) % 360 + 360) % 360;
  const aligned = headingDeg < 28 || headingDeg > 332 || Math.abs(headingDeg - 180) < 28;
  const gentle = plane.vy > -6.5 && plane.pitch > -0.2 && Math.abs(plane.roll) < 0.32;

  if (onRunway() && aligned && gentle && plane.speed < 52) {
    if (game.ringsDone >= RINGS.length) {
      // Touchdown: grade it, roll out, finish.
      const smoothness = clamp(1 - Math.abs(plane.vy) / 6.5, 0, 1);
      const centre = clamp(1 - Math.abs(plane.x - RUNWAY.x) / (RUNWAY.width / 2), 0, 1);
      const landingBonus = Math.round(400 + smoothness * 700 + centre * 400);
      game.score += landingBonus;
      game.landingQuality = smoothness > 0.82 && centre > 0.7 ? 'Greased it on — butter!'
        : smoothness > 0.55 ? 'A tidy arrival.' : 'Firm, but she\'ll fly again.';
      game.state = 'rollout';
      plane.y = RUNWAY.height + 1.6;
      plane.pitch = 0; plane.roll = 0;
      burst(plane.x, plane.y, plane.z, 26, ['#f6ead2', '#d9c49c', '#ffd23d'], 8);
      audio.chime(true);
      toast('TOUCHDOWN!', `${game.landingQuality} +${landingBonus}`, '#3ddc74', 2.4);
      statusEl.textContent = 'Landed. Rolling out.';
    } else {
      // Touch-and-go before the course is done: bounce back into the air.
      plane.y = ground + 3.2;
      plane.pitch = Math.max(plane.pitch, 0.1);
      toast('TOUCH AND GO', `${RINGS.length - game.ringsDone} rings still out there`, '#eaf6f8', 1.7);
    }
    return;
  }

  // Anything else at ground level is a crash.
  game.state = 'crashed';
  game.shake = 1;
  game.flash = 0.55;
  const water = ground <= 0.4 && terrainHeight(plane.x, plane.z) < 0.4;
  burst(plane.x, plane.y + 2, plane.z, 70,
    water ? ['#bfe8f2', '#7ec8e8', '#ffffff'] : ['#ff9a5c', '#e4572e', '#5c6658', '#f6ead2'], 20);
  audio.thud();
  audio.update(0, 0, false);
  game.crashReason = water ? 'You ditched in the bay.'
    : onRunway() && !aligned ? 'You arrived sideways. The strip forgives a lot, not that.'
    : onRunway() ? 'Too fast, too steep — the gear folded.'
    : 'You met the terrain. It won.';
  statusEl.textContent = `Crashed. ${game.crashReason}`;
  void dt;
}

function updateRollout(dt) {
  plane.speed = Math.max(0, plane.speed - dt * (4.5 + plane.speed * 0.16));
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.y = RUNWAY.height + 1.6;
  plane.throttle = Math.max(0, plane.throttle - dt * 0.8);
  audio.update(plane.throttle, plane.speed, true);
  if (plane.speed < 2.5) {
    game.state = 'finished';
    const timeBonus = Math.max(0, Math.round(3600 - game.time * 14));
    game.score += timeBonus;
    game.timeBonus = timeBonus;
    game.finishGrade = game.score >= 12500 ? 'S' : game.score >= 10500 ? 'A'
      : game.score >= 8500 ? 'B' : game.score >= 6500 ? 'C' : 'D';
    if (game.score > game.best) {
      game.best = game.score;
      localStorage.setItem('ember-coast-best', String(game.best));
    }
    statusEl.textContent = `Finished. Score ${game.score}, grade ${game.finishGrade}.`;
  }
}

// Title-screen autopilot: a lazy banked circuit over the bay.
function updateTitleOrbit(t) {
  const a = t * 0.055;
  plane.x = -150 + Math.sin(a) * 780;
  plane.z = 1250 + Math.cos(a) * 780;
  plane.y = 265 + Math.sin(t * 0.21) * 26;
  plane.heading = a + Math.PI / 2; // tangent to the circle
  plane.roll = 0.34 + Math.sin(t * 0.4) * 0.05;
  plane.pitch = 0.015;
  plane.speed = 56;
  plane.throttle = 0.66;
}

// ---------------- HUD composition ----------------
function objectiveText() {
  if (game.state === 'rollout') return 'Rolling out…';
  if (game.ringsDone < RINGS.length) return `Ring ${game.ringsDone + 1} of ${RINGS.length} — follow the gold`;
  return 'Land on runway 18 — slow and gentle';
}

function drawHUD(t) {
  const headingDeg = ((plane.heading * DEG) % 360 + 360) % 360;
  const knots = plane.speed * 1.944;
  const altFt = plane.y * 3.281;

  drawCompass(ctx, W, headingDeg);
  drawCourseBanner(ctx, {
    ringsDone: game.ringsDone, ringsTotal: RINGS.length,
    time: game.time, score: game.score, objective: objectiveText(),
  });

  if (game.view === 'chase') {
    drawTape(ctx, 26, H * 0.52, knots, {
      title: 'AIRSPEED', unit: 'KNOTS', step: 10, pxPerUnit: 2.1,
      format: (v) => String(v), danger: 49,
    });
    drawTape(ctx, W - 100, H * 0.52, altFt, {
      title: 'ALTITUDE', unit: 'FEET', step: 100, pxPerUnit: 0.21,
      format: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v),
    });
    // Compact instrument cluster, bottom-left.
    const gy = H - 86, r = 52;
    drawHorizon(ctx, 92, gy, r, plane.roll, plane.pitch);
    drawAirspeed(ctx, 92 + r * 2 + 22, gy, r, knots);
    drawAltimeter(ctx, 92 + (r * 2 + 22) * 2, gy, r, altFt);
    drawThrottle(ctx, W - 108, H - 196, 82, 178, plane.throttle, 620 + plane.throttle * 1750);
  } else {
    // Cockpit: the full six-pack on the panel.
    const r = Math.min(74, H * 0.105);
    const cy = H * 0.885;
    const spacing = r * 2 + 26;
    const cx0 = W / 2 - spacing * 1.5;
    drawAirspeed(ctx, cx0, cy, r, knots);
    drawHorizon(ctx, cx0 + spacing, cy, r, plane.roll, plane.pitch);
    drawAltimeter(ctx, cx0 + spacing * 2, cy, r, altFt);
    drawVsi(ctx, cx0 + spacing * 3, cy, r, plane.vy * 196.85);
    drawThrottle(ctx, W - 108, H - 300, 82, 178, plane.throttle, 620 + plane.throttle * 1750);
  }

  // Guide to the next ring (or the runway threshold once rings are done).
  if (game.state === 'flying') {
    const target = game.ringsDone < RINGS.length
      ? RINGS[game.ringsDone]
      : { x: RUNWAY.x, y: RUNWAY.height + 26, z: RUNWAY.z1 - 160 };
    const dist = Math.hypot(plane.x - target.x, plane.y - target.y, plane.z - target.z);
    const p = project(target.x, target.y, target.z);
    if (p) {
      const onScreen = p.x > 70 && p.x < W - 70 && p.y > 90 && p.y < H - 90;
      drawRingGuide(ctx, W, H, p, dist, onScreen);
    } else {
      // Behind us: point down-and-around via mirrored projection.
      const behind = projectClamped(
        cam.x - (target.x - cam.x), target.y, cam.z - (target.z - cam.z));
      drawRingGuide(ctx, W, H, { x: W - behind.x, y: H * 0.82 }, dist, false);
    }
  }

  // Stall warning.
  if (game.state === 'flying' && plane.speed < 27) {
    const blink = Math.sin(t * 9) > -0.2;
    if (blink) {
      ctx.font = '800 30px "Avenir Next", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ff5040';
      ctx.fillText('⚠ STALL — NOSE DOWN, POWER ON', W / 2, H * 0.2);
      ctx.shadowBlur = 0;
    }
  }

  // Controls hint, bottom-right, quiet.
  ctx.font = '600 12.5px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.66)';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 5;
  ctx.fillText('W/S pitch · A/D bank · Shift/Ctrl throttle · C view · P pause · M mute', W - 18, H - 14);
  ctx.shadowBlur = 0;

  drawToast(ctx, W, H, game.toast);
}

// ---------------- screens ----------------
function dimScreen(alpha = 0.34) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(12,30,44,${alpha})`);
  g.addColorStop(0.6, `rgba(20,36,44,${alpha * 0.55})`);
  g.addColorStop(1, `rgba(24,30,34,${alpha + 0.22})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function bigTitle(text, y, size, color = '#fff6e0') {
  ctx.font = `900 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = color;
  ctx.fillText(text, W / 2, y);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function bodyText(text, y, size = 19, color = '#eaf6f8', weight = 600) {
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = color;
  ctx.fillText(text, W / 2, y);
  ctx.shadowBlur = 0;
}

function drawTitle(t) {
  dimScreen(0.30);
  bodyText('✈  L A K S A N A   A E R O   C L U B   P R E S E N T S', H * 0.13, 15, '#ffd9a3', 700);
  bigTitle('EMBER COAST', H * 0.235, Math.min(104, W * 0.085));
  // Ember rule under the title.
  const ruleW = Math.min(520, W * 0.42);
  const rule = ctx.createLinearGradient(W / 2 - ruleW / 2, 0, W / 2 + ruleW / 2, 0);
  rule.addColorStop(0, 'rgba(228,87,46,0)');
  rule.addColorStop(0.5, '#e4572e');
  rule.addColorStop(1, 'rgba(228,87,46,0)');
  ctx.fillStyle = rule;
  ctx.fillRect(W / 2 - ruleW / 2, H * 0.235 + Math.min(104, W * 0.085) * 0.62, ruleW, 4);

  bodyText('Twelve rings over a golden coastline — round the lighthouse, up the river,', H * 0.375, 20);
  bodyText('through the mountain pass, then grease it onto the strip before dark.', H * 0.375 + 30, 20);

  const pulse = 0.72 + 0.28 * Math.sin(t * 3.2);
  ctx.globalAlpha = pulse;
  bodyText('▶  CLICK  OR  PRESS  ENTER  TO  FLY', H * 0.545, 25, '#ffd23d', 800);
  ctx.globalAlpha = 1;

  // Controls card, bottom-left, clear of the aeroplane.
  const rows = [
    ['W / S  or  ↑ / ↓', 'pitch — climb and dive'],
    ['A / D  or  ← / →', 'bank into the turn'],
    ['Shift / Ctrl  or  wheel', 'throttle'],
    ['Hold mouse', 'steer toward the cursor'],
    ['C', 'chase ⇄ cockpit view'],
  ];
  const cardX = 34, cardY = H - 34 - rows.length * 30 - 44, cardW = 392;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, rows.length * 30 + 44, 14);
  ctx.fillStyle = 'rgba(10,32,38,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = '800 13px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffb84d';
  ctx.fillText('HOW TO FLY', cardX + 20, cardY + 24);
  rows.forEach(([key, what], i) => {
    const y = cardY + 54 + i * 30;
    ctx.font = '750 15.5px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd9a3';
    ctx.fillText(key, cardX + 20, y);
    ctx.font = '600 15.5px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#eaf6f8';
    ctx.fillText(what, cardX + 196, y);
  });

  if (game.best > 0) {
    ctx.font = '750 16px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffd23d';
    ctx.fillText(`Best score: ${game.best.toLocaleString('en-US')} pts`, W - 36, H - 40);
    ctx.shadowBlur = 0;
  }
}

function drawEndScreen() {
  dimScreen(0.44);
  if (game.state === 'crashed') {
    bigTitle('DOWN IN THE DUSK', H * 0.30, Math.min(72, W * 0.06), '#ffb59a');
    bodyText(game.crashReason || '', H * 0.30 + 62, 21);
    bodyText(`Rings threaded: ${game.ringsDone} of ${RINGS.length}   ·   Score: ${game.score.toLocaleString('en-US')} pts`, H * 0.30 + 108, 19, '#ffd9a3', 700);
  } else {
    bigTitle('HOME BEFORE DARK', H * 0.26, Math.min(76, W * 0.062));
    bodyText(game.landingQuality, H * 0.26 + 64, 21);
    const mm = String(Math.floor(game.time / 60)).padStart(2, '0');
    const ss = String(Math.floor(game.time % 60)).padStart(2, '0');
    bodyText(`Time ${mm}:${ss}   ·   Time bonus +${(game.timeBonus || 0).toLocaleString('en-US')}   ·   Score ${game.score.toLocaleString('en-US')} pts`, H * 0.26 + 112, 20, '#ffd9a3', 700);
    // Grade medallion.
    const gx = W / 2, gy = H * 0.26 + 205, gr = 52;
    const medal = ctx.createRadialGradient(gx - 14, gy - 16, 6, gx, gy, gr);
    medal.addColorStop(0, '#ffe9a8');
    medal.addColorStop(0.7, '#f2b33d');
    medal.addColorStop(1, '#c47f1d');
    ctx.fillStyle = medal;
    ctx.beginPath(); ctx.arc(gx, gy, gr, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,224,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = '900 58px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5c3a08';
    ctx.fillText(game.finishGrade, gx, gy + 3);
    bodyText('PILOT GRADE', gx, gy + gr + 24, 13, '#ffd9a3', 800);
    if (game.best > 0) bodyText(`Best: ${game.best.toLocaleString('en-US')} pts`, H * 0.26 + 205 + gr + 58, 16, '#eaf6f8', 650);
  }
  bodyText('▶  CLICK  OR  PRESS  ENTER  TO  FLY  AGAIN', H * 0.845, 22, '#ffd23d', 800);
}

// ---------------- render ----------------
function render(t, dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (game.shake > 0.01) {
    const s = game.shake * 9;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  updateCamera();
  drawSky(t);
  drawTerrain(t);
  drawRunway(t);
  drawScenery(t);
  drawRings(t);
  drawClouds(t);
  drawParticles(dt);

  // The aeroplane.
  const gLoad = 1 / Math.max(0.42, Math.cos(plane.roll));
  if (game.view === 'chase' && game.state !== 'crashed') {
    const span = clamp(W * 0.34, 300, 560) * (game.state === 'title' ? 0.82 : 1);
    const planeY = (game.state === 'title' ? H * 0.72 : H * 0.665) + plane.pitch * H * 0.05;
    // Wingtip vapour in hard turns.
    if (Math.abs(plane.roll) > 0.52 && plane.speed > 40 && game.state === 'flying') {
      for (const s of [-1, 1]) {
        vapor.push({
          x: W / 2 + Math.cos(plane.roll) * s * span * 0.5,
          y: planeY + Math.sin(plane.roll) * s * span * 0.5,
          life: 0,
        });
      }
    }
    drawChasePlane(ctx, W / 2, planeY, span, plane.roll, plane.pitch, t, gLoad, plane.throttle);
  } else if (game.view === 'cockpit' && game.state !== 'crashed') {
    drawCockpitFrame(ctx, W, H, plane.roll, plane.pitch, t, plane.throttle);
  }

  // Vapour trails drift down-screen and fade.
  for (let i = vapor.length - 1; i >= 0; i--) {
    const v = vapor[i];
    v.life += dt;
    if (v.life > 0.85) { vapor.splice(i, 1); continue; }
    v.y += dt * H * 0.16;
    v.x += (v.x - W / 2) * dt * 0.35;
    const fade = 1 - v.life / 0.85;
    ctx.globalAlpha = fade * 0.4;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(v.x, v.y, 3 + v.life * 15, 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Speed streaks at the frame edges when she's really moving.
  if (game.state === 'flying' && plane.speed > 72) {
    const intensity = clamp((plane.speed - 72) / 26, 0, 1);
    ctx.strokeStyle = `rgba(255,255,255,${0.16 * intensity})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const seed = Math.sin(i * 127.1 + Math.floor(t * 14) * 311.7) * 43758.5;
      const frac = seed - Math.floor(seed);
      const side = i % 2 === 0 ? 0 : 1;
      const x = side ? W - frac * W * 0.13 : frac * W * 0.13;
      const y = ((i * 0.173 + t * 0.9) % 1) * H;
      const len = 46 + intensity * 90;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (side ? -1 : 1) * len * 0.24, y + len);
      ctx.stroke();
    }
  }

  // Warm vignette to seat the frame.
  const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.52, W / 2, H / 2, Math.max(W, H) * 0.78);
  vig.addColorStop(0, 'rgba(40,18,8,0)');
  vig.addColorStop(1, 'rgba(40,18,8,0.30)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,240,220,${game.flash})`;
    ctx.fillRect(0, 0, W, H);
  }

  if (game.state === 'title') drawTitle(t);
  else if (game.state === 'finished' || game.state === 'crashed') {
    drawHUD(t);
    drawEndScreen();
  } else {
    drawHUD(t);
    if (game.paused) {
      dimScreen(0.4);
      bigTitle('PAUSED', H * 0.44, 54);
      bodyText('Press P to keep flying', H * 0.44 + 58, 19);
    }
  }
}

// ---------------- staged screenshots (?shot=…) ----------------
// Deterministic scenes for the entry's screenshots: real renders of this
// exact code, posed at the photogenic moments. Also handy for play-testing.
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let shotTime = null;

function stageShot(name) {
  game.state = 'flying';
  if (name === 'cover') {
    // Banking over the surf toward the lighthouse ring, sea on the left.
    plane.x = 6; plane.y = 234; plane.z = 1152;
    plane.heading = -0.40; plane.roll = -0.32; plane.pitch = 0.045;
    plane.speed = 61; plane.throttle = 0.78;
    game.ringsDone = 1; game.score = 1640; game.time = 31;
    game.view = 'chase'; shotTime = 12.4;
    toast('RING 1 · +980', 'Dead centre!', '#ffd23d', 2.4);
    game.toast.age = 0.55;
  } else if (name === 'cockpit') {
    // In the office, climbing the river valley toward the pass.
    plane.x = 700; plane.y = 295; plane.z = 2220;
    plane.heading = 0.52; plane.roll = 0.18; plane.pitch = 0.035;
    plane.speed = 58; plane.throttle = 0.84; plane.vy = 2.1;
    game.ringsDone = 5; game.score = 5120; game.time = 79;
    game.view = 'cockpit'; shotTime = 31.7;
  } else if (name === 'landing') {
    // Short final: strip ahead, lights lit, PAPI two-and-two.
    plane.x = 108; plane.y = 64; plane.z = 820;
    plane.heading = Math.PI + 0.03; plane.roll = 0.06; plane.pitch = -0.05;
    plane.speed = 41; plane.throttle = 0.34; plane.vy = -2.3;
    game.ringsDone = 12; game.score = 10840; game.time = 158;
    game.view = 'chase'; shotTime = 52.2;
  } else if (name === 'title') {
    game.state = 'title';
    game.best = 11240;
    shotTime = 8.0;
    updateTitleOrbit(shotTime);
  }
  if (game.ringsDone < RINGS.length) game.prevRingSide = ringSide(RINGS[game.ringsDone]);
}

if (shot) stageShot(shot);

// ---------------- main loop ----------------
let lastNow = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  const t = shotTime !== null ? shotTime : now / 1000;

  if (shotTime === null && !game.paused) {
    if (game.state === 'title') updateTitleOrbit(t);
    else if (game.state === 'flying') { game.time += dt; updateFlight(dt); }
    else if (game.state === 'rollout') { game.time += dt; updateRollout(dt); }
    if (game.toast) {
      game.toast.age += dt;
      if (game.toast.age > game.toast.ttl) game.toast = null;
    }
    game.shake = Math.max(0, game.shake - dt * 1.7);
    game.flash = Math.max(0, game.flash - dt * 1.4);
  }
  render(t, shotTime !== null ? 0.016 : dt);
}
requestAnimationFrame(frame);
