// Ember Coast — instruments and HUD. Every gauge is lit: warm backlight,
// glass glint, amber needles. Altitude, speed and heading are always on
// screen, in both views, because a flight game that hides them is a screensaver.

const AMBER = '#ffb84d';
const INK = '#eaf6f8';
const DIM = 'rgba(234,246,248,0.62)';

function panelBox(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(10,32,38,0.58)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function label(ctx, text, x, y, size, color = DIM, align = 'center', weight = 600) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

// Compass tape across the top: heading in degrees with cardinal letters.
export function drawCompass(ctx, w, headingDeg) {
  const tapeW = Math.min(460, w * 0.42);
  const x0 = (w - tapeW) / 2, y = 16;
  panelBox(ctx, x0, y, tapeW, 44, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y, tapeW, 44, 10); ctx.clip();
  const pxPerDeg = tapeW / 90;
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    let deg = Math.round((headingDeg + d) / 5) * 5;
    const off = (deg - headingDeg) * pxPerDeg;
    const x = w / 2 + off;
    if (x < x0 + 6 || x > x0 + tapeW - 6) continue;
    deg = ((deg % 360) + 360) % 360;
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(234,246,248,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 30);
    ctx.lineTo(x, y + (major ? 18 : 24));
    ctx.stroke();
    if (major) label(ctx, cardinals[deg], x, y + 11, 13, deg === 0 ? '#ff8a5c' : INK, 'center', 700);
    else if (deg % 30 === 0) label(ctx, String(deg / 10).padStart(2, '0'), x, y + 11, 11, DIM);
  }
  ctx.restore();
  // Centre lubber + digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, y + 44);
  ctx.lineTo(w / 2 + 7, y + 44);
  ctx.lineTo(w / 2, y + 34);
  ctx.closePath(); ctx.fill();
  const hdg = String(Math.round(((headingDeg % 360) + 360) % 360)).padStart(3, '0');
  panelBox(ctx, w / 2 - 34, y + 46, 68, 26, 7);
  label(ctx, `${hdg}°`, w / 2, y + 60, 16, AMBER, 'center', 700);
}

// Vertical tape (speed on the left, altitude on the right) with a digital
// readout box in the middle — the classic glass-cockpit arrangement.
export function drawTape(ctx, x, cy, value, opts) {
  const { title, unit, step, pxPerUnit, format, danger } = opts;
  const tapeH = 300, tapeW = 74;
  const y0 = cy - tapeH / 2;
  panelBox(ctx, x, y0, tapeW, tapeH, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y0, tapeW, tapeH, 12); ctx.clip();
  const first = Math.floor((value - tapeH / 2 / pxPerUnit) / step) * step;
  for (let v = first; v < value + tapeH / 2 / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const y = cy - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = danger && v <= danger ? '#ff6b5c' : 'rgba(234,246,248,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + tapeW - (major ? 18 : 11), y);
    ctx.lineTo(x + tapeW - 4, y);
    ctx.stroke();
    if (major) label(ctx, format(v), x + tapeW - 24, y, 13, INK, 'right', 600);
  }
  if (danger) { // red band below the safe value
    const yDanger = cy - (danger - value) * pxPerUnit;
    if (yDanger < y0 + tapeH) {
      ctx.fillStyle = 'rgba(255,80,60,0.20)';
      ctx.fillRect(x + tapeW - 10, Math.max(y0, yDanger), 6, y0 + tapeH - Math.max(y0, yDanger));
    }
  }
  ctx.restore();
  panelBox(ctx, x + 2, y0 - 30, tapeW - 4, 24, 7);
  label(ctx, title, x + tapeW / 2, y0 - 17, 10.5, '#ffd9a3', 'center', 750);
  // Digital readout with a pointer.
  ctx.beginPath();
  ctx.roundRect(x - 4, cy - 19, tapeW + 8, 38, 8);
  ctx.fillStyle = 'rgba(8,26,32,0.92)';
  ctx.fill();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  label(ctx, format(Math.round(value)), x + tapeW / 2 - 4, cy - 4, 21, '#fff', 'center', 750);
  label(ctx, unit, x + tapeW / 2 - 4, cy + 12, 9.5, DIM, 'center', 700);
}

// One round steam gauge with a lit face.
function gaugeFace(ctx, cx, cy, r, title) {
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#2c4a52');
  g.addColorStop(0.75, '#162e35');
  g.addColorStop(1, '#0b1e24');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.75)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r + 2.5, 0, 6.29); ctx.stroke();
  if (title) label(ctx, title, cx, cy + r * 0.40, Math.max(9, r * 0.20), DIM, 'center', 700);
  // Glass glint.
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.38, cy - r * 0.48, r * 0.42, r * 0.2, -0.6, 0, 6.29);
  ctx.fill();
}

function needle(ctx, cx, cy, r, angle, color = AMBER, width = 3) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.82, cy + Math.sin(angle) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = '#0d2229';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.8)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

