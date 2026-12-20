// Ember Coast — the aeroplane itself, drawn fresh every frame with canvas
// paths: a little cream-and-ember high-wing tourer seen from behind and
// above (chase view), plus the cockpit you sit in when you press C.
// No images: gradients, rivet lines and a spinning prop disc do the work.

const CREAM = '#f6ead2';
const CREAM_DARK = '#d9c49c';
const EMBER = '#e4572e';
const EMBER_DARK = '#b23c1c';
const TEAL = '#17616b';
const GLASS = '#9fd8e8';

// Draw the tourer centred at (cx, cy), wingspan `span` px, banked by `roll`
// radians and pitched by `pitch` (nose up positive). `t` is seconds, for the
// prop blur and the blinking lights. `gLoad` bends the wings a touch.
export function drawChasePlane(ctx, cx, cy, span, roll, pitch, t, gLoad, throttle) {
  const u = span / 100; // one unit ≈ 1% of wingspan
  ctx.save();
  ctx.translate(cx, cy + pitch * 26 * u);
  ctx.rotate(roll);
  const squash = 1 - Math.abs(pitch) * 0.22; // foreshorten when climbing/diving
  ctx.scale(1, squash);

  const wingBend = clamp((gLoad - 1) * 2.2, -3, 7) * u;

  // --- tailplane (behind everything) ---
  ctx.fillStyle = EMBER_DARK;
  ctx.beginPath();
  ctx.moveTo(-17 * u, 15 * u);
  ctx.lineTo(-3 * u, 11.5 * u);
  ctx.lineTo(3 * u, 11.5 * u);
  ctx.lineTo(17 * u, 15 * u);
  ctx.lineTo(15.5 * u, 18.5 * u);
  ctx.lineTo(-15.5 * u, 18.5 * u);
  ctx.closePath();
  ctx.fill();

  // --- main wing: one swept shape, cream with ember tips ---
  const wingGrad = ctx.createLinearGradient(0, -8 * u, 0, 9 * u);
  wingGrad.addColorStop(0, '#fff6e0');
  wingGrad.addColorStop(0.55, CREAM);
  wingGrad.addColorStop(1, CREAM_DARK);
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-50 * u, 2.5 * u - wingBend);            // left tip, leading edge
  ctx.quadraticCurveTo(-26 * u, -6.5 * u, -7 * u, -7.5 * u);
  ctx.lineTo(7 * u, -7.5 * u);
  ctx.quadraticCurveTo(26 * u, -6.5 * u, 50 * u, 2.5 * u - wingBend);
  ctx.lineTo(48.5 * u, 7.5 * u - wingBend);           // right tip, trailing
  ctx.quadraticCurveTo(24 * u, 4.5 * u, 6 * u, 5.5 * u);
  ctx.lineTo(-6 * u, 5.5 * u);
  ctx.quadraticCurveTo(-24 * u, 4.5 * u, -48.5 * u, 7.5 * u - wingBend);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,30,0.35)';
  ctx.lineWidth = 0.35 * u;
  ctx.stroke();

  // Ember wingtips + aileron hinge lines.
  for (const s of [-1, 1]) {
    ctx.fillStyle = EMBER;
    ctx.beginPath();
    ctx.moveTo(s * 50 * u, 2.5 * u - wingBend);
    ctx.lineTo(s * 41 * u, 0.4 * u - wingBend * 0.82);
    ctx.lineTo(s * 40 * u, 6.2 * u - wingBend * 0.82);
    ctx.lineTo(s * 48.5 * u, 7.5 * u - wingBend);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,30,0.4)';
    ctx.beginPath();
    ctx.moveTo(s * 14 * u, 4.6 * u);
    ctx.quadraticCurveTo(s * 28 * u, 3.4 * u, s * 40 * u, 6.0 * u - wingBend * 0.82);
    ctx.stroke();
    // Roundel on each wing.
    ctx.fillStyle = TEAL;
    ctx.beginPath(); ctx.arc(s * 31 * u, 0.6 * u - wingBend * 0.6, 3.4 * u, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f2b33d';
    ctx.beginPath(); ctx.arc(s * 31 * u, 0.6 * u - wingBend * 0.6, 1.7 * u, 0, 6.29); ctx.fill();
  }

  // Wing struts down to the fuselage.
  ctx.strokeStyle = 'rgba(70,50,35,0.75)';
  ctx.lineWidth = 0.8 * u;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 21 * u, 1.5 * u);
    ctx.lineTo(s * 4.6 * u, 10.5 * u);
    ctx.stroke();
  }

  // --- fuselage: a teardrop from spinner to tail ---
  const fuseGrad = ctx.createLinearGradient(-7 * u, 0, 7 * u, 0);
  fuseGrad.addColorStop(0, CREAM_DARK);
  fuseGrad.addColorStop(0.38, '#fff6e0');
  fuseGrad.addColorStop(0.62, CREAM);
  fuseGrad.addColorStop(1, '#c8ab7e');
  ctx.fillStyle = fuseGrad;
  ctx.beginPath();
  ctx.moveTo(0, -21 * u);                              // spinner tip
  ctx.quadraticCurveTo(5.6 * u, -19 * u, 6.4 * u, -11 * u);
  ctx.quadraticCurveTo(7 * u, -2 * u, 5.4 * u, 7 * u);
  ctx.quadraticCurveTo(3.6 * u, 15 * u, 1.6 * u, 19.5 * u);
  ctx.lineTo(-1.6 * u, 19.5 * u);
  ctx.quadraticCurveTo(-3.6 * u, 15 * u, -5.4 * u, 7 * u);
  ctx.quadraticCurveTo(-7 * u, -2 * u, -6.4 * u, -11 * u);
  ctx.quadraticCurveTo(-5.6 * u, -19 * u, 0, -21 * u);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,30,0.4)';
  ctx.lineWidth = 0.35 * u;
  ctx.stroke();

  // Ember cheatline sweeping along the flank.
  ctx.fillStyle = EMBER;
  ctx.beginPath();
  ctx.moveTo(-6.2 * u, -8 * u);
  ctx.quadraticCurveTo(-6.6 * u, 2 * u, -3.4 * u, 13 * u);
  ctx.lineTo(-2.2 * u, 13 * u);
  ctx.quadraticCurveTo(-4.8 * u, 2 * u, -4.6 * u, -8 * u);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6.2 * u, -8 * u);
  ctx.quadraticCurveTo(6.6 * u, 2 * u, 3.4 * u, 13 * u);
  ctx.lineTo(2.2 * u, 13 * u);
  ctx.quadraticCurveTo(4.8 * u, 2 * u, 4.6 * u, -8 * u);
  ctx.closePath();
  ctx.fill();

  // --- canopy: glass bubble with a sky glint and two seat backs ---
  const glassGrad = ctx.createLinearGradient(-5 * u, -12 * u, 5 * u, 2 * u);
  glassGrad.addColorStop(0, '#dff6ff');
  glassGrad.addColorStop(0.45, GLASS);
  glassGrad.addColorStop(1, '#3d7d94');
  ctx.fillStyle = glassGrad;
  ctx.beginPath();
  ctx.moveTo(0, -13.5 * u);
  ctx.quadraticCurveTo(5.2 * u, -12 * u, 5.4 * u, -5 * u);
  ctx.quadraticCurveTo(5.2 * u, 1.5 * u, 0, 3 * u);
  ctx.quadraticCurveTo(-5.2 * u, 1.5 * u, -5.4 * u, -5 * u);
  ctx.quadraticCurveTo(-5.2 * u, -12 * u, 0, -13.5 * u);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,60,75,0.65)';
  ctx.lineWidth = 0.5 * u;
  ctx.stroke();
  // Seat backs + pilot helmets silhouetted inside.
  ctx.fillStyle = 'rgba(38,44,52,0.85)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * 2.5 * u, -2.2 * u, 1.85 * u, 0, 6.29);
    ctx.fill();
    ctx.fillRect(s * 2.5 * u - 1.9 * u, -1.2 * u, 3.8 * u, 3.4 * u);
  }
  ctx.fillStyle = '#f2b33d'; // helmets
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.arc(s * 2.5 * u, -3.1 * u, 1.35 * u, Math.PI, 0); ctx.fill();
  }
  // Canopy frame spine + glint.
  ctx.strokeStyle = 'rgba(240,250,255,0.8)';
  ctx.lineWidth = 0.45 * u;
  ctx.beginPath();
  ctx.moveTo(0, -13.2 * u);
  ctx.quadraticCurveTo(0.4 * u, -6 * u, 0, 2.6 * u);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-2.6 * u, -9.5 * u, 1.5 * u, 3.4 * u, 0.35, 0, 6.29);
  ctx.fill();

  // --- vertical fin with a sunburst flash ---
  ctx.fillStyle = EMBER;
  ctx.beginPath();
  ctx.moveTo(-0.9 * u, 9 * u);
  ctx.quadraticCurveTo(-0.9 * u, 16 * u, -3.4 * u, 20.5 * u);
  ctx.lineTo(3.4 * u, 20.5 * u);
  ctx.quadraticCurveTo(0.9 * u, 16 * u, 0.9 * u, 9 * u);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2b33d';
  ctx.beginPath();
  ctx.arc(0, 17.6 * u, 1.9 * u, 0, 6.29);
  ctx.fill();

  // --- fixed gear: two spatted wheels peeking below the wing ---
  for (const s of [-1, 1]) {
    ctx.strokeStyle = 'rgba(60,45,35,0.9)';
    ctx.lineWidth = 1.1 * u;
    ctx.beginPath();
    ctx.moveTo(s * 4.4 * u, 6 * u);
    ctx.lineTo(s * 8.6 * u, 12.5 * u);
    ctx.stroke();
    ctx.fillStyle = EMBER_DARK;
    ctx.beginPath();
    ctx.ellipse(s * 9.2 * u, 13.6 * u, 1.7 * u, 3.1 * u, s * 0.18, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = '#2c2c30';
    ctx.beginPath();
    ctx.ellipse(s * 9.2 * u, 15.2 * u, 1.25 * u, 1.7 * u, s * 0.18, 0, 6.29);
    ctx.fill();
  }

  // --- prop disc: translucent blur, two ghost blades, spinner ---
  const propR = 13.5 * u;
  const disc = ctx.createRadialGradient(0, -20.5 * u, 1 * u, 0, -20.5 * u, propR);
  disc.addColorStop(0, 'rgba(240,240,235,0.05)');
  disc.addColorStop(0.8, `rgba(235,232,225,${0.10 + throttle * 0.10})`);
  disc.addColorStop(1, 'rgba(235,232,225,0.28)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.ellipse(0, -20.5 * u, propR, propR * 0.34, 0, 0, 6.29);
  ctx.fill();
  ctx.strokeStyle = 'rgba(250,248,240,0.35)';
  ctx.lineWidth = 0.5 * u;
  ctx.beginPath();
  ctx.ellipse(0, -20.5 * u, propR, propR * 0.34, 0, 0, 6.29);
  ctx.stroke();
  const bladeA = t * (14 + throttle * 26);
  ctx.strokeStyle = 'rgba(45,40,38,0.55)';
  ctx.lineWidth = 1.5 * u;
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a = bladeA + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 2 * u, -20.5 * u + Math.sin(a) * 0.7 * u);
    ctx.lineTo(Math.cos(a) * propR * 0.96, -20.5 * u + Math.sin(a) * propR * 0.33);
    ctx.stroke();
  }
  ctx.fillStyle = EMBER;
  ctx.beginPath();
  ctx.ellipse(0, -20.5 * u, 2.1 * u, 1.5 * u, 0, 0, 6.29);
  ctx.fill();

  // --- navigation lights: port red, starboard green, tail strobe ---
  glowDot(ctx, -50 * u, 5 * u - wingBend, 1.5 * u, '#ff3b30', 0.85);
  glowDot(ctx, 50 * u, 5 * u - wingBend, 1.5 * u, '#35e065', 0.85);
  const strobe = (t % 1.4) < 0.07 ? 1 : 0.12;
  glowDot(ctx, 0, 20.6 * u, 1.3 * u, '#ffffff', strobe);
  const beacon = 0.35 + 0.65 * Math.max(0, Math.sin(t * 4.4));
  glowDot(ctx, 0, 12.5 * u, 1.2 * u, '#ff5040', beacon * 0.8);

  ctx.restore();
}

