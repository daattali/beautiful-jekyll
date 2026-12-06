// Hero animation: society and the tipping point, flowing into
// each other. Every dot is one person in a schematic population of the
// Netherlands (nl-data.js). The hero plays as a loop:
//   1. shows the people on the map, a few early adopters among them;
//   2. lifts them off the map onto the cusp surface, x³ − b·x − a = 0. Each
//      person sits at their own social influence b (people with more contacts
//      sit deeper) and rides the lower sheet as the pressure a rises;
//   3. lets each one jump to the upper sheet when they switch. When they switch
//      comes from the network model (tipping-model.js), so the cascade on the
//      surface is the same cascade as on the map;
//   4. returns everyone to the map, now changed.
// The people, their ties and the model are schematic, not data.
(() => {
  const D = window.NL_DATA;
  const stage = document.querySelector(".stage");
  const canvas = document.querySelector(".net-canvas");
  if (!D || !window.TippingModel || !stage || !canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
  const params = new URLSearchParams(location.search);
  const fixed = params.has("progress") ? clamp01(Number(params.get("progress")) || 0) : null;
  const still = fixed !== null || matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------------------------------------------------------------- people and the network model
  const px = [], py = [];
  for (let i = 0; i < D.people.length; i += 2) { px.push(D.people[i]); py.push(D.people[i + 1]); }
  const M = window.TippingModel.build({ points: { x: px, y: py } });
  const { n, adoptAt } = M;

  // ---------------------------------------------------------------- the cusp
  const A = 1.6, BMAX = 2.4, XS = 2.2;
  const xMax = (b) => { let x = 2; for (let k = 0; k < 30; k++) x -= (x * x * x - b * x - A) / (3 * x * x - b); return x; };
  const rootB = (a, b, x0) => { let x = x0; for (let k = 0; k < 30; k++) { const d = 3 * x * x - b; x -= (x * x * x - b * x - a) / (Math.abs(d) < 1e-3 ? 1e-3 : d); } return x; };
  const NB = 22, NS = 36;
  const V = [];
  for (let i = 0; i <= NB; i++) {
    const b = BMAX * i / NB, xm = xMax(b);
    for (let j = 0; j <= NS; j++) {
      const x = xm * (2 * j / NS - 1);
      V.push({ x, b, X: (x * x * x - b * x) / A, Y: x / XS, Z: b / BMAX * 2 - 1 });
    }
  }
  const quads = [];
  for (let i = 0; i < NB; i++) for (let j = 0; j < NS; j++) {
    const v = [V[i * (NS + 1) + j], V[(i + 1) * (NS + 1) + j], V[(i + 1) * (NS + 1) + j + 1], V[i * (NS + 1) + j + 1]];
    const xm = (v[0].x + v[1].x + v[2].x + v[3].x) / 4, bm = (v[0].b + v[1].b + v[2].b + v[3].b) / 4;
    const ux = v[2].X - v[0].X, uy = v[2].Y - v[0].Y, uz = v[2].Z - v[0].Z;
    const wx = v[3].X - v[1].X, wy = v[3].Y - v[1].Y, wz = v[3].Z - v[1].Z;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz) || 1;
    quads.push({ v, n: [nx / nl, ny / nl, nz / nl], unstable: 3 * xm * xm < bm, t: clamp01((xm / XS) * 1.6 + 0.5) });
  }

  // each person's place on the surface: influence from their number of contacts
  const deg = M.contacts.map((c) => c.length);
  const byDeg = deg.map((d, i) => [d + ((i * 2654435761) % 1000) / 1000, i]).sort((a, b) => a[0] - b[0]);
  const pb = new Float32Array(n), fold = new Float32Array(n), xLow = new Float32Array(n), xHigh = new Float32Array(n);
  byDeg.forEach(([, i], r) => { pb[i] = 0.7 + 1.65 * r / (n - 1); });
  for (let i = 0; i < n; i++) {
    fold[i] = 2 * Math.pow(pb[i] / 3, 1.5);
    xLow[i] = -Math.sqrt(pb[i] / 3);                 // where the lower sheet ends
    xHigh[i] = rootB(fold[i], pb[i], 2);             // where the jump lands
  }
  // model time m runs from 0.2 to 0.8 while the people are on the surface
  const M0 = 0.2, M1 = 0.8, JUMP = 0.025;
  const onSurface = (i, m, out) => {
    const t = adoptAt[i], b = pb[i];
    let a, x;
    if (m < t) {                                      // still on the lower sheet, moving to its edge
      const f = clamp01((m - (t - 0.5)) / 0.5);
      a = -A + (fold[i] + A) * (0.05 + 0.95 * f);
      x = f >= 0.999 ? xLow[i] : rootB(a, b, -2);
    } else if (m < t + JUMP) {                        // the jump
      const f = ease((m - t) / JUMP);
      a = fold[i]; x = xLow[i] + (xHigh[i] - xLow[i]) * f;
    } else {                                          // on the upper sheet
      const f = clamp01((m - t - JUMP) / 0.15);
      a = fold[i] + (A - fold[i]) * f * 0.95;
      x = rootB(a, b, 2);
    }
    out[0] = a / A; out[1] = x / XS; out[2] = b / BMAX * 2 - 1;
  };

  // ---------------------------------------------------------------- layout and projection
  const [bx0, by0, bx1, by1] = D.bounds;
  let W = 0, H = 0, dpr = 1, S = 1, OX = 0, OY = 0, R = 1, cx = 0, cy = 0, unit = 1, land = null, glow = null;
  let yaw = -0.75; const pitch = 0.42;
  let cyw = 1, syw = 0; const cpt = Math.cos(pitch), spt = Math.sin(pitch);
  const proj = (X, Y, Z, out) => {
    const x1 = X * cyw + Z * syw, z1 = -X * syw + Z * cyw;
    const y2 = Y * cpt - z1 * spt, z2 = Y * spt + z1 * cpt, k = 7 / (7 + z2);
    out[0] = cx + x1 * R * k; out[1] = cy - y2 * R * k; out[2] = z2;
    return out;
  };
  const layout = () => {
    const r = canvas.getBoundingClientRect();
    const d = Math.min(window.devicePixelRatio || 1, 2);
    if (r.width === W && r.height === H && d === dpr) return false;
    W = r.width; H = r.height; dpr = d;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const mw = bx1 - bx0, mh = by1 - by0;
    let top = 0, avail = H, mid = W * 0.69;
    if (W <= 900) {
      const copy = document.querySelector(".hero-copy");
      top = copy ? copy.getBoundingClientRect().bottom - r.top + 16 : H * 0.35;
      avail = Math.max(H * 0.3, H - top - 24); mid = W / 2;
      S = Math.min((W - 32) / mw, avail / mh);
      R = Math.min(W * 0.28, avail * 0.32); cy = top + avail * 0.5;
    } else {
      S = Math.min(H * 0.82 / mh, W * 0.42 / mw);
      R = Math.min(H * 0.3, W * 0.19); cy = H * 0.5;
      top = H * 0.5 - mh * S / 2; avail = mh * S;
    }
    cx = mid;
    OX = mid - (mw * S) / 2 - bx0 * S; OY = top + (avail - mh * S) / 2 - by0 * S;
    unit = Math.max(0.7, Math.min(1.25, S / 330));
    land = new Path2D();
    for (const ring of D.outline) {
      land.moveTo(OX + ring[0] * S, OY + ring[1] * S);
      for (let k = 2; k < ring.length; k += 2) land.lineTo(OX + ring[k] * S, OY + ring[k + 1] * S);
      land.closePath();
    }
    const g = document.createElement("canvas"), gr = Math.round(10 * unit * dpr);
    g.width = g.height = gr * 2;
    const gc = g.getContext("2d"), rg = gc.createRadialGradient(gr, gr, 0, gr, gr, gr);
    rg.addColorStop(0, "rgba(242,179,80,.45)"); rg.addColorStop(1, "rgba(242,179,80,0)");
    gc.fillStyle = rg; gc.fillRect(0, 0, gr * 2, gr * 2);
    glow = g;
    return true;
  };

  // ---------------------------------------------------------------- drawing
  const blue = [90, 116, 153], amber = [242, 179, 80];
  const L = (() => { const l = [-0.35, 0.8, 0.5], m = Math.hypot(...l); return l.map((v) => v / m); })();
  const P = quads.map(() => [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  const order = quads.map((_, i) => i), depth = new Float32Array(quads.length);
  const SX = new Float32Array(n), SY = new Float32Array(n), SZ = new Float32Array(n);
  const tmp = [0, 0, 0], q3 = [0, 0, 0];
  const line3 = (pts) => { ctx.beginPath(); pts.forEach(([X, Y, Z], k) => { proj(X, Y, Z, tmp); k ? ctx.lineTo(tmp[0], tmp[1]) : ctx.moveTo(tmp[0], tmp[1]); }); };
  const text = (s, x, y) => {
    const w = ctx.measureText(s).width;
    x = Math.min(W - w - 12, Math.max(12, x - w / 2));
    ctx.strokeText(s, x, y); ctx.fillText(s, x, y);
  };
  const pidx = Array.from({ length: n }, (_, i) => i);

  // what the reader is told while it plays; [from p, to p, words]
  const STORY = [
    [0.00, 0.30, "A few people start eating less meat."],
    [0.30, 0.53, "Pressure builds, but norms hold."],
    [0.53, 0.72, "Then the norm tips, from friend to friend."],
    [0.72, 1.01, "A new normal. Going back takes a far bigger push."],
  ];
  const wrap = (str, maxW) => {
    const out = []; let line = "";
    for (const word of str.split(" ")) {
      const t = line ? line + " " + word : word;
      if (line && ctx.measureText(t).width > maxW) { out.push(line); line = word; } else line = t;
    }
    if (line) out.push(line);
    return out;
  };

  // the story's phases
  const phase = (p) => {
    const into = ease((p - 0.08) / 0.24);            // map → surface
    const back = ease((p - 0.8) / 0.16);             // surface → map
    const m = M0 + (M1 - M0) * clamp01((p - 0.3) / 0.48);
    return { into, back, view: into * (1 - back), m };
  };

  // reset: 0 normally; 0 → 1 at the end of the loop, when the map turns back
  // to how it started, so the next round can begin
  const draw = (p, reset = 0, openingAlpha = 1) => {
    const ph = phase(p), { into, back, view } = ph;
    const m = ph.m + (M0 - ph.m) * reset;
    cyw = Math.cos(yaw); syw = Math.sin(yaw);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = "round"; ctx.lineCap = "round";

    // the map fades as the people leave it, and comes back with them
    if (view < 0.999) {
      ctx.globalAlpha = 1 - view;
      ctx.fillStyle = "rgba(77,104,144,.13)"; ctx.fill(land);
      ctx.lineWidth = 1; ctx.strokeStyle = "rgba(185,200,217,.28)"; ctx.stroke(land);
      ctx.globalAlpha = 1;
    }

    // the surface fades in under the people
    if (view > 0.001) {
      ctx.globalAlpha = view;
      const floor = -1.12;
      ctx.lineWidth = 1; ctx.strokeStyle = "rgba(185,200,217,.22)";
      line3([[-1, floor, -1], [1, floor, -1], [1, floor, 1], [-1, floor, 1], [-1, floor, -1]]); ctx.stroke();
      const cusp = [];
      for (let k = 0; k <= 40; k++) { const b = BMAX * k / 40; cusp.push([2 * Math.pow(b / 3, 1.5) / A, floor, b / BMAX * 2 - 1]); }
      const both = cusp.map(([X, Y, Z]) => [-X, Y, Z]).reverse().concat(cusp);
      ctx.fillStyle = "rgba(242,179,80,.07)"; line3(both); ctx.fill();
      ctx.strokeStyle = "rgba(242,179,80,.4)"; line3(both); ctx.stroke();

      for (let q = 0; q < quads.length; q++) {
        const v = quads[q].v, pp = P[q];
        let z = 0;
        for (let c = 0; c < 4; c++) { proj(v[c].X, v[c].Y, v[c].Z, pp[c]); z += pp[c][2]; }
        depth[q] = z;
      }
      order.sort((i, j) => depth[j] - depth[i]);
      const lx = L[0] * cyw - L[2] * syw, lz = L[0] * syw + L[2] * cyw;
      ctx.lineWidth = 0.5;
      for (const q of order) {
        const Q = quads[q], pp = P[q];
        const shade = 0.4 + 0.6 * Math.abs(Q.n[0] * lx + Q.n[1] * L[1] + Q.n[2] * lz);
        const c = blue.map((b, k) => Math.round((b + (amber[k] - b) * Q.t) * shade * 0.8));
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${Q.unstable ? 0.22 : 0.55})`;
        ctx.strokeStyle = "rgba(10,22,38,.3)";
        ctx.beginPath();
        ctx.moveTo(pp[0][0], pp[0][1]); ctx.lineTo(pp[1][0], pp[1][1]); ctx.lineTo(pp[2][0], pp[2][1]); ctx.lineTo(pp[3][0], pp[3][1]);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255,226,170,.6)"; ctx.lineWidth = 1.2;
      for (const s of [1, -1]) {
        const f = [];
        for (let k = 1; k <= 40; k++) { const b = BMAX * k / 40, x = s * Math.sqrt(b / 3); f.push([(x * x * x - b * x) / A, x / XS, b / BMAX * 2 - 1]); }
        line3(f); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // the people: on the map, on the surface, or on their way between them.
    // Each leaves and returns at a slightly different moment, west to east.
    for (let i = 0; i < n; i++) {
      const mx = OX + px[i] * S, my = OY + py[i] * S;
      const lag = (px[i] - bx0) / (bx1 - bx0) * 0.35;
      const w = clamp01((into - lag) / (1 - 0.35)) * (1 - clamp01((back - lag) / (1 - 0.35)));
      const e = ease(w);
      if (e <= 0) { SX[i] = mx; SY[i] = my; SZ[i] = 0; continue; }
      onSurface(i, m, q3);
      proj(q3[0], q3[1], q3[2], tmp);
      // a small lift on the way, so the flow reads as movement through space
      const arc = Math.sin(Math.PI * e) * 40 * unit;
      SX[i] = mx + (tmp[0] - mx) * e; SY[i] = my + (tmp[1] - my) * e - arc; SZ[i] = tmp[2] * e;
    }
    pidx.sort((i, j) => SZ[j] - SZ[i]);

    const gs = glow.width / dpr;
    for (const i of pidx) if (adoptAt[i] <= m) ctx.drawImage(glow, SX[i] - gs / 2, SY[i] - gs / 2, gs, gs);
    const r0 = 1.9 * unit, r1 = 2.5 * unit;
    ctx.fillStyle = "#7d95b8";
    ctx.beginPath();
    for (const i of pidx) if (adoptAt[i] > m) { ctx.moveTo(SX[i] + r0, SY[i]); ctx.arc(SX[i], SY[i], r0, 0, Math.PI * 2); }
    ctx.fill();
    ctx.fillStyle = "#f2b350";
    ctx.beginPath();
    for (const i of pidx) if (adoptAt[i] <= m) { ctx.moveTo(SX[i] + r1, SY[i]); ctx.arc(SX[i], SY[i], r1, 0, Math.PI * 2); }
    ctx.fill();
    ctx.lineWidth = 1.1;
    for (const i of pidx) {
      const age = m - adoptAt[i];
      if (age < 0 || age > 0.03) continue;
      ctx.strokeStyle = `rgba(255,213,138,${(0.9 * (1 - age / 0.03)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(SX[i], SY[i], (3 + 10 * age / 0.03) * unit, 0, Math.PI * 2); ctx.stroke();
    }

    // words: what we are looking at, and the axes while the surface shows
    const fs = Math.round(Math.min(24, Math.max(15, R * 0.075)));
    ctx.textBaseline = "middle"; ctx.lineWidth = Math.round(fs / 3); ctx.strokeStyle = "rgba(10,22,38,.9)";
    if (view > 0.05) {
      ctx.globalAlpha = view;
      ctx.font = `500 ${fs}px Archivo, "Helvetica Neue", Arial, sans-serif`;
      axis([-1, -1.12, 1.16], [1, -1.12, 1.16], "pressure", fs);
      axis([-1.16, -1.12, -1], [-1.16, -1.12, 1], "social influence", fs);
      ctx.globalAlpha = 1;
    }
    // the story, one fragment at a time
    let frag, alpha;
    if (reset > 0) {                                  // fade out the last line; leave the map clear for the next round
      frag = STORY[STORY.length - 1];
      alpha = Math.max(0, 1 - reset * 2);
    } else {
      frag = STORY.find(([a, b]) => p >= a && p < b) || STORY[STORY.length - 1];
      const f = (p - frag[0]) / (frag[1] - frag[0]);
      alpha = (frag === STORY[0] ? openingAlpha : ease(f / 0.2)) * ease((1 - f) / 0.2);
    }
    if (alpha > 0.01) {
      const big = Math.round(Math.min(36, Math.max(21, R * 0.11)));
      ctx.font = `300 ${big}px Newsreader, "Iowan Old Style", Georgia, serif`;
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#f4f1ea";
      ctx.shadowColor = "rgba(10,22,38,.95)"; ctx.shadowBlur = 14;
      const narrow = W <= 900;
      const maxW = narrow ? W - 48 : Math.min(W * 0.4, R * 2.6);
      const lines = wrap(frag[2], maxW);
      const lh = big * 1.18;
      const x0 = narrow ? W / 2 : cx - R * 1.35;
      const y0 = (narrow ? cy - R * 1.3 - (lines.length - 1) * lh : H * 0.1 + big) + (1 - alpha) * 8;
      ctx.globalAlpha = alpha;
      ctx.textAlign = narrow ? "center" : "left";
      lines.forEach((line, k) => ctx.fillText(line, x0, y0 + k * lh));
      ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
    }
  };

  // an arrow along an edge of the floor, pointing the way the quantity grows,
  // with its name beside it on the outside of the floor
  const axis = (from, to, name, fs) => {
    const a = proj(from[0], from[1], from[2], [0, 0, 0]), b = proj(to[0], to[1], to[2], [0, 0, 0]);
    const o = proj(0, from[1], 0, [0, 0, 0]);
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    ctx.strokeStyle = "#e1e8f0"; ctx.fillStyle = "#e1e8f0"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0] - dx * 6, b[1] - dy * 6); ctx.stroke();
    const h = 10;
    ctx.beginPath();
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[0] - dx * h - dy * h * 0.5, b[1] - dy * h + dx * h * 0.5);
    ctx.lineTo(b[0] - dx * h + dy * h * 0.5, b[1] - dy * h - dx * h * 0.5);
    ctx.closePath(); ctx.fill();
    // the name sits beside the middle of the arrow, away from the floor
    let nx = -dy, ny = dx;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (nx * (mx - o[0]) + ny * (my - o[1]) < 0) { nx = -nx; ny = -ny; }
    const w = ctx.measureText(name).width;
    // move the label out along the normal until its box clears the arrow
    const off = Math.abs(nx) * w / 2 + Math.abs(ny) * fs / 2 + 10;
    const tx = mx + nx * off, ty = my + ny * off;
    ctx.lineWidth = Math.round(fs / 3); ctx.strokeStyle = "rgba(10,22,38,.9)"; ctx.fillStyle = "#e1e8f0";
    text(name, tx, ty);
  };

  // ---------------------------------------------------------------- motion
  // The story plays by itself as a loop; the page scrolls normally.
  // [seconds, p at the end of the step]; p as in phase() above
  const STEPS = [[3, 0.05], [4, 0.3], [11, 0.8], [3.5, 0.97], [3.5, 0.97]];
  const RESET = 1.6;                                   // seconds to turn the map back
  const CYCLE = STEPS.reduce((t, s) => t + s[0], 0) + RESET;
  const OPENING_DELAY = 0.75, OPENING_FADE = 0.5;         // seconds before and during the first caption fade-in
  const at = (t) => {
    let p = 0.05;
    for (const [d, to] of STEPS) {
      if (t < d) return { p: p + (to - p) * ease(t / d), reset: 0 };
      t -= d; p = to;
    }
    return { p, reset: ease(t / RESET) };
  };
  let clock = 0, last = 0, visible = true, raf = 0;
  const loop = (now) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    clock += dt;
    yaw += dt * 0.12;
    const t = clock % CYCLE;
    const s = at(t);
    draw(s.p, s.reset, ease((t - OPENING_DELAY) / OPENING_FADE));
    if (visible) raf = requestAnimationFrame(loop); else last = 0;
  };

  layout();
  if (still) {
    draw(fixed !== null ? fixed : 0.55);
  } else {
    // only animate while the hero is on screen; the clock pauses otherwise
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(loop);
    }).observe(stage);
    raf = requestAnimationFrame(loop);
  }
  const redraw = () => { if (still) draw(fixed !== null ? fixed : 0.55); };
  if (document.fonts) document.fonts.ready.then(() => { W = 0; layout(); redraw(); });
  window.addEventListener("resize", () => { if (layout()) redraw(); });
})();