export function drawHorizon(ctx, cx, cy, r, roll, pitch) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchPx = pitch * r * 1.15;
  const sky = ctx.createLinearGradient(0, -r * 1.6, 0, pitchPx);
  sky.addColorStop(0, '#7ec8e8');
  sky.addColorStop(1, '#cfeef7');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6 + pitchPx);
  const gnd = ctx.createLinearGradient(0, pitchPx, 0, r * 1.6);
  gnd.addColorStop(0, '#a9713f');
  gnd.addColorStop(1, '#6e4525');
  ctx.fillStyle = gnd;
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6 - pitchPx);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  // Pitch ladder.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const y = pitchPx - (deg / 57.3) * r * 1.15;
    const half = deg % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath(); ctx.moveTo(-half, y); ctx.lineTo(half, y); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,205,140,0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r + 2.5, 0, 6.29); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.38, cy - r * 0.48, r * 0.42, r * 0.2, -0.6, 0, 6.29);
  ctx.fill();
  // Fixed aircraft symbol + bank pointer.
  ctx.strokeStyle = '#ffd23d';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffd23d';
  ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, 6.29); ctx.fill();
  const bankA = -Math.PI / 2 - roll;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(bankA) * r * 0.97, cy + Math.sin(bankA) * r * 0.97);
  ctx.lineTo(cx + Math.cos(bankA + 0.16) * r * 0.8, cy + Math.sin(bankA + 0.16) * r * 0.8);
  ctx.lineTo(cx + Math.cos(bankA - 0.16) * r * 0.8, cy + Math.sin(bankA - 0.16) * r * 0.8);
  ctx.closePath(); ctx.fill();
  label(ctx, 'ATTITUDE', cx, cy + r * 0.78, Math.max(8.5, r * 0.19), 'rgba(255,255,255,0.75)', 'center', 700);
}

export function drawAltimeter(ctx, cx, cy, r, altFt) {
  gaugeFace(ctx, cx, cy, r, 'ALT · FT');
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    label(ctx, String(i), cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, r * 0.3, INK, 'center', 700);
    for (let j = 1; j < 5; j++) {
      const ta = a + (j / 50) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(234,246,248,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ta) * r * 0.88, cy + Math.sin(ta) * r * 0.88);
      ctx.lineTo(cx + Math.cos(ta) * r * 0.96, cy + Math.sin(ta) * r * 0.96);
      ctx.stroke();
    }
  }
  const hundreds = ((altFt % 1000) / 1000) * Math.PI * 2 - Math.PI / 2;
  const thousands = ((altFt % 10000) / 10000) * Math.PI * 2 - Math.PI / 2;
  needle(ctx, cx, cy, r * 0.62, thousands, '#eaf6f8', 4.5);
  needle(ctx, cx, cy, r, hundreds, AMBER, 3);
}

export function drawAirspeed(ctx, cx, cy, r, knots) {
  gaugeFace(ctx, cx, cy, r, 'KNOTS');
  const maxKt = 200;
  const angleFor = (kt) => Math.PI * 0.75 + (kt / maxKt) * Math.PI * 1.5;
  // Coloured arcs: green normal, yellow caution, red line.
  const arcs = [[45, 120, '#3ddc74'], [120, 165, '#ffd23d'], [165, 200, '#ff5040']];
  for (const [a, b, color] of arcs) {
    ctx.strokeStyle = color;
    ctx.lineWidth = r * 0.09;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.88, angleFor(a), angleFor(b));
    ctx.stroke();
  }
  for (let kt = 0; kt <= maxKt; kt += 20) {
    const a = angleFor(kt);
    label(ctx, String(kt), cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66, r * 0.24, INK, 'center', 700);
  }
  needle(ctx, cx, cy, r, angleFor(Math.min(maxKt, knots)));
}

export function drawVsi(ctx, cx, cy, r, fpm) {
  gaugeFace(ctx, cx, cy, r, 'CLIMB');
  const angleFor = (v) => (Math.max(-2000, Math.min(2000, v)) / 2000) * Math.PI * 0.82;
  for (const v of [-2000, -1000, 0, 1000, 2000]) {
    const a = Math.PI + angleFor(v) * -1 + Math.PI; // 0 at left, up = climb
    const ang = Math.PI - angleFor(v);
    label(ctx, v === 0 ? '0' : String(Math.abs(v) / 1000), cx + Math.cos(ang) * r * 0.68, cy + Math.sin(ang) * r * 0.68, r * 0.26, INK, 'center', 700);
    void a;
  }
  label(ctx, '×1000 FPM', cx, cy - r * 0.34, r * 0.18, DIM, 'center', 700);
  needle(ctx, cx, cy, r, Math.PI - angleFor(fpm));
}

