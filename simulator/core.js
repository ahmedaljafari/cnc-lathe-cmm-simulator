/* CNC lathe simulation core: tools, G-code compiler, machine runtime, stock removal.
   No rendering here, so it also runs in Node for tests.
   Conventions: X words are DIAMETERS. Internally everything is a radius in mm.
   World x = 0 is the chuck face; jaws reach JAW; work Z0 sits at `zero`.
   Machine position (mx, mz) = turret centre height above the spindle axis, turret face x.
   Tool tip: radius = mx - tool.tr, world x = mz - tool.ta. */
(function (root) {
  'use strict';
  const JAW = 35, CHUCK_R = 95, HOME = { x: 330, z: 430 }, DZ = 0.2, ALLOW = 1;
  const RAPID = 16000 / 60; // mm/s

  const od = (o) => Object.assign({ kind: 'od', tr: 190, ta: 35, w: 12, dir: -1 }, o);
  const TOOLS = {
    1: od({ name: 'Rough turning', spec: '80° insert, R0.8', nose: 0.8, trail: 5, lead: 5 }),
    2: od({ name: 'Finish turning', spec: '35° insert, R0.4', nose: 0.4, trail: 52, lead: 3 }),
    3: od({ name: 'Grooving', spec: '3 mm wide', kind: 'groove', w: 3, reach: 24 }),
    4: od({ name: 'Threading', spec: '60° external', kind: 'thread', dir: 1 }),
    5: { name: 'Drill', spec: 'ø14 mm', kind: 'drill', d: 14, tr: 150, ta: 130, dir: 1 },
    6: { name: 'Boring bar', spec: 'ø10 bar, R0.4', kind: 'bore', nose: 0.4, trail: 20, w: 5, tr: 144.4, ta: 110, dir: -1 },
    7: od({ name: 'Part-off', spec: '3 mm wide', kind: 'groove', w: 3, reach: 36 }),
    8: { name: 'Drill', spec: 'ø8 mm', kind: 'drill', d: 8, tr: 150, ta: 115, dir: 1 }
  };

  const MATERIALS = {
    steel: { name: 'Steel', kc: 2100 }, aluminium: { name: 'Aluminium', kc: 800 }, brass: { name: 'Brass', kc: 900 }
  };

  /* ---------- stock ---------- */
  class Stock {
    constructor(o, dz) {
      this.dz = dz || DZ; this.spec = { d: o.d, stick: o.stick, mat: o.mat, tail: !!o.tail };
      this.d = o.d; this.stick = o.stick; this.mat = o.mat; this.tail = !!o.tail;
      this.allow = o.tail ? 0 : ALLOW;
      this.len = JAW + o.stick; this.zero = this.len - this.allow;
      this.n = Math.ceil(this.len / this.dz) + 6;
      this.outer = new Float32Array(this.n); this.inner = new Float32Array(this.n);
      this.thr = new Float32Array(this.n); this.fin = new Float32Array(this.n);
      this.pitch = 1.5; this.dirty = true; this.cut = false;
      for (let i = 0; i < this.n; i++) if (i * this.dz > 2 && i * this.dz <= this.len + 1e-6) this.outer[i] = o.d / 2;
      // a tailstock blank comes with a centre hole
      if (o.tail) for (let i = 0; i < this.n; i++) { const u = i * this.dz - (this.len - 5); if (u > 0 && this.outer[i]) this.inner[i] = Math.max(1.2, u * 0.577 + 0.6); }
    }
    at(z) { return this.outer[Math.round((z + this.zero) / this.dz)] * 2; }
    bore(z) { return this.inner[Math.round((z + this.zero) / this.dz)] * 2; }
  }

  // height of the insert's edge above its programmed point, u mm behind the tip
  function edge(t, u) {
    const r = t.nose, a = t.trail * Math.PI / 180, ut = r * (1 + Math.sin(a));
    if (u <= ut) return r - Math.sqrt(Math.max(0, r * r - (u - r) * (u - r)));
    return r - r * Math.cos(a) + (u - ut) * Math.tan(a);
  }

  /* Remove what tool t covers with its tip at radius r, world x. Returns {depth, vol}. */
  function carve(s, t, r, x, pitch) {
    let depth = 0, vol = 0;
    const hit = (i, a, b, inner) => { // surface moved from a to b
      const d = Math.abs(a - b); if (d < 1e-5) return;
      if (d > depth) depth = d;
      vol += Math.PI * Math.abs(a * a - b * b) * s.dz; s.fin[i] = 1; s.dirty = true;
    };
    const outer = (i, h) => {
      const o = s.outer[i]; if (!(o > 0) || h >= o) return;
      let v = Math.max(0, h); if (v <= s.inner[i] + 0.02) v = 0;
      s.thr[i] = Math.max(0, s.thr[i] - (o - v)); s.outer[i] = v; hit(i, o, v);
      if (!v) { s.inner[i] = 0; s.thr[i] = 0; }
    };
    const inside = (i, h) => {
      const o = s.inner[i]; if (!(s.outer[i] > 0) || h <= o) return;
      if (h >= s.outer[i] - 0.02) { hit(i, s.outer[i], o); s.outer[i] = s.inner[i] = s.thr[i] = 0; return; }
      s.inner[i] = h; hit(i, h, o);
    };
    const lo = Math.max(0, Math.ceil((x - (t.kind === 'thread' ? 1.5 : 0)) / s.dz - 1e-6));
    if (t.kind === 'od') {
      const hi = Math.min(s.n - 1, Math.floor((x + t.w) / s.dz)); for (let i = lo; i <= hi; i++) outer(i, r + edge(t, i * s.dz - x));
    } else if (t.kind === 'groove') {
      const hi = Math.min(s.n - 1, Math.floor((x + t.w) / s.dz + 1e-6)); for (let i = lo; i <= hi; i++) outer(i, r);
    } else if (t.kind === 'thread') {
      if (pitch) { // synchronised with the spindle: leaves a helix, kept as groove depth
        const i = Math.round(x / s.dz);
        if (i >= 0 && i < s.n && s.outer[i] > 0) {
          const d = Math.min(s.outer[i] - r, pitch * 0.8);
          if (d > s.thr[i] + 1e-4) { depth = d - s.thr[i]; vol = Math.PI * s.outer[i] * depth * s.dz; s.thr[i] = d; s.fin[i] = 1; s.pitch = pitch; s.dirty = true; }
        }
      } else { const hi = Math.min(s.n - 1, Math.floor((x + 1.5) / s.dz)); for (let i = lo; i <= hi; i++) outer(i, r + Math.abs(i * s.dz - x) * 1.732); }
    } else if (t.kind === 'bore') {
      const hi = Math.min(s.n - 1, Math.floor((x + t.w) / s.dz)); for (let i = lo; i <= hi; i++) inside(i, r - edge(t, i * s.dz - x));
    } else { // drill, 118 degree point
      const R = t.d / 2, off = Math.abs(r); for (let i = lo; i < s.n; i++) { if (off < 0.3) inside(i, Math.min(R, (i * s.dz - x) * 1.664)); else outer(i, Math.max(0, off - R)); }
    }
    if (depth) s.cut = true;
    return { depth, vol };
  }

  // material cut free from the chuck side? take it off and return it
  function detach(s) {
    let i = Math.ceil(3 / s.dz); while (i < s.n && s.outer[i] > 0) i++;
    const gap = i; while (i < s.n && !(s.outer[i] > 0)) i++;
    if (i >= s.n) return null;
    const p = { n: s.n, dz: s.dz, pitch: s.pitch, mat: s.mat, from: i, outer: new Float32Array(s.n), inner: new Float32Array(s.n), thr: new Float32Array(s.n), fin: new Float32Array(s.n) };
    let c = 0;
    for (let k = gap; k < s.n; k++) for (const f of ['outer', 'inner', 'thr', 'fin']) { p[f][k] = s[f][k]; if (f === 'outer' && s[f][k] > 0) c++; s[f][k] = 0; }
    p.len = c * s.dz; p.mid = (i + c / 2) * s.dz; s.dirty = true;
    return p;
  }

  /* ---------- compiler: program text -> timed segments ---------- */
  class Alarm extends Error { constructor(line, msg) { super(msg); this.line = line; } }

  function parse(text) {
    return text.split(/\r?\n/).map((raw, i) => {
      const src = raw.replace(/\([^)]*\)?/g, '').replace(/;.*/, '').toUpperCase().trim().replace(/^\//, '');
      const b = { line: i, g: [], m: [], w: {}, empty: true };
      if (!src || src === '%') return b;
      const rest = src.replace(/([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/g, (_, l, v) => {
        const n = parseFloat(v); b.empty = false;
        if (l === 'G') b.g.push(n); else if (l === 'M') b.m.push(n);
        else if (l === 'T') b.w.T = v; else { if (l === 'P') b.pText = v; b.w[l] = n; }
        return '';
      }).trim();
      if (rest) b.bad = rest;
      return b;
    });
  }

  const OKG = new Set([0, 1, 2, 3, 4, 18, 21, 28, 32, 40, 50, 54, 70, 71, 73, 74, 75, 76, 80, 90, 92, 96, 97, 98, 99]);
  const OKM = new Set([0, 1, 2, 3, 4, 5, 8, 9, 21, 22, 30]);

  function arcPts(A, x1, z1, w, ccw, line) {
    const dz = z1 - A.z, dx = x1 - A.x, q = Math.hypot(dz, dx); let cz, cx, R;
    if (w.R !== undefined) {
      R = Math.abs(w.R); if (q < 1e-6) throw new Alarm(line, 'Arc start and end are the same point');
      if (R < q / 2 - 0.005) throw new Alarm(line, 'Arc radius R is too small to reach the end point');
      const h = Math.sqrt(Math.max(0, R * R - q * q / 4)) * (ccw ? 1 : -1) * (w.R < 0 ? -1 : 1);
      cz = (A.z + z1) / 2 - dx / q * h; cx = (A.x + x1) / 2 + dz / q * h;
    } else if (w.I !== undefined || w.K !== undefined) {
      cz = A.z + (w.K || 0); cx = A.x + (w.I || 0); R = Math.hypot(A.z - cz, A.x - cx);
      if (Math.abs(R - Math.hypot(z1 - cz, x1 - cx)) > 0.03) throw new Alarm(line, 'Arc end point is not on the circle given by I and K');
    } else throw new Alarm(line, 'Arc needs R, or I and K');
    const a0 = Math.atan2(A.x - cx, A.z - cz); let a1 = Math.atan2(x1 - cx, z1 - cz);
    if (ccw) { while (a1 <= a0 + 1e-9) a1 += 2 * Math.PI; } else while (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI;
    const n = Math.max(2, Math.ceil(Math.max(Math.abs(a1 - a0) / 0.06, Math.abs(a1 - a0) * R / 0.5))), out = [];
    for (let k = 1; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; out.push(k === n ? { x: x1, z: z1 } : { x: cx + R * Math.sin(a), z: cz + R * Math.cos(a) }); }
    return out;
  }

  function compile(text, ctx) {
    const B = parse(text), segs = [], errors = [], stock = ctx.stock;
    const st = { mx: ctx.mx, mz: ctx.mz, tool: ctx.tool, mode: 0, f: ctx.f || 0, perRev: true, css: !!ctx.css, s: ctx.s || 0, max: ctx.max || 4000, dir: ctx.dir || 0, cyc: null };
    let ended = false;
    const T = () => TOOLS[st.tool], pos = () => ({ x: st.mx - T().tr, z: st.mz - T().ta - stock.zero });
    const go = (line, p, o) => {
      const t = T(), mx = p.x + t.tr, mz = p.z + t.ta + stock.zero;
      if (mx > HOME.x + 0.01 || mz > HOME.z + 0.01) throw new Alarm(line, `Overtravel: ${mx > HOME.x + 0.01 ? 'X' : 'Z'} is past the machine limit`);
      if (mx < 95) throw new Alarm(line, 'Overtravel: X is below the spindle centre limit');
      const wx = p.z + stock.zero;
      if (wx < JAW + 1 && p.x < CHUCK_R + 2) throw new Alarm(line, `Collision: tool T${st.tool} would hit the chuck jaws`);
      if (Math.hypot(mx - st.mx, mz - st.mz) < 1e-7) return;
      segs.push(Object.assign({ k: 'mv', line, mx, mz }, o)); st.mx = mx; st.mz = mz;
    };
    const feed = (line, f) => { const v = f === undefined ? st.f : f; if (!(v > 0)) throw new Alarm(line, 'No feed rate (F) is set'); return { f: v, perRev: st.perRev }; };
    const target = (b, A) => ({
      x: b.w.X !== undefined ? b.w.X / 2 : A.x + (b.w.U || 0) / 2,
      z: b.w.Z !== undefined ? b.w.Z : A.z + (b.w.W || 0)
    });
    const hasMove = (b) => ['X', 'Z', 'U', 'W'].some((k) => b.w[k] !== undefined);

    const contour = (b, A) => { // blocks N(P)..N(Q) as points
      const i0 = B.findIndex((c) => c.w.N === b.w.P), i1 = B.findIndex((c) => c.w.N === b.w.Q);
      if (b.w.P === undefined || b.w.Q === undefined || i0 < 0 || i1 < i0) throw new Alarm(b.line, 'Cannot find the contour blocks named by P and Q');
      let mode = 0, f = st.f, cur = { ...A }; const pts = [];
      for (let i = i0; i <= i1; i++) {
        const c = B[i]; if (c.empty) continue; if (c.bad) throw new Alarm(c.line, `Cannot read "${c.bad}"`);
        for (const g of c.g) if (g <= 3) mode = g; else if (!OKG.has(g) || g >= 70 && g <= 76) throw new Alarm(c.line, `G${g} is not allowed inside a contour`);
        if (c.w.F !== undefined) f = c.w.F; if (!hasMove(c)) continue;
        const e = target(c, cur);
        for (const p of (mode >= 2 ? arcPts(cur, e.x, e.z, c.w, mode === 3, c.line) : [e])) pts.push({ x: p.x, z: p.z, rapid: !mode, f, line: c.line });
        cur = e;
      }
      if (pts.length < 2) throw new Alarm(b.line, 'The contour is empty');
      return { pts, i0, i1 };
    };

    const rough71 = (b, c, A) => {
      const d = st.g71d, e = st.g71e === undefined ? 0.5 : st.g71e;
      if (!(d > 0)) throw new Alarm(b.line, 'G71 needs a first line with U (cut depth) and R (retract)');
      const sg = c.pts[c.pts.length - 1].x >= c.pts[0].x ? 1 : -1; // +1 outside, -1 inside
      const u = Math.abs(b.w.U || 0) / 2 * sg, w = b.w.W || 0, F = feed(b.line);
      const P = [{ x: c.pts[0].x + u, z: A.z }, ...c.pts.map((p) => ({ x: p.x + u, z: p.z + w }))];
      for (let i = 2; i < P.length; i++) if ((P[i].x - P[i - 1].x) * sg < -0.001 || P[i].z > P[i - 1].z + 0.001)
        throw new Alarm(c.pts[i - 1].line, 'G71 needs a contour that only steps outward. Use G73 for shapes with necks');
      const last = P[P.length - 1].x * sg, R = {};
      for (let lv = A.x * sg - d, n = 0; lv > P[0].x * sg + 0.01 && n < 400; lv -= d, n++) {
        let z = P[P.length - 1].z;
        for (let i = 1; i < P.length; i++) if (P[i].x * sg >= lv - 1e-9) {
          const a = P[i - 1], q = P[i], dd = (q.x - a.x) * sg; z = dd < 1e-9 ? a.z : a.z + (q.z - a.z) * Math.max(0, Math.min(1, (lv - a.x * sg) / dd)); break;
        }
        if (z >= A.z - 0.01) continue;
        go(b.line, { x: lv * sg, z: A.z }, { rapid: true }); go(b.line, { x: lv * sg, z }, F);
        go(b.line, { x: (lv + e) * sg, z: Math.min(A.z, z + e) }, F); go(b.line, { x: (lv + e) * sg, z: A.z }, { rapid: true });
      }
      go(b.line, { x: P[0].x, z: A.z }, { rapid: true });
      for (const p of P.slice(1)) go(b.line, p, F);
      go(b.line, { x: (sg > 0 ? Math.max(last, A.x) : A.x) , z: P[P.length - 1].z + (sg > 0 ? 0 : 0.2) }, sg > 0 ? F : { rapid: true });
      go(b.line, { x: st.mx - T().tr, z: A.z }, { rapid: true }); go(b.line, A, { rapid: true });
    };

    const thread = (b, A, X, Z, k, d1, dmin, fin, pitch) => {
      const passes = []; let dp = 0;
      for (let n = 1; dp < k - 1e-6 && n < 60; n++) { dp = Math.min(k, Math.max(d1 * Math.sqrt(n), dp + dmin)); passes.push(dp); }
      if (fin > 0) passes.push(k);
      for (const q of passes) {
        const x = X + k - q;
        go(b.line, { x, z: A.z }, { rapid: true }); go(b.line, { x, z: Z }, { f: pitch, perRev: true, thr: pitch });
        go(b.line, { x: A.x, z: Z }, { rapid: true }); go(b.line, A, { rapid: true });
      }
    };

    const exec = (b, i) => {
      if (b.bad) throw new Alarm(b.line, `Cannot read "${b.bad}"`);
      for (const g of b.g) if (!OKG.has(g)) throw new Alarm(b.line, `G${g} is not supported by this control`);
      for (const m of b.m) if (!OKM.has(m)) throw new Alarm(b.line, `M${m} is not supported by this control`);
      const G = new Set(b.g), M = new Set(b.m), w = b.w; let jump = null;
      if (w.T !== undefined) {
        const s = w.T.replace(/\D/g, '').padStart(4, '0'), n = +s.slice(0, s.length - 2) || +s.slice(-2);
        if (!TOOLS[n]) throw new Alarm(b.line, `Turret has no station ${n}`);
        if (n !== st.tool) {
          if (st.mx - 195 < stock.d / 2 + 2 && st.mz - 135 < stock.len + 2) throw new Alarm(b.line, 'Turret is too close to the workpiece to index. Send it home first (G28 U0 W0)');
          segs.push({ k: 'tool', line: b.line, from: st.tool, to: n }); st.tool = n;
        }
      }
      if (G.has(98)) st.perRev = false; if (G.has(99)) st.perRev = true;
      if (w.F !== undefined && !G.has(76)) st.f = w.F;
      if (G.has(50) && w.S !== undefined) { st.max = w.S; segs.push({ k: 'sp', line: b.line, max: w.S }); }
      else {
        if (G.has(96)) st.css = true; if (G.has(97)) st.css = false;
        if (w.S !== undefined) st.s = w.S;
        if (M.has(3)) st.dir = 1; if (M.has(4)) st.dir = -1;
        if (w.S !== undefined || M.has(3) || M.has(4) || G.has(96) || G.has(97)) {
          if ((M.has(3) || M.has(4)) && !(st.s > 0)) throw new Alarm(b.line, 'Spindle start without a speed (S)');
          segs.push({ k: 'sp', line: b.line, dir: st.dir, s: st.s, css: st.css, wait: M.has(3) || M.has(4) });
        }
      }
      if (M.has(8)) segs.push({ k: 'cool', line: b.line, on: true });
      if (M.has(21) || M.has(22)) {
        if (M.has(21) && !stock.tail) throw new Alarm(b.line, 'This blank has no centre hole for the tailstock');
        segs.push({ k: 'tail', line: b.line, on: M.has(21) });
      }
      if (M.has(5)) st.dir = 0;
      for (const g of b.g) if (g <= 3) { st.mode = g; st.cyc = null; } else if (g === 32 || g === 90 || g === 92) st.cyc = g; else if (g === 80) st.cyc = null;
      const A = pos();
      if (G.has(4)) segs.push({ k: 'dwell', line: b.line, t: w.X || w.U || (w.P || 0) / 1000 });
      else if (G.has(28)) {
        if (hasMove(b)) { const t = target(b, A); if (Math.hypot(t.x - A.x, t.z - A.z) > 1e-6) go(b.line, t, { rapid: true }); }
        const ax = w.X !== undefined || w.U !== undefined, az = w.Z !== undefined || w.W !== undefined;
        const o = { k: 'mv', line: b.line, rapid: true };
        if (ax && st.mx !== HOME.x) { segs.push({ ...o, mx: HOME.x, mz: st.mz }); st.mx = HOME.x; }
        if (az && st.mz !== HOME.z) { segs.push({ ...o, mx: st.mx, mz: HOME.z }); st.mz = HOME.z; }
      } else if (G.has(71)) {
        if (w.P === undefined) { st.g71d = w.U; st.g71e = w.R; }
        else { const c = contour(b, A); rough71(b, c, A); jump = c.i1 + 1; }
      } else if (G.has(73)) {
        if (w.P === undefined) { st.g73 = { u: w.U || 0, w: w.W || 0, n: Math.max(1, Math.round(w.R || 1)) }; }
        else {
          if (!st.g73) throw new Alarm(b.line, 'G73 needs a first line with U, W and R');
          const c = contour(b, A), g = st.g73, F = feed(b.line), u = (w.U || 0) / 2, dw = w.W || 0;
          for (let n = 0; n < g.n; n++) {
            const k = g.n === 1 ? 0 : 1 - n / (g.n - 1), ox = u + g.u * k, oz = dw + g.w * k;
            c.pts.forEach((p, j) => go(b.line, { x: p.x + ox, z: p.z + oz }, j && !p.rapid ? F : { rapid: true }));
            const e = c.pts[c.pts.length - 1]; go(b.line, { x: Math.max(A.x, e.x + ox), z: e.z + oz }, F);
            go(b.line, { x: st.mx - T().tr, z: A.z }, { rapid: true }); go(b.line, A, { rapid: true });
          }
          jump = c.i1 + 1;
        }
      } else if (G.has(70)) {
        const c = contour(b, A); for (const p of c.pts) go(p.line, p, p.rapid ? { rapid: true } : feed(p.line, p.f));
        const e = pos(); if (TOOLS[st.tool].kind === 'bore') { go(b.line, { x: A.x, z: e.z + 0.2 }, { rapid: true }); go(b.line, { x: A.x, z: A.z }, { rapid: true }); }
        else { go(b.line, { x: Math.max(A.x, e.x), z: e.z }, { rapid: true }); go(b.line, { x: Math.max(A.x, e.x), z: A.z }, { rapid: true }); go(b.line, A, { rapid: true }); }
        if (c.i1 >= i) jump = c.i1 + 1;
      } else if (G.has(74)) {
        if (!hasMove(b)) st.g74r = w.R;
        else {
          const F = feed(b.line), q = (w.Q || 0) / 1000 || 1e9, e = st.g74r || 0.5, Z = target(b, A).z;
          for (let z = A.z, n = 0; z > Z + 1e-6 && n < 500; n++) {
            z = Math.max(Z, z - q); go(b.line, { x: A.x, z }, F); if (z > Z + 1e-6) go(b.line, { x: A.x, z: Math.min(A.z, z + e) }, { rapid: true });
          }
          go(b.line, A, { rapid: true });
        }
      } else if (G.has(75)) {
        if (!hasMove(b)) st.g75r = w.R;
        else {
          const F = feed(b.line), p = (w.P || 0) / 1000 || 1e9, q = (w.Q || 0) / 1000, e = st.g75r || 0.3, E = target(b, A), dir = Math.sign(E.z - A.z);
          for (let z = A.z, n = 0; n < 200; n++) {
            go(b.line, { x: A.x, z }, { rapid: true });
            for (let x = A.x, k = 0; x > E.x + 1e-6 && k < 200; k++) { x = Math.max(E.x, x - p); go(b.line, { x, z }, F); if (x > E.x + 1e-6) go(b.line, { x: x + e, z }, { rapid: true }); }
            go(b.line, { x: A.x, z }, { rapid: true });
            if (!dir || !q || Math.abs(z - E.z) < 1e-6) break; z += dir * Math.min(q, Math.abs(E.z - z));
          }
          go(b.line, A, { rapid: true });
        }
      } else if (G.has(76)) {
        if (!hasMove(b)) st.g76 = { min: (w.Q || 50) / 1000, fin: w.R || 0 };
        else {
          if (T().kind !== 'thread') throw new Alarm(b.line, 'Threading needs the threading tool (T0404)');
          if (!(w.F > 0) || !(w.P > 0) || !(w.Q > 0)) throw new Alarm(b.line, 'G76 needs P (thread height), Q (first cut) and F (pitch)');
          const o = st.g76 || { min: 0.05, fin: 0 }, E = target(b, A); thread(b, A, E.x, E.z, w.P / 1000, w.Q / 1000, o.min, o.fin, w.F);
        }
      } else if (hasMove(b) && !(G.has(50))) {
        const E = target(b, A);
        if (st.cyc === 90 || st.cyc === 92) {
          const h = st.cyc === 92, c = st.cycEnd; // follow-on blocks keep the words they leave out
          if (c && !b.g.includes(st.cyc)) { if (w.X === undefined && w.U === undefined) E.x = c.x; if (w.Z === undefined && w.W === undefined) E.z = c.z; }
          st.cycEnd = { x: E.x, z: E.z };
          if (h && T().kind !== 'thread') throw new Alarm(b.line, 'Threading needs the threading tool (T0404)');
          const F = feed(b.line);
          go(b.line, { x: E.x, z: A.z }, { rapid: true }); go(b.line, E, h ? { f: st.f, perRev: true, thr: st.f } : F);
          go(b.line, { x: A.x, z: E.z }, h ? { rapid: true } : F); go(b.line, A, { rapid: true });
        } else if (st.cyc === 32) go(b.line, E, { f: feed(b.line).f, perRev: true, thr: st.f });
        else if (st.mode === 0) go(b.line, E, { rapid: true });
        else if (st.mode === 1) go(b.line, E, feed(b.line));
        else { const F = feed(b.line); for (const p of arcPts(A, E.x, E.z, w, st.mode === 3, b.line)) go(b.line, p, F); }
      }
      if (M.has(9)) segs.push({ k: 'cool', line: b.line, on: false });
      if (M.has(5)) segs.push({ k: 'sp', line: b.line, dir: 0 });
      if (M.has(0) || M.has(1)) segs.push({ k: 'stop', line: b.line, opt: M.has(1) });
      if (M.has(30) || M.has(2)) { segs.push({ k: 'end', line: b.line }); ended = true; }
      return jump;
    };

    for (let i = 0; i < B.length && !ended;) {
      if (B[i].empty && !B[i].bad) { i++; continue; }
      try { const j = exec(B[i], i); i = j === null ? i + 1 : j; }
      catch (e) { if (!(e instanceof Alarm)) throw e; errors.push({ line: e.line, msg: e.message }); break; }
    }
    // end point of each block, for "distance to go"
    for (let i = segs.length - 1, e = null; i >= 0; i--) { const s = segs[i]; if (s.k !== 'mv') { e = null; continue; } if (!e || e.line !== s.line || e.rapid !== s.rapid) e = s; s.end = e; }
    return { segs, errors, lines: B.length, ended };
  }

  /* ---------- runtime ---------- */
  class Machine {
    constructor(stock, on) {
      this.on = on || (() => {});
      Object.assign(this, { mx: HOME.x, mz: HOME.z, tool: 1, turret: 0, dir: 0, s: 0, css: false, max: 4000, rpm: 0, cool: false, tail: 0, tailOn: false,
        state: 'idle', segs: [], i: 0, t: 0, left: null, fo: 1, ro: 1, so: 1, single: false, optStop: false, line: -1, seg: null, load: 0, cutDepth: 0, parts: 0, turretTo: 0, warned: {}, wear: {}, offs: {}, exact: false, fine: null });
      this.setStock(stock);
    }
    setStock(s) { this.stock = s; if (this.exact) this.fine = new Stock(s.spec, 0.01); if (!s.tail) { this.tailOn = false; } }
    get T() { return TOOLS[this.tool]; }
    // where a worn or corrected tool really cuts, against where the control thinks it is (radius)
    get drift() { return ((this.wear[this.tool] || 0) + (this.offs[this.tool] || 0)) / 2; }
    get tip() { return { r: this.mx - this.T.tr, x: this.mz - this.T.ta }; }
    get work() { const p = this.tip; return { x: p.r * 2, z: p.x - this.stock.zero }; }
    get target() {
      if (!this.dir) return 0;
      const v = this.css ? 1000 * this.s / (2 * Math.PI * Math.max(0.5, Math.abs(this.tip.r))) : this.s;
      return Math.min(v * this.so, this.max, 4500);
    }
    ctx() { return { mx: this.mx, mz: this.mz, tool: this.tool, stock: this.stock, dir: this.dir, s: this.s, css: this.css, max: this.max }; }
    load_(segs) { this.segs = segs; this.i = 0; this.left = null; this.line = -1; this.warned = {}; }
    run(segs) { this.load_(segs); this.t = 0; this.state = 'run'; }
    alarm(msg) { this.state = 'alarm'; this.dir = 0; this.cool = false; this.load = 0; this.on('alarm', msg, this.seg ? this.seg.line : -1); }
    reset() { this.state = 'idle'; this.segs = []; this.i = 0; this.left = null; this.seg = null; this.dir = 0; this.cool = false; this.load = 0; this.line = -1; this.turret = this.turretTo; if (this.pend) { this.tool = this.pend; this.pend = 0; } }
    speed(s) { // mm/s along the segment
      if (s.rapid) return RAPID * this.ro;
      return s.perRev ? s.f * this.target / 60 * (s.thr ? 1 : this.fo) : s.f / 60 * this.fo;
    }
    spin(dt) { const d = this.target - this.rpm, m = 2500 * dt; this.rpm += Math.max(-m, Math.min(m, d)); }
    tick(dt) { // simulated seconds
      this.load *= Math.exp(-dt * 6); this.cutDepth = 0;
      const tt = this.tailOn ? 1 : 0; this.tail += Math.max(-dt / 1.5, Math.min(dt / 1.5, tt - this.tail));
      let guard = 0;
      while (dt > 1e-9 && this.state === 'run' && guard++ < 200000) {
        const s = this.segs[this.i];
        if (!s) { this.state = 'idle'; this.seg = null; this.line = -1; this.on('done'); break; }
        if (this.single && this.line >= 0 && s.line !== this.line) { this.line = s.line; this.seg = s; this.state = 'hold'; this.on('single', '', s.line); break; }
        this.seg = s; this.line = s.line;
        if (this.left === null) this.begin(s);
        dt = s.k === 'mv' ? this.move(s, dt) : this.wait(s, dt);
      }
      if (dt > 0) this.spin(dt);
    }
    next() { this.i++; this.left = null; }
    begin(s) {
      this.left = 0;
      if (s.k === 'dwell') this.left = s.t;
      else if (s.k === 'tool') { let d = ((s.to - s.from) % 8 + 12) % 8 - 4; this.left = this.dur = 0.5 + Math.abs(d) * 0.22; this.tA = this.turretTo; this.turretTo = this.tA + d; this.pend = s.to; this.on('tool', '', s.line, s.to); }
      else if (s.k === 'sp') { for (const k of ['dir', 's', 'css', 'max']) if (s[k] !== undefined) this[k] = s[k]; if (s.dir) this.dirCheck(s); }
      else if (s.k === 'cool') this.cool = s.on;
      else if (s.k === 'tail') { this.tailOn = s.on; this.left = 1.6; }
    }
    dirCheck() {}
    wait(s, dt) {
      if (s.k === 'sp' && s.wait && this.rpm < this.target * 0.9) { const d = Math.min(dt, 0.02); this.spin(d); this.t += d; return dt - d; }
      if (this.left > 0) {
        const d = Math.min(dt, this.left); this.left -= d; this.t += d; this.spin(d); dt -= d;
        if (s.k === 'tool') { const u = 1 - this.left / this.dur; this.turret = this.tA + (this.turretTo - this.tA) * u * u * (3 - 2 * u); }
        if (this.left > 1e-9) return dt;
      }
      if (s.k === 'tool') { this.tool = s.to; this.pend = 0; this.turret = this.turretTo; }
      this.next();
      if (s.k === 'stop' && (!s.opt || this.optStop)) { this.state = 'hold'; this.on('stop', '', s.line); }
      if (s.k === 'end') { this.state = 'idle'; this.dir = 0; this.cool = false; this.seg = null; this.line = -1; this.on('done'); }
      return dt;
    }
    move(s, dt) {
      const dx = s.mx - this.mx, dz = s.mz - this.mz, d = Math.hypot(dx, dz);
      if (d < 1e-7) { this.mx = s.mx; this.mz = s.mz; this.next(); return dt; }
      const v = this.speed(s);
      if (!(v > 0)) { if (!s.rapid && s.perRev && !this.dir) this.alarm('Feed per revolution with the spindle stopped'); this.spin(dt); this.t += dt; return 0; }
      const step = Math.min(d, s.rapid ? 0.5 : 0.1, v * dt), h = step / v;
      this.mx += dx / d * step; this.mz += dz / d * step; this.t += h; this.spin(h);
      const p = this.tip, T = this.T;
      if (p.x < this.stock.len + 1) {
        const r = p.r + this.drift, c = carve(this.stock, T, r, p.x, s.thr); if (this.fine && T.kind !== 'thread') carve(this.fine, T, r, p.x, 0);
        if (c.depth > 0.02) {
          this.cutDepth = Math.max(this.cutDepth, c.depth);
          if (s.rapid) { this.alarm(`Collision: rapid move of T${this.tool} into the workpiece`); return 0; }
          if (this.rpm < 20) { this.alarm(`Collision: T${this.tool} touched the workpiece with the spindle stopped`); return 0; }
          if (T.dir !== this.dir && !this.warned[this.tool]) { this.warned[this.tool] = 1; this.on('warn', `T${this.tool} is cutting with the spindle turning the wrong way. It needs ${T.dir > 0 ? 'M3' : 'M4'}`, s.line); }
        }
        if (c.vol) { const kw = c.vol / h * MATERIALS[this.stock.mat].kc / 1e6; this.load += (Math.min(1.5, kw / 11) - this.load) * Math.min(1, h * 8); }
        if (c.vol && T.kind !== 'drill') { const f = detach(this.stock); if (f && f.len > 1) { if (this.fine) f.fine = detach(this.fine); this.parts++; this.on('part', '', s.line, f); } }
      }
      return dt - h;
    }
  }

  // Run a program at full speed on a copy of the blank: finds crashes, cycle time, final shape
  function dryRun(text, stockSpec) {
    const m = new Machine(new Stock(stockSpec)), c = compile(text, m.ctx()), out = { errors: c.errors.slice(), warnings: [], segs: c.segs, part: null };
    m.on = (k, msg, line, x) => { if (k === 'alarm') out.errors.push({ line, msg }); if (k === 'warn') out.warnings.push({ line, msg }); if (k === 'part') out.part = x; if (k === 'stop') m.resume = true; };
    m.run(c.segs); let n = 0;
    while (n++ < 60000) { m.tick(0.5); if (m.state === 'hold') m.state = 'run'; if (m.state !== 'run') break; }
    out.time = m.t; out.machine = m; return out;
  }

  const api = { JAW, CHUCK_R, HOME, DZ, TOOLS, MATERIALS, Stock, carve, detach, compile, parse, Machine, dryRun };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lathe = api;
})(typeof self !== 'undefined' ? self : this);