function glowDot(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, 6.29); ctx.fill();
  ctx.globalAlpha = Math.min(1, alpha + 0.25);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, 6.29); ctx.fill();
  ctx.restore();
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// Cockpit view furniture: glareshield, panel, yoke and canopy frame. The
// gauges themselves are drawn by hud.js into the panel area; this draws the
// structure they sit in, plus the nose and prop ahead of the windscreen.
export function drawCockpitFrame(ctx, w, h, roll, pitch, t, throttle) {
  const horizonShift = pitch * h * 0.16;
  ctx.save();

  // Nose cowling ahead, low in the frame.
  const noseY = h * 0.745 + horizonShift;
  const noseGrad = ctx.createLinearGradient(0, noseY - h * 0.1, 0, noseY + h * 0.16);
  noseGrad.addColorStop(0, '#fff3da');
  noseGrad.addColorStop(0.5, CREAM);
  noseGrad.addColorStop(1, CREAM_DARK);
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - w * 0.044, noseY - h * 0.115);
  ctx.quadraticCurveTo(w * 0.5, noseY - h * 0.145, w * 0.5 + w * 0.044, noseY - h * 0.115);
  ctx.quadraticCurveTo(w * 0.5 + w * 0.10, noseY + h * 0.05, w * 0.5 + w * 0.135, noseY + h * 0.17);
  ctx.lineTo(w * 0.5 - w * 0.135, noseY + h * 0.17);
  ctx.quadraticCurveTo(w * 0.5 - w * 0.10, noseY + h * 0.05, w * 0.5 - w * 0.044, noseY - h * 0.115);
  ctx.closePath();
  ctx.fill();
  // Ember stripe down the cowling.
  ctx.fillStyle = EMBER;
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - w * 0.016, noseY - h * 0.128);
  ctx.lineTo(w * 0.5 + w * 0.016, noseY - h * 0.128);
  ctx.lineTo(w * 0.5 + w * 0.03, noseY + h * 0.17);
  ctx.lineTo(w * 0.5 - w * 0.03, noseY + h * 0.17);
  ctx.closePath();
  ctx.fill();

  // Prop arc sweeping the windscreen.
  const propR = w * 0.215;
  const propY = noseY - h * 0.125;
  const disc = ctx.createRadialGradient(w / 2, propY, 10, w / 2, propY, propR);
  disc.addColorStop(0, 'rgba(240,240,235,0.02)');
  disc.addColorStop(0.85, `rgba(235,232,225,${0.03 + throttle * 0.04})`);
  disc.addColorStop(1, 'rgba(235,232,225,0.05)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.ellipse(w / 2, propY, propR, propR * 0.92, 0, 0, 6.29);
  ctx.fill();
  const bladeA = t * (16 + throttle * 30);
  ctx.strokeStyle = 'rgba(45,40,38,0.17)';
  ctx.lineWidth = Math.max(3, w * 0.006);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a = bladeA + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(w / 2 + Math.cos(a) * 14, propY + Math.sin(a) * 13);
    ctx.lineTo(w / 2 + Math.cos(a) * propR * 0.97, propY + Math.sin(a) * propR * 0.89);
    ctx.stroke();
  }

  // Instrument panel: dark teal slab with a padded glareshield lip.
  const panelY = h * 0.755;
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, h);
  panelGrad.addColorStop(0, '#274b52');
  panelGrad.addColorStop(0.12, '#17363d');
  panelGrad.addColorStop(1, '#0d242a');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, panelY + h * 0.05);
  ctx.quadraticCurveTo(w * 0.5, panelY - h * 0.045, w, panelY + h * 0.05);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  // Glareshield lip highlight.
  ctx.strokeStyle = 'rgba(255,190,120,0.5)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, panelY + h * 0.05);
  ctx.quadraticCurveTo(w * 0.5, panelY - h * 0.045, w, panelY + h * 0.05);
  ctx.stroke();
  // Rivet rows.
  ctx.fillStyle = 'rgba(220,235,240,0.35)';
  for (let i = 0; i <= 24; i++) {
    const x = (i / 24) * w;
    const y = panelY + h * 0.055 - Math.sin((i / 24) * Math.PI) * h * 0.045;
    ctx.beginPath(); ctx.arc(x, y + 8, 2, 0, 6.29); ctx.fill();
  }

  // Canopy frame pillars.
  ctx.strokeStyle = 'rgba(23,54,61,0.92)';
  ctx.lineWidth = Math.max(10, w * 0.014);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.01, h * 0.86);
  ctx.quadraticCurveTo(w * 0.045, h * 0.34, w * 0.16, -h * 0.02);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 1.01, h * 0.86);
  ctx.quadraticCurveTo(w * 0.955, h * 0.34, w * 0.84, -h * 0.02);
  ctx.stroke();
  ctx.lineWidth = Math.max(7, w * 0.009);
  ctx.beginPath();
  ctx.moveTo(w * 0.16, -h * 0.02);
  ctx.quadraticCurveTo(w * 0.5, h * 0.045, w * 0.84, -h * 0.02);
  ctx.stroke();

  // Yoke, turning with the roll, bottom centre.
  const yokeX = w * 0.5, yokeY = h * 0.965;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(roll * 0.85);
  ctx.strokeStyle = '#10181c';
  ctx.lineWidth = Math.max(7, w * 0.008);
  ctx.beginPath();
  ctx.moveTo(-w * 0.075, -h * 0.035);
  ctx.quadraticCurveTo(0, h * 0.03, w * 0.075, -h * 0.035);
  ctx.stroke();
  ctx.fillStyle = '#1b2a30';
  ctx.beginPath();
  ctx.ellipse(0, h * 0.008, w * 0.026, h * 0.03, 0, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#f2b33d';
  ctx.beginPath(); ctx.arc(0, h * 0.008, Math.max(3, w * 0.005), 0, 6.29); ctx.fill();
  ctx.restore();

  ctx.restore();
}
