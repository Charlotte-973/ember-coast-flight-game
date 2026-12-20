// Ember Coast — the world: a golden-hour coastline you can learn by heart.
// Sea to the west, a river valley in the middle, a mountain wall to the east,
// one lighthouse on the point, and a single strip of runway on the coastal
// plain. Everything is a deterministic function of (x, z) so the terrain, the
// collision height and the scenery scatter always agree with each other.

// ---------- deterministic value noise ----------
function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smooth(t) { return t * t * (3 - 2 * t); }

export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  const u = smooth(fx), v = smooth(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// Ridged noise for the mountain wall: sharp crests, soft valleys.
function ridge(x, z) {
  const n = fbm(x, z, 4);
  const r = 1 - Math.abs(2 * n - 1);
  return r * r;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---------- geography ----------
// The shoreline wanders: bays and headlands instead of a ruler line.
export function coastX(z) {
  return -500 + 220 * Math.sin(z * 0.00042 + 1.3) + 90 * Math.sin(z * 0.0011);
}

// The river that carved the valley, running roughly north.
export function riverX(z) {
  return 780 + 420 * Math.sin(z * 0.00055 + 0.4);
}

// The runway: a north-south strip on the coastal plain.
export const RUNWAY = {
  x: 120, z0: -980, z1: 420, width: 46, height: 14,
  get length() { return this.z1 - this.z0; },
  get centerZ() { return (this.z0 + this.z1) / 2; },
};

// The lighthouse point, on a headland west of the strip.
export const LIGHTHOUSE = { x: -330, z: 1400 };

export function terrainHeight(x, z) {
  const shore = coastX(z);
  const inland = x - shore; // metres east of the waterline

  // Rolling coastal plain, rising gently inland.
  let h = 6 + smoothstep(0, 1400, inland) * 90;
  h += (fbm(x * 0.0016 + 7, z * 0.0016 - 3) - 0.5) * 46 * smoothstep(-60, 500, inland);

  // The mountain wall in the east, with a pass where the river breaks through.
  const wall = smoothstep(880, 2050, x);
  const pass = Math.exp(-Math.pow((z - 2600) / 620, 2)); // the gap the course threads
  h += wall * (1 - 0.72 * pass) * (150 + ridge(x * 0.00085 + 31, z * 0.00085) * 640);

  // Carve the river valley.
  const riverDist = Math.abs(x - riverX(z));
  const valley = Math.exp(-Math.pow(riverDist / 330, 2));
  h = lerp(h, 16 + fbm(x * 0.004, z * 0.004) * 10, valley * 0.82 * smoothstep(200, 700, inland));

  // A headland for the lighthouse, so it stands on rock, not in the surf.
  const lhDist = Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z);
  h = lerp(38, h, smoothstep(60, 420, lhDist));

  // Flatten the airfield plateau around the runway.
  const rwDx = Math.abs(x - RUNWAY.x);
  const rwDz = z < RUNWAY.z0 ? RUNWAY.z0 - z : z > RUNWAY.z1 ? z - RUNWAY.z1 : 0;
  const rwDist = Math.hypot(Math.max(0, rwDx - 130), rwDz);
  h = lerp(RUNWAY.height, h, smoothstep(0, 340, rwDist));

  // Under the sea the bed shelves away; the water surface itself is y = 0.
  if (inland < 0) {
    const bed = -4 - smoothstep(0, 900, -inland) * 46 + (fbm(x * 0.002, z * 0.002) - 0.5) * 6;
    h = lerp(bed, h, smoothstep(-90, 30, inland));
  }
  return h;
}

export function isWater(x, z) {
  return terrainHeight(x, z) < 0.4;
}

// Colour ramp for a terrain quad, by height, slope and a patchiness noise so
// fields and scrub break up the green. Returns [r, g, b] in 0..255.
const RAMP = [
  // height, colour — golden-hour palette, warm light from the west
  [-60, [16, 62, 96]],    // deep water
  [-6,  [24, 96, 128]],   // shallows
  [0.4, [52, 140, 150]],  // surf line
  [2.2, [232, 204, 150]], // wet sand
  [4.5, [236, 212, 154]], // dry sand
  [9,   [132, 172, 86]],  // coastal grass
  [42,  [96, 152, 74]],   // meadow
  [150, [72, 128, 70]],   // forest green
  [300, [88, 116, 76]],   // high scrub
  [430, [128, 112, 96]],  // bare rock
  [580, [168, 156, 148]], // pale crag
  [720, [244, 240, 236]], // snow
];

export function terrainColor(x, z, h, slope) {
  let lo = RAMP[0], hi = RAMP[RAMP.length - 1];
  for (let i = 0; i < RAMP.length - 1; i++) {
    if (h >= RAMP[i][0] && h <= RAMP[i + 1][0]) { lo = RAMP[i]; hi = RAMP[i + 1]; break; }
  }
  const t = clamp((h - lo[0]) / Math.max(1, hi[0] - lo[0]), 0, 1);
  let r = lerp(lo[1][0], hi[1][0], t);
  let g = lerp(lo[1][1], hi[1][1], t);
  let b = lerp(lo[1][2], hi[1][2], t);

  if (h > 4 && h < 340) {
    // Patchwork fields on the gentle ground, scrub speckle higher up.
    const field = noise2(Math.floor(x / 190) * 3.7, Math.floor(z / 190) * 3.7);
    const patch = noise2(x * 0.012, z * 0.012);
    if (slope < 0.35 && h < 130) {
      const warm = field > 0.62 ? 26 : field < 0.3 ? -14 : 0;
      r += warm; g += warm * 0.35; b -= warm * 0.5;
    }
    const speck = (patch - 0.5) * 26;
    r += speck; g += speck; b += speck * 0.6;
  }
  if (slope > 0.55 && h > 60) {
    // Steep faces shed their soil: grey-brown rock shows through.
    const k = clamp((slope - 0.55) * 1.6, 0, 0.75);
    r = lerp(r, 122, k); g = lerp(g, 108, k); b = lerp(b, 96, k);
  }
  return [r, g, b];
}

// ---------- the ring course ----------
// Twelve rings: out over the surf, around the lighthouse, up the river
// valley, through the mountain pass, and back down to the strip. Each ring
// faces the direction of travel so passing through it feels earned.
export const RINGS = [
  { x: 120,  y: 150, z: 900,   r: 30 },
  { x: -180, y: 170, z: 1500,  r: 30 },
  { x: -560, y: 190, z: 2050,  r: 32 }, // past the lighthouse point
  { x: -60,  y: 210, z: 2650,  r: 30 },
  { x: 620,  y: 190, z: 3050,  r: 30 }, // turning into the valley mouth
  { x: 1080, y: 230, z: 2750,  r: 28 }, // up the river
  { x: 1250, y: 300, z: 2150,  r: 28 },
  { x: 1450, y: 380, z: 2600,  r: 30 }, // climbing for the pass
  { x: 1750, y: 430, z: 3050,  r: 32 }, // through the pass
  { x: 1250, y: 360, z: 3600,  r: 30 }, // swinging back west
  { x: 520,  y: 260, z: 3350,  r: 30 },
  { x: 120,  y: 170, z: 2350,  r: 30 }, // final approach gate, runway ahead
];

// Ring facing: derived from the course direction at each ring.
for (let i = 0; i < RINGS.length; i++) {
  const prev = RINGS[Math.max(0, i - 1)];
  const next = RINGS[Math.min(RINGS.length - 1, i + 1)];
  const dx = next.x - prev.x, dz = next.z - prev.z;
  const len = Math.hypot(dx, dz) || 1;
  RINGS[i].nx = dx / len; // normal = direction of travel
  RINGS[i].nz = dz / len;
}

// ---------- scenery scatter (precomputed once, deterministic) ----------
function scatter(count, accept) {
  const out = [];
  let seed = 1234567;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 0) / 4294967296);
  };
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const x = -2600 + rand() * 5600;
    const z = -2600 + rand() * 7200;
    const item = accept(x, z, rand);
    if (item) out.push(item);
  }
  return out;
}

