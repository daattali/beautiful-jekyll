/* Home page research story: a scroll-driven, illustrative simulation.
   A tissue grows from one cell; short tandem repeat (STR) mutations arise and
   spread as it ages; sequencing turns it into a read histogram; prancSTR's
   mixture model finds the mosaic allele; single cells rebuild the lineage. */
(function () {
  'use strict';
  var story = document.querySelector('.story');
  if (!story) return;
  var frame = story.querySelector('.story-frame');
  var canvas = frame.querySelector('canvas');
  var ctx = canvas.getContext('2d');
  var ageEl = frame.querySelector('.story-age');
  var hudEl = frame.querySelector('.story-hud');
  var steps = Array.prototype.slice.call(story.querySelectorAll('.step'));
  var tabs = Array.prototype.slice.call(story.querySelectorAll('.story-tabs button'));

  var C = { base: '#4A4766', gain: '#F5B52E', loss: '#7C7CFF', text: 'rgba(255,255,255,.82)', dim: 'rgba(255,255,255,.45)', grid: 'rgba(255,255,255,.08)' };
  var DEPTH = 9, LEAVES = 512, COLS = 32, ROWS = 16, DEV_END = 0.35;

  // ---- Leaves laid out on two 16x16 Hilbert curves, so every subtree is a compact patch ----
  function hilbert(n, d) {
    var x = 0, y = 0, t = d, s, rx, ry, tmp;
    for (s = 1; s < n; s *= 2) {
      rx = 1 & (t >> 1); ry = 1 & (t ^ rx);
      if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } tmp = x; x = y; y = tmp; }
      x += s * rx; y += s * ry; t >>= 2;
    }
    return [x, y];
  }
  var pos = [];
  for (var L = 0; L < LEAVES; L++) { var h = hilbert(16, L % 256); pos.push([h[0] + (L >= 256 ? 16 : 0), h[1]]); }
  var box = {};                                    // node id (heap order) -> bounding box of its leaves
  for (var n = 2 * LEAVES - 1; n >= 1; n--) {
    if (n >= LEAVES) { var p = pos[n - LEAVES]; box[n] = [p[0], p[1], p[0], p[1]]; }
    else { var a = box[2 * n], b = box[2 * n + 1]; box[n] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; }
  }
  function depthOf(node) { return Math.floor(Math.log2(node)); }
  function ancestor(node, depth) { while (depthOf(node) > depth) node = node >> 1; return node; }
  function devTime(d) { return 0.02 + (d / DEPTH) * (DEV_END - 0.02); }

  // ---- Mutation events (fixed, so the story is the same for every visitor) ----
  // Developmental: happen when the tissue reaches that division; inherited by the whole patch.
  var events = [
    { node: 18, delta: 1 },        // depth 4: an early patch (6% of cells), shared by two sampled cells
    { node: 42, delta: -1 },       // depth 5
    { node: 200, delta: 1 },       // depth 7
    { node: 422, delta: 1 }        // depth 8
  ].map(function (e) { e.t0 = devTime(depthOf(e.node)); e.dev = true; return e; });
  // Adult: start in one cell and expand with age (clonal expansion).
  var sampled = []; for (var k = 0; k < 16; k++) sampled.push(LEAVES + 8 + 16 * k);   // one cell from each of 16 patches in one half
  [[sampled[2], 0.40, 11, 6, 1], [sampled[9], 0.46, 9, 6, 1], [LEAVES + 300, 0.52, 10, 6, -1], [sampled[13], 0.58, 12, 7, 1],
   [LEAVES + 380, 0.64, 9, 6, 1], [LEAVES + 455, 0.70, 14, 7, -1], [LEAVES + 190, 0.76, 13, 7, 1], [LEAVES + 500, 0.84, 16, 7, 1]
  ].forEach(function (a) { events.push({ leaf: a[0], t0: a[1], rate: a[2], minDepth: a[3], delta: a[4], dev: false }); });
  function activeNode(e, t) {
    if (t < e.t0) return 0;
    if (e.dev) return e.node;
    var d = Math.max(e.minDepth, DEPTH - Math.floor((t - e.t0) * e.rate));
    return ancestor(e.leaf, d);
  }
  function covers(node, leafNode) { var d = depthOf(node); return ancestor(leafNode, d) === node; }
  function stateOf(leafNode, t) {
    var s = 0;
    for (var i = 0; i < events.length; i++) { var nd = activeNode(events[i], t); if (nd && covers(nd, leafNode)) s += events[i].delta; }
    return s;
  }
  function colorOf(s) { return s > 0 ? C.gain : s < 0 ? C.loss : C.base; }

  // ---- Canvas ----
  var W = 0, H = 0, dpr = 1;
  function resize() {
    var r = frame.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function rr(x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    r = Math.max(0, Math.min(r, w / 2, h / 2)); ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
    ctx.fill();
  }
  function layout() {                              // tissue area inside the frame
    var top = 64, bottom = 52, side = 18;
    var cell = Math.min((W - 2 * side) / COLS, (H - top - bottom) / ROWS);
    var gw = cell * COLS, gh = cell * ROWS;
    return { x: (W - gw) / 2, y: top + (H - top - bottom - gh) / 2, cell: cell };
  }
  function drawTissue(t, alpha) {
    var g = layout(), gap = Math.max(1, g.cell * 0.14);
    var D = t >= DEV_END ? DEPTH : Math.max(0, Math.min(DEPTH, Math.floor((t - 0.02) / (DEV_END - 0.02) * DEPTH)));
    ctx.globalAlpha = alpha;
    if (t < 0.02) {                                // the zygote
      ctx.fillStyle = C.base; var R = Math.min(g.cell * 3.2, 46);
      ctx.beginPath(); ctx.arc(W / 2, g.y + g.cell * ROWS / 2, R, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(W / 2, g.y + g.cell * ROWS / 2, R * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; return { mosaic: 0, cells: 1 };
    }
    var first = 1 << D, last = (1 << (D + 1)) - 1, mosaic = 0;
    for (var nd = first; nd <= last; nd++) {
      var b = box[nd], leafNode = nd; while (leafNode < LEAVES) leafNode = leafNode * 2;
      var s = stateOf(leafNode, t);
      if (D === DEPTH && s !== 0) mosaic++;
      ctx.fillStyle = colorOf(s);
      rr(g.x + b[0] * g.cell + gap / 2, g.y + b[1] * g.cell + gap / 2, (b[2] - b[0] + 1) * g.cell - gap, (b[3] - b[1] + 1) * g.cell - gap, D < 4 ? g.cell * 0.9 : g.cell * 0.22);
    }
    ctx.globalAlpha = 1;
    return { mosaic: mosaic / LEAVES, cells: 1 << D };
  }

  // Reads: a homozygous CAG×12 locus, 60 reads, polymerase stutter of ±1 unit.
  var LENGTHS = [10, 11, 12, 13, 14, 15], GERM = 12, READS = 60, ST_DOWN = 0.08, ST_UP = 0.03;
  function fractions() {                           // share of cells at each allele length, at age 80
    var f = {}; LENGTHS.forEach(function (l) { f[l] = 0; });
    for (var i = 0; i < LEAVES; i++) { var s = stateOf(LEAVES + i, 1); var l = Math.max(10, Math.min(15, GERM + Math.max(-1, Math.min(1, s)))); f[l] += 1 / LEAVES; }
    return f;
  }
  function expectedReads(f) {
    var e = {}; LENGTHS.forEach(function (l) { e[l] = 0; });
    LENGTHS.forEach(function (a) { if (!f[a]) return; e[a] += READS * f[a] * (1 - ST_DOWN - ST_UP); if (e[a - 1] !== undefined) e[a - 1] += READS * f[a] * ST_DOWN; if (e[a + 1] !== undefined) e[a + 1] += READS * f[a] * ST_UP; });
    return e;
  }
  var FR = fractions(), OBS = expectedReads(FR);
  var H0 = expectedReads((function () { var f = {}; LENGTHS.forEach(function (l) { f[l] = l === GERM ? 1 : 0; }); return f; })());
  var MOS_ALLELE = FR[13] >= FR[11] ? 13 : 11, MOS_F = FR[MOS_ALLELE];
  var H1 = expectedReads((function () { var f = {}; LENGTHS.forEach(function (l) { f[l] = 0; }); f[GERM] = 1 - MOS_F; f[MOS_ALLELE] = MOS_F; return f; })());

  function drawHistogram(p, fit) {
    var left = 56, right = 24, top = 128, bottom = 58;
    var w = W - left - right, h = H - top - bottom, maxY = 60;
    var bw = w / LENGTHS.length;
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.fillStyle = C.dim; ctx.font = '11px Inter, system-ui, sans-serif'; ctx.textAlign = 'right';
    [0, 30, 60].forEach(function (v) { var y = top + h - v / maxY * h; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + w, y); ctx.stroke(); ctx.fillText(String(v), left - 8, y + 4); });
    ctx.save(); ctx.translate(16, top + h / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('reads', 0, 0); ctx.restore();
    ctx.textAlign = 'center';
    LENGTHS.forEach(function (l, i) {
      var v = OBS[l] * Math.min(1, p * 1.15), bh = Math.min(v, maxY) / maxY * h, x = left + i * bw + bw * 0.2;
      ctx.fillStyle = l === GERM ? '#8B8BA8' : (l === MOS_ALLELE && fit ? C.gain : 'rgba(255,255,255,.28)');
      if (!fit && l === MOS_ALLELE && p > 0.6) ctx.fillStyle = C.gain;
      rr(x, top + h - bh, bw * 0.6, bh, 4);
      if (l === GERM && OBS[l] > maxY) { ctx.fillStyle = C.dim; ctx.fillText('↑ ' + Math.round(OBS[l]), x + bw * 0.3, top - 6); }
      ctx.fillStyle = C.text; ctx.fillText('×' + l, x + bw * 0.3, top + h + 18);
    });
    ctx.fillStyle = C.dim; ctx.fillText('CAG repeat units per read', left + w / 2, top + h + 38);
    if (!fit) return;
    function curve(model, style, width, dash) {
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
      LENGTHS.forEach(function (l, i) { var x = left + i * bw + bw / 2, y = top + h - Math.min(model[l], maxY) / maxY * h; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke(); ctx.setLineDash([]);
      LENGTHS.forEach(function (l, i) { var x = left + i * bw + bw / 2, y = top + h - Math.min(model[l], maxY) / maxY * h; ctx.fillStyle = style; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); });
    }
    curve(H0, 'rgba(255,255,255,.55)', 1.5, [5, 5]);
    if (p > 0.35) curve(H1, C.gain, 2.5, []);
    ctx.textAlign = 'left'; ctx.font = '12px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('- -  germline + stutter only', 18, 92);
    if (p > 0.35) { ctx.fillStyle = C.gain; ctx.fillText('——  + mosaic allele ×' + MOS_ALLELE + ' at fraction f', 18, 110); }
  }

  // Lineage tree for 16 single cells (one per depth-4 patch).
  function drawTree(p) {
    var left = 28, right = 28, top = 86, bottom = 92;
    var w = W - left - right, h = H - top - bottom, levels = 5;
    var leafX = function (i) { return left + (i + 0.5) * w / 16; };
    function nodeX(node, d) {                      // tree node at tree depth d (0..4) over 16 sampled leaves
      var span = 16 >> d, idx = node - (1 << d); return left + (idx * span + span / 2) * w / 16;
    }
    function full(node, d) { return (1 << (d + 1)) + (node - (1 << d)); }   // tree node -> tissue node (root = node 2)
    var yOf = function (d) { return top + d / levels * h; };
    var reveal = Math.min(levels + 1, p * (levels + 1.6) * 1.9);   // fully drawn by mid-step
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (var d = 0; d < 4; d++) {
      for (var nd = 1 << d; nd < 1 << (d + 1); nd++) {
        if (reveal < d + 1) continue;
        var x = nodeX(nd, d), y = yOf(d);
        [2 * nd, 2 * nd + 1].forEach(function (c) {
          var cx = nodeX(c, d + 1), cy = yOf(d + 1);
          ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx, y); ctx.lineTo(cx, cy); ctx.stroke();
          events.forEach(function (e) {            // developmental mutation on this branch
            if (e.dev && e.node === full(c, d + 1)) mark(cx, (y + cy) / 2, e.delta);
          });
        });
      }
    }
    for (var i = 0; i < 16; i++) {
      if (reveal < 5) break;
      var leaf = sampled[i], x4 = leafX(i), y4 = yOf(4), y5 = yOf(5);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(x4, y4); ctx.lineTo(x4, y5 - 12); ctx.stroke();
      events.forEach(function (e) {                // later mutations on the terminal branch
        var nd2 = activeNode(e, 1); if (!nd2 || depthOf(nd2) <= 5 || !covers(nd2, leaf)) return;
        mark(x4, y4 + (y5 - y4) * (e.dev ? 0.35 : 0.65), e.delta);
      });
      if (reveal >= 5.4) {
        ctx.fillStyle = colorOf(stateOf(leaf, 1)); var s = Math.min(18, w / 16 * 0.6); rr(x4 - s / 2, y5 - 10, s, s, 4);
      }
    }
    if (reveal >= 1) { ctx.fillStyle = C.base; ctx.beginPath(); ctx.arc(nodeX(1, 0), yOf(0), 7, 0, Math.PI * 2); ctx.fill(); }
    function mark(x, y, delta) { ctx.fillStyle = delta > 0 ? C.gain : C.loss; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#14121A'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 2; }
    ctx.fillStyle = C.dim; ctx.font = '11px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('16 single cells, each read on its own', left + w / 2, yOf(5) + 26);
  }

  // ---- Scroll state ----
  var state = { step: 0, p: 0 };
  function probeY() { return window.innerWidth <= 860 ? window.innerHeight * 0.72 : window.innerHeight * 0.5; }
  function readScroll() {
    var y = probeY(), active = 0, prog = 0;
    for (var i = 0; i < steps.length; i++) {
      var r = steps[i].getBoundingClientRect();
      if (r.top <= y) { active = i; prog = Math.max(0, Math.min(1, (y - r.top) / Math.max(1, r.height))); }
    }
    if (steps.length && steps[0].getBoundingClientRect().top > y) { active = 0; prog = 0; }
    state.step = active; state.p = prog;
    steps.forEach(function (s, i) { s.classList.toggle('on', i === active); });
    var chapter = steps[active].closest('.chap').getAttribute('data-k');
    tabs.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-k') === chapter ? 'true' : 'false'); });
  }
  function ease(x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
  function render() {
    if (W < 40 || H < 40) return;                   // hidden or not laid out yet
    ctx.clearRect(0, 0, W, H);
    var mode = steps[state.step].getAttribute('data-mode'), p = state.p, age = '', hud = '';
    if (mode === 'zygote' || mode === 'grow' || mode === 'age') {
      var t = mode === 'zygote' ? 0 : mode === 'grow' ? 0.02 + ease(p) * (DEV_END - 0.02) : DEV_END + ease(p) * (1 - DEV_END);
      var r = drawTissue(t, 1);
      if (t < 0.02) { age = '<b>Day 0</b><span>One cell</span>'; hud = 'Repeat<b>CAG ×12</b>'; }
      else if (t < DEV_END) { age = '<b>Development</b><span>' + r.cells.toLocaleString() + (r.cells === 1 ? ' cell' : ' cells') + '</span>'; hud = 'Divisions<b>' + Math.round(Math.log2(r.cells)) + '</b>'; }
      else { age = '<b>Age</b><span>' + Math.round((t - DEV_END) / (1 - DEV_END) * 80) + ' years</span>'; hud = 'Mosaic cells<b>' + Math.round(r.mosaic * 100) + '%</b>'; }
    } else if (mode === 'reads' || mode === 'fit') {
      drawHistogram(mode === 'reads' ? p : 1, mode === 'fit');
      age = '<b>One sample</b><span>' + (mode === 'reads' ? 'Sequencing reads' : 'prancSTR fit') + '</span>';
      hud = mode === 'fit' ? 'Estimated f<b>' + Math.round(MOS_F * 100) + '%</b>' : 'Reads<b>' + Math.round(READS * Math.min(1, p * 1.15)) + '</b>';
    } else if (mode === 'tree') {
      drawTree(p); age = '<b>Single cells</b><span>Lineage</span>'; hud = 'Cells<b>16</b>';
    }
    ageEl.innerHTML = age; hudEl.innerHTML = hud; frame.setAttribute('data-mode', mode);
  }
  var queued = false;
  function update() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; readScroll(); render(); }); }
  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      var chap = story.querySelector('.chap[data-k="' + b.getAttribute('data-k') + '"] .step');
      if (chap) chap.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  });
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', function () { resize(); update(); });
  document.addEventListener('themechange', update);
  resize(); readScroll(); render();
})();
