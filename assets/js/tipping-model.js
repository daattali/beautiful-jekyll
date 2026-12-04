// Threshold model of a social tipping point, used by the hero animation.
// People sit on a social network. Each has a threshold. A person adopts the new
// behaviour when outside pressure plus the share of their contacts who have
// adopted reaches that threshold (Granovetter, 1978). The pressure rises with
// scroll position. Everything is computed once, so scroll position maps to one
// state: adoptAt[i] is the point (0 to 1) at which person i adopts.
(function (root) {
  "use strict";

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gauss(rand) {
    const u = Math.max(rand(), 1e-9), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function build(opts) {
    const o = Object.assign({
      seed: 7, n: 620, width: 1600, height: 900, minDist: 24, neighbours: 4,
      longLinks: 0.06, thresholdMean: 0.6, thresholdSd: 0.09,
      pressure: 0.5, peer: 0.8, steps: 400, cascadeSpan: 0.2,
      early: 0.07, earlyMean: 0.16
    }, opts);
    const rand = rng(o.seed);

    // people: given positions (a map), or dart throwing in a box
    let x = [], y = [];
    if (o.points) {
      x = Array.from(o.points.x); y = Array.from(o.points.y);
    } else {
      const cell = o.minDist, cols = Math.ceil(o.width / cell), rows = Math.ceil(o.height / cell);
      const grid = new Int32Array(cols * rows).fill(-1);
      for (let tries = 0; x.length < o.n && tries < o.n * 60; tries++) {
        const px = rand() * o.width, py = rand() * o.height;
        const gx = Math.floor(px / cell), gy = Math.floor(py / cell);
        let ok = true;
        for (let j = Math.max(0, gy - 1); ok && j <= Math.min(rows - 1, gy + 1); j++)
          for (let i = Math.max(0, gx - 1); i <= Math.min(cols - 1, gx + 1); i++) {
            const k = grid[j * cols + i];
            if (k >= 0 && (x[k] - px) ** 2 + (y[k] - py) ** 2 < o.minDist * o.minDist) { ok = false; break; }
          }
        if (!ok) continue;
        grid[gy * cols + gx] = x.length;
        x.push(px); y.push(py);
      }
    }
    const n = x.length;

    // contacts: nearest neighbours plus a few ties to anyone, anywhere
    // (family, work, online), which let a change jump between regions
    const nb = Array.from({ length: n }, () => new Set());
    for (let i = 0; i < n; i++) {
      const d = [];
      for (let j = 0; j < n; j++) if (j !== i) d.push([(x[i] - x[j]) ** 2 + (y[i] - y[j]) ** 2, j]);
      d.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < o.neighbours; k++) { nb[i].add(d[k][1]); nb[d[k][1]].add(i); }
      if (rand() < o.longLinks) {
        const j = d[o.neighbours + Math.floor(rand() * (d.length - o.neighbours))][1];
        nb[i].add(j); nb[j].add(i);
      }
    }
    const contacts = nb.map((s) => Array.from(s));
    const edges = [];
    for (let i = 0; i < n; i++) for (const j of contacts[i]) if (j > i) edges.push(i, j);

    const threshold = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // a small group of early adopters has much lower thresholds
      const mean = rand() < o.early ? o.earlyMean : o.thresholdMean;
      threshold[i] = Math.max(0.04, mean + o.thresholdSd * gauss(rand));
    }

    // raise the pressure step by step; at each step let adoption spread in rounds
    // until it stops. A round is one hop through the network, so a cascade gets
    // spread out in time and can be seen travelling outward.
    const step = new Int32Array(n).fill(-1), round = new Int32Array(n);
    const on = new Uint8Array(n);
    let maxRounds = 1;
    for (let s = 0; s <= o.steps; s++) {
      const p = o.pressure * s / o.steps;
      for (let r = 0; ; r++) {
        const fresh = [];
        for (let i = 0; i < n; i++) {
          if (on[i]) continue;
          let a = 0;
          for (const j of contacts[i]) a += on[j];
          if (p + o.peer * a / contacts[i].length >= threshold[i]) fresh.push(i);
        }
        if (!fresh.length) break;
        for (const i of fresh) { on[i] = 1; step[i] = s; round[i] = r; }
        maxRounds = Math.max(maxRounds, r + 1);
      }
    }
    // adoption time on a 0..1 scale: pressure step plus the rounds of the cascade,
    // where the longest cascade takes up `cascadeSpan` of the scale
    const unit = o.cascadeSpan * o.steps / maxRounds;
    const total = o.steps + unit * maxRounds;
    const adoptAt = new Float32Array(n);
    for (let i = 0; i < n; i++) adoptAt[i] = step[i] < 0 ? 2 : (step[i] + unit * round[i]) / total;
    const share = new Float32Array(201);
    for (let k = 0; k <= 200; k++) { let c = 0; for (let i = 0; i < n; i++) if (adoptAt[i] <= k / 200) c++; share[k] = c / n; }
    return { n, x, y, width: o.width, height: o.height, contacts, edges, adoptAt, share };
  }

  const api = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TippingModel = api;
})(this);