// Pine trees on the green slopes — two stacked triangles and a trunk reads
// perfectly at flying speed, and a thousand of them cost almost nothing.
export const TREES = scatter(2700, (x, z, rand) => {
  const h = terrainHeight(x, z);
  if (h < 10 || h > 340) return null;
  if (noise2(x * 0.0011 + 51, z * 0.0011) < 0.40) return null; // forest stands, not confetti
  if (Math.abs(x - RUNWAY.x) < 190 && z > RUNWAY.z0 - 260 && z < RUNWAY.z1 + 260) return null;
  return { x, z, y: h, s: 0.75 + rand() * 0.9, tone: rand() };
});

// Little coastal houses with terracotta roofs near the strip and the shore.
export const HOUSES = scatter(64, (x, z, rand) => {
  const h = terrainHeight(x, z);
  if (h < 8 || h > 70) return null;
  const nearStrip = Math.abs(x - RUNWAY.x) > 240 && Math.abs(x - RUNWAY.x) < 900 && z > -1400 && z < 900;
  const nearShore = Math.abs(x - coastX(z)) > 120 && Math.abs(x - coastX(z)) < 520;
  if (!nearStrip && !nearShore) return null;
  return { x, z, y: h, rot: rand() * Math.PI, s: 0.8 + rand() * 0.7, tone: rand() };
});

// Sailboats riding at anchor in the bay.
export const BOATS = scatter(26, (x, z, rand) => {
  if (terrainHeight(x, z) > -6) return null;
  if (x < -2400) return null;
  return { x, z, rot: rand() * Math.PI * 2, s: 0.8 + rand() * 0.8, phase: rand() * 6.28 };
});

// Puffball clouds drifting at cruising altitude.
export const CLOUDS = scatter(70, (x, z, rand) => ({
  x, z, y: 520 + rand() * 340, s: 90 + rand() * 190, phase: rand() * 6.28,
}));