export function drawThrottle(ctx, x, y, w, h, throttle, rpm) {
  panelBox(ctx, x, y, w, h, 12);
  label(ctx, 'THROTTLE', x + w / 2, y + 16, 11, DIM, 'center', 700);
  const barY = y + 30, barH = h - 62;
  ctx.beginPath(); ctx.roundRect(x + w / 2 - 11, barY, 22, barH, 8);
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  const fillH = barH * throttle;
  const grad = ctx.createLinearGradient(0, barY + barH, 0, barY);
  grad.addColorStop(0, '#3ddc74');
  grad.addColorStop(0.7, '#ffd23d');
  grad.addColorStop(1, '#ff7a3d');
  ctx.beginPath(); ctx.roundRect(x + w / 2 - 11, barY + barH - fillH, 22, fillH, 8);
  ctx.fillStyle = grad; ctx.fill();
  // Lever knob.
  ctx.fillStyle = '#f6ead2';
  ctx.beginPath(); ctx.arc(x + w / 2, barY + barH - fillH, 13, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,30,0.6)';
  ctx.lineWidth = 1.6; ctx.stroke();
  label(ctx, `${Math.round(rpm)} RPM`, x + w / 2, y + h - 15, 12.5, AMBER, 'center', 700);
}

// Score / course banner, top-left; timer and rings at a glance.
export function drawCourseBanner(ctx, state) {
  const x = 18, y = 16, w = 252, h = 92;
  panelBox(ctx, x, y, w, h, 12);
  label(ctx, 'EMBER COAST · RING RUN', x + 16, y + 20, 12.5, AMBER, 'left', 800);
  const rings = state.ringsDone, total = state.ringsTotal;
  for (let i = 0; i < total; i++) {
    const cx = x + 22 + i * 18, cy = y + 46;
    ctx.beginPath(); ctx.arc(cx, cy, 6.5, 0, 6.29);
    if (i < rings) { ctx.fillStyle = '#3ddc74'; ctx.fill(); }
    else if (i === rings) {
      ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.fillStyle = 'rgba(255,210,61,0.35)'; ctx.fill();
    } else { ctx.strokeStyle = 'rgba(234,246,248,0.4)'; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
  const mm = String(Math.floor(state.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(state.time % 60)).padStart(2, '0');
  label(ctx, `⏱ ${mm}:${ss}`, x + 16, y + 74, 16, INK, 'left', 700);
  label(ctx, `${state.score.toLocaleString('en-US')} pts`, x + w - 16, y + 74, 16, '#ffd23d', 'right', 750);
  if (state.objective) {
    label(ctx, state.objective, x + w / 2, y + h + 18, 14.5, '#fff', 'center', 700);
  }
}

// An arrow at the screen edge pointing at the next ring when it is off-frame,
// plus its distance. When the ring is on screen, a small diamond marks it.
export function drawRingGuide(ctx, w, h, screen, dist, onScreen) {
  if (onScreen) {
    ctx.save();
    ctx.translate(screen.x, screen.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffd23d';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-9, -9, 18, 18);
    ctx.restore();
    label(ctx, `${Math.round(dist)} m`, screen.x, screen.y + 30, 13, '#ffd23d', 'center', 700);
    return;
  }
  const cx = w / 2, cy = h / 2;
  const ang = Math.atan2(screen.y - cy, screen.x - cx);
  const rx = Math.min(w * 0.44, Math.abs(Math.cos(ang)) > 0.01 ? (w * 0.44) : w);
  const px = cx + Math.cos(ang) * Math.min(rx, w * 0.44);
  const py = cy + Math.sin(ang) * Math.min(h * 0.38, Math.abs(Math.sin(ang)) * h * 0.42 + 40);
  ctx.save();
  ctx.translate(clamp(px, 60, w - 60), clamp(py, 90, h - 90));
  ctx.rotate(ang);
  ctx.fillStyle = '#ffd23d';
  ctx.beginPath();
  ctx.moveTo(20, 0); ctx.lineTo(-10, -13); ctx.lineTo(-4, 0); ctx.lineTo(-10, 13);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  label(ctx, `RING ${Math.round(dist)} m`, clamp(px, 60, w - 60), clamp(py, 90, h - 90) + 30, 13, '#ffd23d', 'center', 750);
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// Transient centre-screen message ("RING 4 · +850", "STALL", ...).
export function drawToast(ctx, w, h, toast) {
  if (!toast) return;
  const age = toast.age;
  const alpha = age < 0.15 ? age / 0.15 : age > toast.ttl - 0.4 ? Math.max(0, (toast.ttl - age) / 0.4) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  const scale = 1 + Math.max(0, 0.25 - age) * 0.9;
  ctx.translate(w / 2, h * 0.30);
  ctx.scale(scale, scale);
  ctx.font = `800 40px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = toast.color || '#ffd23d';
  ctx.fillText(toast.text, 0, 0);
  if (toast.sub) {
    ctx.font = `650 19px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.fillText(toast.sub, 0, 38);
  }
  ctx.restore();
}
