/* Home page research story: a scroll-driven walkthrough.
   01  A tissue grows from one cell; short tandem repeat (STR) mutations arise and
       spread as it ages; sequencing turns it into a read histogram; prancSTR's
       mixture model finds the mosaic allele.            (illustrative simulation)
   02  Single cells rebuild the lineage.                 (illustrative)
   03  Which reference genome to genotype repeats against: GRCh38, T2T-CHM13 or
       the HPRC pangenome. Unpublished: chromosomes and values are shown as XX,
       and everything drawn uses mock values. */
(function () {
  'use strict';
  var story = document.querySelector('.story');
  if (!story) return;
  var frame = story.querySelector('.story-frame');
  var canvas = frame.querySelector('canvas');
  var ctx = canvas.getContext('2d');
  var ageEl = frame.querySelector('.story-age');
  var hudEl = frame.querySelector('.story-hud');
  var legendEl = frame.querySelector('.story-legend');
  var steps = Array.prototype.slice.call(story.querySelectorAll('.step'));
  var tabs = Array.prototype.slice.call(story.querySelectorAll('.story-tabs button'));
  var FONT = 'Inter, system-ui, sans-serif';

  var C = { base: '#3E3B5C', text: 'rgba(255,255,255,.82)', dim: 'rgba(255,255,255,.45)', grid: 'rgba(255,255,255,.08)', gain: '#F5B52E', loss: '#7C7CFF' };
  var WARM = ['#F5B52E', '#FF8A5B', '#FF6FA8', '#FFD166'];   // clones that gained a unit
  var COOL = ['#7C7CFF', '#4FC3F7', '#2EC4B6'];              // clones that lost a unit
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
  for (var L = 0; L < LEAVES; L++) { var hp = hilbert(16, L % 256); pos.push([hp[0] + (L >= 256 ? 16 : 0), hp[1]]); }
  var box = {};                                    // node id (heap order) -> bounding box of its leaves
  for (var n = 2 * LEAVES - 1; n >= 1; n--) {
    if (n >= LEAVES) { var lp = pos[n - LEAVES]; box[n] = [lp[0], lp[1], lp[0], lp[1]]; }
    else { var ba = box[2 * n], bb = box[2 * n + 1]; box[n] = [Math.min(ba[0], bb[0]), Math.min(ba[1], bb[1]), Math.max(ba[2], bb[2]), Math.max(ba[3], bb[3])]; }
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
  var wi = 0, ci = 0;                              // each clone gets its own colour: warm if it gained, cool if it lost
  events.forEach(function (e) { e.color = e.delta > 0 ? WARM[wi++ % WARM.length] : COOL[ci++ % COOL.length]; });

  function activeNode(e, t) {
    if (t < e.t0) return 0;
    if (e.dev) return e.node;
    var d = Math.max(e.minDepth, DEPTH - Math.floor((t - e.t0) * e.rate));
    return ancestor(e.leaf, d);
  }
  function covers(node, leafNode) { return ancestor(leafNode, depthOf(node)) === node; }
  function cellAt(leafNode, t) {                   // {s: net change in units, color}
    var s = 0, last = null;
    for (var i = 0; i < events.length; i++) {
      var nd = activeNode(events[i], t);
      if (nd && covers(nd, leafNode)) { s += events[i].delta; if (!last || events[i].t0 >= last.t0) last = events[i]; }
    }
    return { s: s, color: s === 0 ? C.base : last.color };
  }
  function stateOf(leafNode, t) { return cellAt(leafNode, t).s; }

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
  function dot(x, y, r) { if (r > 0) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); } }
  function lerp(a, b, f) { return a + (b - a) * f; }
  function ease(x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
  function layout() {                              // tissue area inside the frame
    var top = 70, bottom = 56, side = 18;
    var cell = Math.min((W - 2 * side) / COLS, (H - top - bottom) / ROWS);
    var gw = cell * COLS, gh = cell * ROWS;
    return { x: (W - gw) / 2, y: top + (H - top - bottom - gh) / 2, cell: cell };
  }
  function rectOf(g, node, gap) {
    var b = box[node];
    return [g.x + b[0] * g.cell + gap / 2, g.y + b[1] * g.cell + gap / 2, (b[2] - b[0] + 1) * g.cell - gap, (b[3] - b[1] + 1) * g.cell - gap];
  }
  function drawCell(r, color, round, glow) {       // a cell: rounded body, soft glow if mutated, and a nucleus
    ctx.fillStyle = color;
    if (glow) { ctx.shadowColor = color; ctx.shadowBlur = Math.min(10, r[2] * 0.6); }
    rr(r[0], r[1], r[2], r[3], round);
    ctx.shadowBlur = 0;
    ctx.fillStyle = glow ? 'rgba(255,255,255,.38)' : 'rgba(255,255,255,.09)';
    dot(r[0] + r[2] / 2, r[1] + r[3] / 2, Math.min(r[2], r[3]) * 0.2);
  }
  function drawZygote(g) {
    var cx = W / 2, cy = g.y + g.cell * ROWS / 2 - 10, R = Math.min(g.cell * 3.4, 52);
    ctx.fillStyle = '#4A4670'; ctx.shadowColor = '#7C7CFF'; ctx.shadowBlur = 24; dot(cx, cy, R); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,.14)'; dot(cx, cy, R * 0.42);
    var bead = Math.min(22, (W - 60) / 13), sx = cx - bead * 6;     // the repeat itself, CAG x12
    for (var i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#8E8AC8' : '#B3B0E6'; rr(sx + i * bead, cy + R + 26, bead - 3, 12, 4); }
    ctx.fillStyle = C.dim; ctx.font = '11px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText('C A G  repeated 12 times', cx, cy + R + 56);
  }
  function drawTissue(t) {
    var g = layout(), gap = Math.max(1.5, g.cell * 0.16);
    if (t < 0.02) { drawZygote(g); return { mosaic: 0, cells: 1 }; }
    var df = Math.min(DEPTH, (t - 0.02) / (DEV_END - 0.02) * DEPTH);
    var D = Math.min(DEPTH, Math.floor(df)), frac = D < DEPTH ? ease(df - D) : 0, mosaic = 0;
    var round = function (d) { return d < 5 ? g.cell * 0.9 : g.cell * 0.32; };
    for (var nd = 1 << D; nd < 1 << (D + 1); nd++) {
      var leaf = nd; while (leaf < LEAVES) leaf *= 2;
      if (D < DEPTH && frac > 0.02) {              // dividing: two daughters slide apart from the parent's footprint
        var pr = rectOf(g, nd, gap);
        [2 * nd, 2 * nd + 1].forEach(function (c) {
          var cr = rectOf(g, c, gap), l2 = c; while (l2 < LEAVES) l2 *= 2;
          var r = [lerp(pr[0], cr[0], frac), lerp(pr[1], cr[1], frac), lerp(pr[2], cr[2], frac), lerp(pr[3], cr[3], frac)];
          var st = cellAt(l2, t); drawCell(r, st.color, round(D + 1), st.s !== 0);
        });
      } else {
        var st = cellAt(leaf, t);
        if (D === DEPTH && st.s !== 0) mosaic++;
        drawCell(rectOf(g, nd, gap), st.color, round(D), st.s !== 0);
      }
    }
    events.forEach(function (e) {                  // a soft ring when a new mutation appears
      var age = t - e.t0; if (age < 0 || age > 0.045) return;
      var node = activeNode(e, t), r = rectOf(g, node, 0), f = age / 0.045;
      ctx.strokeStyle = e.color; ctx.globalAlpha = 1 - f; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(r[0] + r[2] / 2, r[1] + r[3] / 2, Math.max(r[2], r[3]) * 0.6 + f * g.cell * 3, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
    return { mosaic: mosaic / LEAVES, cells: 1 << Math.min(DEPTH, D + (frac > 0.5 ? 1 : 0)) };
  }

  // ---- Reads: a homozygous CAG×12 locus, 60 reads, polymerase stutter of ±1 unit ----
  var LENGTHS = [10, 11, 12, 13, 14, 15], GERM = 12, READS = 60, ST_DOWN = 0.08, ST_UP = 0.03;
  function fractions() {
    var f = {}; LENGTHS.forEach(function (l) { f[l] = 0; });
    for (var i = 0; i < LEAVES; i++) { var s = stateOf(LEAVES + i, 1); f[Math.max(10, Math.min(15, GERM + Math.max(-1, Math.min(1, s))))] += 1 / LEAVES; }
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
    var w = W - left - right, h = H - top - bottom, maxY = 60, bw = w / LENGTHS.length;
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.fillStyle = C.dim; ctx.font = '11px ' + FONT; ctx.textAlign = 'right';
    [0, 30, 60].forEach(function (v) { var y = top + h - v / maxY * h; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + w, y); ctx.stroke(); ctx.fillText(String(v), left - 8, y + 4); });
    ctx.save(); ctx.translate(16, top + h / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('reads', 0, 0); ctx.restore();
    ctx.textAlign = 'center';
    LENGTHS.forEach(function (l, i) {
      var v = OBS[l] * Math.min(1, p * 1.15), bh = Math.min(v, maxY) / maxY * h, x = left + i * bw + bw * 0.2;
      var mos = l === MOS_ALLELE && (fit || p > 0.6);
      ctx.fillStyle = l === GERM ? '#8B8BA8' : mos ? C.gain : 'rgba(255,255,255,.28)';
      if (mos) { ctx.shadowColor = C.gain; ctx.shadowBlur = 12; }
      rr(x, top + h - bh, bw * 0.6, bh, 4); ctx.shadowBlur = 0;
      ctx.fillStyle = C.text; ctx.fillText('×' + l, x + bw * 0.3, top + h + 18);
    });
    ctx.fillStyle = C.dim; ctx.fillText('CAG repeat units per read', left + w / 2, top + h + 38);
    if (!fit) return;
    function curve(model, style, width, dash) {
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
      LENGTHS.forEach(function (l, i) { var x = left + i * bw + bw / 2, y = top + h - Math.min(model[l], maxY) / maxY * h; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke(); ctx.setLineDash([]);
      LENGTHS.forEach(function (l, i) { var x = left + i * bw + bw / 2, y = top + h - Math.min(model[l], maxY) / maxY * h; ctx.fillStyle = style; dot(x, y, 3); });
    }
    curve(H0, 'rgba(255,255,255,.55)', 1.5, [5, 5]);
    if (p > 0.35) curve(H1, C.gain, 2.5, []);
    ctx.textAlign = 'left'; ctx.font = '12px ' + FONT;
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('- -  germline + stutter only', 18, 92);
    if (p > 0.35) { ctx.fillStyle = C.gain; ctx.fillText('——  + mosaic allele ×' + MOS_ALLELE + ' at fraction f', 18, 110); }
  }

  // ---- Lineage tree for 16 single cells (one per patch, all in one half of the tissue) ----
  function drawTree(p) {
    var left = 28, right = 28, top = 86, bottom = 92;
    var w = W - left - right, h = H - top - bottom, levels = 5;
    function nodeX(node, d) { var span = 16 >> d, idx = node - (1 << d); return left + (idx * span + span / 2) * w / 16; }
    function full(node, d) { return (1 << (d + 1)) + (node - (1 << d)); }   // tree node -> tissue node (root = node 2)
    var yOf = function (d) { return top + d / levels * h; };
    var reveal = Math.min(levels + 1, p * (levels + 1.6) * 1.9);           // fully drawn by mid-step
    function mark(x, y, e) { ctx.fillStyle = e.color; ctx.shadowColor = e.color; ctx.shadowBlur = 8; dot(x, y, 5.5); ctx.shadowBlur = 0; ctx.strokeStyle = '#14121A'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 2; }
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (var d = 0; d < 4; d++) {
      if (reveal < d + 1) break;
      for (var nd = 1 << d; nd < 1 << (d + 1); nd++) {
        var x = nodeX(nd, d), y = yOf(d);
        [2 * nd, 2 * nd + 1].forEach(function (c) {
          var cx = nodeX(c, d + 1), cy = yOf(d + 1);
          ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx, y); ctx.lineTo(cx, cy); ctx.stroke();
          events.forEach(function (e) { if (e.dev && e.node === full(c, d + 1)) mark(cx, (y + cy) / 2, e); });
        });
      }
    }
    if (reveal >= 5) {
      for (var i = 0; i < 16; i++) {
        var leaf = sampled[i], x4 = left + (i + 0.5) * w / 16, y4 = yOf(4), y5 = yOf(5);
        ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(x4, y4); ctx.lineTo(x4, y5 - 12); ctx.stroke();
        events.forEach(function (e) {              // later mutations on the cell's own branch
          var nd2 = activeNode(e, 1); if (!nd2 || depthOf(nd2) <= 5 || !covers(nd2, leaf)) return;
          mark(x4, y4 + (y5 - y4) * (e.dev ? 0.35 : 0.65), e);
        });
        if (reveal >= 5.4) {
          var st = cellAt(leaf, 1), s = Math.min(18, w / 16 * 0.6);
          if (st.s !== 0) { ctx.shadowColor = st.color; ctx.shadowBlur = 10; }
          ctx.fillStyle = st.color; rr(x4 - s / 2, y5 - 10, s, s, 5); ctx.shadowBlur = 0;
          ctx.fillStyle = st.s !== 0 ? 'rgba(255,255,255,.4)' : 'rgba(255,255,255,.1)'; dot(x4, y5 - 10 + s / 2, s * 0.2);
        }
      }
    }
    if (reveal >= 1) { ctx.fillStyle = '#4A4670'; dot(nodeX(1, 0), yOf(0), 7); }
    ctx.fillStyle = C.dim; ctx.font = '11px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText('16 single cells, each read on its own', left + w / 2, yOf(5) + 26);
  }

  // ---- Reference genomes (chapter 03) ----
  // Six mock chromosomes (lengths in arbitrary units). hard = mock regions where extra calls
  // cluster, like acrocentric short arms and heterochromatin blocks. Labelled "chr XX" on screen.
  var CHR = [
    { n: 'a', len: 240, cen: 118, hard: [[121, 140]] },
    { n: 'b', len: 142, cen: 46, hard: [[46, 63]] },
    { n: 'c', len: 110, cen: 18, hard: [[0, 18]] },
    { n: 'd', len: 94, cen: 38, hard: [[38, 47]] },
    { n: 'e', len: 54, cen: 14, hard: [[0, 14]] },
    { n: 'f', len: 60, cen: 11, hard: [[29, 60]] }
  ];
  var REF = { shared: 'rgba(255,255,255,.42)', g38: '#7C7CFF', t2t: '#F5B52E', pan: '#FF6FA8' };
  function rng(seed) { var s = seed; return function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
  CHR.forEach(function (c, ci) {                   // illustrative loci: shared ones spread out, extra ones in hard regions
    var r = rng(97 + ci * 31), inHard = function (x) { return c.hard.some(function (h) { return x >= h[0] && x <= h[1]; }); };
    c.shared = []; c.t2t = []; c.g38 = []; c.pan = [];
    var nShared = Math.round(c.len / 4);
    while (c.shared.length < nShared) { var x = r() * c.len; if (!inHard(x)) c.shared.push(x); }
    c.hard.forEach(function (h) {
      var span = h[1] - h[0];
      for (var i = 0; i < Math.round(span / 1.6); i++) c.t2t.push(h[0] + r() * span);
      for (var j = 0; j < Math.round(span / 9); j++) c.g38.push(h[0] + r() * span);
      for (var q = 0; q < Math.round(span / 3); q++) c.pan.push(h[0] + r() * span);
    });
    for (var m = 0; m < Math.round(c.len / 40); m++) c.pan.push(r() * c.len);
  });
  function drawRefs(p) {
    var small = window.innerWidth <= 860, list = small ? CHR.filter(function (c) { return ['a', 'b', 'c', 'f'].indexOf(c.n) !== -1; }) : CHR;
    var top = small ? 110 : 124, bottom = (legendEl.offsetHeight || 40) + 22, left = 66, right = 22;
    var w = W - left - right, rowH = (H - top - bottom) / list.length, maxLen = 240;
    var lanes = [['GRCh38', 'g38'], ['T2T', 't2t'], ['Pangenome', 'pan']];
    var show = [p > 0.02, p > 0.3, p > 0.6];
    ctx.font = '10.5px ' + FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    list.forEach(function (c, i) {
      var y0 = top + i * rowH, len = c.len / maxLen * w, laneH = Math.min(11, (rowH - 12) / 3.4);
      ctx.fillStyle = C.text; ctx.font = '600 12px ' + FONT; ctx.fillText('chr XX', left - 10, y0 + 4 + 1.5 * (laneH + 2) - 1);
      ctx.font = '10.5px ' + FONT;
      var nShown = show.filter(Boolean).length;
      c.hard.forEach(function (hh) {               // shade the hard regions, behind the lanes that are showing
        ctx.fillStyle = 'rgba(255,255,255,.05)'; rr(left + hh[0] / maxLen * w - 2, y0 + 1, (hh[1] - hh[0]) / maxLen * w + 4, nShown * (laneH + 2) + 4, 3);
      });
      lanes.forEach(function (ln, li) {
        if (!show[li]) return;
        var y = y0 + 4 + li * (laneH + 2);
        ctx.fillStyle = 'rgba(255,255,255,.06)'; rr(left, y, len, laneH, laneH / 2);
        var cx = left + c.cen / maxLen * w; ctx.fillStyle = 'rgba(255,255,255,.18)'; rr(cx - 1.5, y - 1, 3, laneH + 2, 1.5);
        ctx.fillStyle = REF.shared; c.shared.forEach(function (x) { ctx.fillRect(left + x / maxLen * w, y + 1, 1.5, laneH - 2); });
        var extra = ln[1] === 'g38' ? c.g38 : ln[1] === 't2t' ? c.t2t : c.pan;
        ctx.fillStyle = REF[ln[1]]; extra.forEach(function (x) { ctx.fillRect(left + x / maxLen * w, y, 2, laneH); });
      });
    });
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; ctx.font = '11px ' + FONT;    // one key above the tracks: lanes from top to bottom
    var key = small ? 'Top to bottom:' : 'Each chromosome, top to bottom:', ky = small ? 94 : 100;
    var kx = 18; ctx.fillStyle = C.dim; ctx.fillText(key, kx, ky); kx += ctx.measureText(key).width + 8;
    lanes.forEach(function (ln, li) { ctx.fillStyle = show[li] ? '#fff' : 'rgba(255,255,255,.25)'; ctx.fillText(ln[0], kx, ky); kx += ctx.measureText(ln[0]).width + 12; });
  }
  // Unpublished results: labels show XX; bar lengths are mock values (v) for the picture only.
  var QUALITY = [
    { group: 'Genotype concordance', label: 'GRCh38 vs T2T, H3Africa (Baylor)', v: 85, color: '#8E8AC8' },
    { group: '', label: 'GRCh38 vs T2T, Genome in a Bottle', v: 88, color: '#8E8AC8' },
    { group: '', label: 'GRCh38 vs pangenome', v: 99.2, color: '#B3B0E6' },
    { group: 'Mendelian consistency of extra calls', label: 'T2T-only loci', v: 96, color: REF.t2t },
    { group: '', label: 'Pangenome-only loci (variable sites)', v: 55, color: REF.pan }
  ];
  function drawQuality(p) {
    var top = H < 420 ? 84 : 96, left = 24, right = 24, w = W - left - right, y = top;
    var rowH = Math.max(33, Math.min(46, (H - top - 70) / 6.2));
    QUALITY.forEach(function (q, i) {
      if (q.group) { ctx.fillStyle = C.dim; ctx.font = '600 10.5px ' + FONT; ctx.textAlign = 'left'; ctx.fillText(q.group.toUpperCase(), left, y + 10); y += 20; }
      ctx.fillStyle = C.text; ctx.font = '12px ' + FONT; ctx.textAlign = 'left'; ctx.fillText(q.label, left, y + 12);
      var bw = w - 64, grow = Math.max(0, Math.min(1, p * 1.6 - i * 0.12));
      ctx.fillStyle = 'rgba(255,255,255,.07)'; rr(left, y + 18, bw, 10, 5);
      ctx.fillStyle = q.color; rr(left, y + 18, bw * q.v / 100 * ease(grow), 10, 5);
      ctx.fillStyle = '#fff'; ctx.font = '600 13px ' + FONT; ctx.textAlign = 'right';
      if (grow > 0.05) ctx.fillText('XX%', W - right, y + 28);
      y += rowH;
    });
    ctx.fillStyle = C.dim; ctx.font = '11px ' + FONT; ctx.textAlign = 'left';
    var note = 'Values withheld until publication; bar lengths are mock values';
    if (ctx.measureText(note).width > w) note = 'Values withheld; bar lengths are mock';
    ctx.fillText(note, left, H - 22);
  }

  // ---- Legend per view ----
  var LEGENDS = {
    tissue: '<span><i></i>Inherited length</span><span><i class="warm"></i>Gained a unit</span><span><i class="cool"></i>Lost a unit</span>',
    refs: '<span><i style="background:rgba(255,255,255,.55)"></i>In every reference</span><span><i style="background:#F5B52E"></i>T2T only</span><span><i style="background:#FF6FA8"></i>Pangenome only</span><span><i style="background:#7C7CFF"></i>GRCh38 only</span>'
  };
  var legendMode = '';
  function setLegend(m) { if (m === legendMode) return; legendMode = m; legendEl.innerHTML = LEGENDS[m] || ''; legendEl.hidden = !LEGENDS[m]; }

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
  function render() {
    if (W < 40 || H < 40) return;                  // hidden or not laid out yet
    ctx.clearRect(0, 0, W, H);
    var mode = steps[state.step].getAttribute('data-mode'), p = state.p, age = '', hud = '';
    setLegend({ zygote: 'tissue', grow: 'tissue', age: 'tissue', tree: 'tissue', refs: 'refs' }[mode] || '');   // before drawing: the layout leaves room for it
    if (mode === 'zygote' || mode === 'grow' || mode === 'age') {
      var t = mode === 'zygote' ? 0 : mode === 'grow' ? 0.02 + ease(p) * (DEV_END - 0.02) : DEV_END + ease(p) * (1 - DEV_END);
      var r = drawTissue(t);
      if (t < 0.02) { age = '<b>Day 0</b><span>One cell</span>'; hud = 'Repeat<b>CAG ×12</b>'; }
      else if (t < DEV_END) { age = '<b>Development</b><span>' + r.cells.toLocaleString() + (r.cells === 1 ? ' cell' : ' cells') + '</span>'; hud = 'Divisions<b>' + Math.round(Math.log2(r.cells)) + '</b>'; }
      else { age = '<b>Age</b><span>' + Math.round((t - DEV_END) / (1 - DEV_END) * 80) + ' years</span>'; hud = 'Mosaic cells<b>' + Math.round(r.mosaic * 100) + '%</b>'; }
    } else if (mode === 'reads' || mode === 'fit') {
      drawHistogram(mode === 'reads' ? p : 1, mode === 'fit');
      age = '<b>One sample</b><span>' + (mode === 'reads' ? 'Sequencing reads' : 'prancSTR fit') + '</span>';
      hud = mode === 'fit' ? 'Estimated f<b>' + Math.round(MOS_F * 100) + '%</b>' : 'Reads<b>' + Math.round(READS * Math.min(1, p * 1.15)) + '</b>';
    } else if (mode === 'tree') {
      drawTree(p); age = '<b>Single cells</b><span>Lineage</span>'; hud = 'Cells<b>16</b>';
    } else if (mode === 'refs') {
      drawRefs(p); age = '<b>Reference genomes</b><span>Where repeats are found</span>';
      hud = 'References<b>' + (p > 0.6 ? 3 : p > 0.3 ? 2 : 1) + '</b>';
    } else if (mode === 'quality') {
      drawQuality(p); age = '<b>Reference genomes</b><span>Genotype quality</span>'; hud = 'Samples<b>5 + trio</b>';
    }
    ageEl.innerHTML = age; hudEl.innerHTML = hud; frame.setAttribute('data-mode', mode);
  }
  var queued = false;
  function update() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; readScroll(); render(); }); }
  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      var first = story.querySelector('.chap[data-k="' + b.getAttribute('data-k') + '"] .step');
      if (first) first.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  });
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', function () { resize(); update(); });
  document.addEventListener('themechange', update);
  resize(); readScroll(); render();
})();
