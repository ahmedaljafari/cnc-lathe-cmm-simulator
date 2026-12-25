/* Measuring core: plans touches on a finished turned part and simulates each touch against the
   surface the lathe really cut (0.01 mm steps). No rendering, so it also runs in Node.
   CMM axes: x right, y away from the operator, z up, mm. The part stands on its cut-off end. */
(function (root) {
  'use strict';
  const BALL = 2, REACH = 40, BODY = 6.6, RAM = 128, PLATE = 890, TIP = 59.5;
  const SPHERE = { x: -130, y: -265, z: 940.33, r: 12.5 }, PARK = [0, 165, 1112], OFFSET = [0.23, -0.17];

  // part cut from the lathe (fine arrays) -> profile by height above its base
  class Part {
    constructor(p) {
      this.dz = p.dz; let a = 0, b = p.n - 1; while (a < p.n && !(p.outer[a] > 0)) a++; while (b > a && !(p.outer[b] > 0)) b--;
      this.ro = p.outer.slice(a, b + 1); this.ri = p.inner.slice(a, b + 1); this.n = this.ro.length; this.x0 = a * p.dz; this.H = (this.n - 1) * p.dz;
    }
    span(h0, h1) { return [Math.max(0, Math.ceil(h0 / this.dz)), Math.min(this.n - 1, Math.floor(h1 / this.dz))]; }
    // ball centre radius when it touches from outside / from inside the bore, at height h
    out(h) { let m = 0; const [a, b] = this.span(h - BALL, h + BALL); for (let i = a; i <= b; i++) { const d = i * this.dz - h; m = Math.max(m, this.ro[i] + Math.sqrt(BALL * BALL - d * d)); } return m; }
    in(h) { let m = 1e9; const [a, b] = this.span(h - BALL, h + BALL); for (let i = a; i <= b; i++) { const d = i * this.dz - h; m = Math.min(m, this.ri[i] - Math.sqrt(BALL * BALL - d * d)); } return m; }
    // ball centre height when it comes down at radius r
    down(r) { let m = 0; for (let i = this.n - 1; i >= 0; i--) { const h = i * this.dz; if (h + BALL < m) break; const d = Math.max(0, r - this.ro[i], this.ri[i] - r); if (d < BALL) m = Math.max(m, h + Math.sqrt(BALL * BALL - d * d)); } return m; }
    // is there room for ball, shank, probe body and ram at radius r, height h?
    clear(r, h, gap = 0.3) {
      for (let i = Math.max(0, Math.ceil((h - BALL) / this.dz)); i < this.n; i++) {
        const u = i * this.dz - h, w = u < BALL ? Math.sqrt(Math.max(0, BALL * BALL - u * u)) - 0.05 : (u < REACH ? 1.1 : u < RAM ? BODY : 32) + gap;
        if (w <= 0) continue; // the ball itself may touch
        if (r + w > this.ri[i] && r - w < this.ro[i] && this.ro[i] > 0) return false;
      } return true;
    }
  }

  const fit = (P) => { // least squares circle
    let sx = 0, sy = 0; const n = P.length; for (const p of P) { sx += p[0]; sy += p[1]; } sx /= n; sy /= n;
    let a = 0, b = 0, c = 0, d = 0, e = 0; for (const p of P) { const u = p[0] - sx, v = p[1] - sy, w = u * u + v * v; a += u * u; b += u * v; c += v * v; d += u * w; e += v * w; }
    const k = 2 * (a * c - b * b), u = (d * c - e * b) / k, v = (e * a - d * b) / k, x = sx + u, y = sy + v, r = P.map((p) => Math.hypot(p[0] - x, p[1] - y)), m = r.reduce((s, q) => s + q, 0) / n;
    return { x, y, r: m, round: Math.max(...r) - Math.min(...r) };
  };
  const NAME = { od: (f) => `Diameter ${f.nom}, ${-f.z} mm down`, id: (f) => `Bore ${f.nom}`, len: () => 'Overall length', dep: (f) => `Shoulder, ${f.nom} mm down`, con: () => 'Concentricity' };

  /* Builds the whole measuring run: segs [{t, d, pts, ease, touch?, group}], touches and results. */
  function plan(piece, draw, seed = 7) {
    let sd = seed; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, noise = () => (rnd() + rnd() - 1) * 0.0015;
    const P = new Part(piece), C = [OFFSET[0], OFFSET[1]], segs = [], touches = [], groups = [], rows = [];
    let t = 0, at = [...PARK], g = -1, ctr = [0, 0], top = PLATE + P.H;
    const group = (name) => { groups.push({ t, name }); g = groups.length - 1; };
    const path = (pts, v, o = {}) => { let L = 0, a = at; for (const p of pts) { L += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]); a = p; } if (L < 1e-6) return; const d = L / v + (o.slow ? 0 : 0.18); segs.push({ t, d, pts: [at, ...pts], L, slow: !!o.slow, g }); t += d; at = a; };
    const fast = (...pts) => path(pts, 160), slow = (p) => path([p], 9, { slow: true });
    const nomTop = Math.max(...draw.filter((f) => f.k === 'len').map((f) => PLATE + f.nom), PLATE + P.H), SAFE = Math.min(1118, nomTop + 14);
    const mark = (q, fid, surf) => { touches.push({ t, p: surf, fid, g }); return q; };
    const arc = (r, a0, a1, z) => { const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.2)), o = []; for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([ctr[0] + r * Math.cos(a), ctr[1] + r * Math.sin(a), z]); } return o; };
    // travel along direction from A until the ball touches the part; null if it reaches the end first
    const hit = (A, dir, max) => { for (let s = 0, step = 0.02; s <= max; s += step) { const x = A[0] + dir[0] * s - C[0], y = A[1] + dir[1] * s - C[1], r = Math.hypot(x, y); if (dir.lim(r)) return s; } return null; };

    group('Calibrate the ball on the sphere');
    { const S = SPHERE, q = S.r + BALL; fast([S.x, S.y, 1112]); fast([S.x, S.y, S.z + q + 6]); slow([S.x, S.y, S.z + q]); mark(0, 'cal', [S.x, S.y, S.z + S.r]); fast([S.x, S.y, S.z + q + 6]);
      for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), w = q + 5; fast([S.x + c * w, S.y + s * w, S.z + q + 6], [S.x + c * w, S.y + s * w, S.z]); slow([S.x + c * q, S.y + s * q, S.z]); mark(0, 'cal', [S.x + c * S.r, S.y + s * S.r, S.z]); fast([S.x + c * w, S.y + s * w, S.z], [S.x + c * w, S.y + s * w, S.z + q + 6]); }
      fast([S.x, S.y, 1112]); }

    // ring of side touches at height h; returns circle or an error text
    const ring = (h, nom, n, fid, bore) => {
      if (!(h >= BALL + 0.3)) return 'The part is too short';
      const z = PLATE + h, R0 = bore ? 0 : nom / 2 + BALL + 4, lim = bore ? P.in(h) : P.out(h), pts = [];
      if (bore ? !P.clear(0, h, 0) : !P.clear(R0 - 0.5, h)) return 'The probe cannot get in';
      if (bore) { fast([ctr[0], ctr[1], SAFE]); fast([ctr[0], ctr[1], z]); }
      else { fast([ctr[0], ctr[1] - R0, SAFE]); fast([ctr[0], ctr[1] - R0, z]); }
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + i * 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a), A = [ctr[0] + R0 * c, ctr[1] + R0 * s, z];
        if (i && !bore) fast(...arc(R0, a - 2 * Math.PI / n, a, z));
        const dir = bore ? [c, s] : [-c, -s]; dir.lim = bore ? (r) => r >= lim : (r) => r <= lim;
        let d = hit(A, dir, bore ? nom / 2 + 3 : 9); if (d === null) { fast([at[0], at[1], SAFE]); return 'No surface where the drawing says'; }
        { let lo = Math.max(0, d - 0.02), hi = d; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2, r = Math.hypot(A[0] + dir[0] * m - C[0], A[1] + dir[1] * m - C[1]); if (dir.lim(r)) hi = m; else lo = m; } d = hi; }
        const q = [A[0] + dir[0] * d, A[1] + dir[1] * d, z], pre = Math.max(0, d - 3); if (bore && pre) fast([A[0] + dir[0] * pre, A[1] + dir[1] * pre, z]);
        slow(q); const e = noise(), k = BALL + e; pts.push([q[0] + dir[0] * k, q[1] + dir[1] * k]); mark(q, fid, [q[0] + dir[0] * BALL, q[1] + dir[1] * BALL, z]); fast(A);
      }
      fast([at[0], at[1], SAFE]); return fit(pts);
    };
    const face = (r, guess, n, fid) => { // touches from above
      if (guess < 0) return 'The part is too short'; const hs = [], lim = P.down(r), z1 = PLATE + guess + BALL + 4; if (!P.clear(r, lim, 0.2)) return 'The probe cannot get in';
      const k = r < 0.5 ? 1 : n; fast([ctr[0] + r, ctr[1], SAFE]); fast([ctr[0] + r, ctr[1], z1]);
      for (let i = 0; i < k; i++) {
        const a = i * 2 * Math.PI / k, x = ctr[0] + r * Math.cos(a), y = ctr[1] + r * Math.sin(a); if (i) fast(...arc(r, a - 2 * Math.PI / k, a, z1));
        const c = P.down(Math.hypot(x - C[0], y - C[1])), z = PLATE + c; if (z > z1 || z < z1 - 12) { fast([at[0], at[1], SAFE]); return 'No surface where the drawing says'; }
        slow([x, y, z]); hs.push(z - BALL + noise() - PLATE); mark(0, fid, [x, y, z - BALL]); fast([x, y, z1]);
      }
      fast([at[0], at[1], SAFE]); return hs.reduce((a, b) => a + b, 0) / hs.length;
    };

    const L = draw.find((f) => f.k === 'len'), nomH = L ? L.nom : P.H, first = draw.findIndex((f) => f.k === 'od'), F = draw[first], res = [];
    group('Find the part');
    const f0 = ring(nomH + F.z, F.nom, 4, 'find'); if (typeof f0 === 'object') ctr = [f0.x, f0.y];
    const topR = L ? L.r : Math.max(0, P.ri[P.n - 1] + 2.5), h0 = face(topR, nomH, 4, 'find'); const Hm = typeof h0 === 'number' ? h0 : nomH; top = Hm;
    draw.forEach((f, i) => {
      const name = NAME[f.k](f); group(name); let val, err = '', extra = {};
      if (f.k === 'con') { const a = res[f.a], b = res[f.b]; if (a && b) val = 2 * Math.hypot(a.x - b.x, a.y - b.y); else err = 'Needs both circles'; t += 0.3; segs.push({ t: t - 0.3, d: 0.3, pts: [at, at], L: 0, g }); }
      else if (f.k === 'od' || f.k === 'id') { const c = ring(top + f.z, f.nom, 8, i, f.k === 'id'); if (typeof c === 'string') err = c; else { res[i] = c; val = c.r * 2; extra.round = c.round; } }
      else { const h = face(f.r, f.k === 'len' ? nomH : top + f.z, 4, i); if (typeof h === 'string') err = h; else val = f.k === 'len' ? h : top - h; }
      const dev = val === undefined ? null : val - (f.nom || 0);
      rows.push({ t, i, name, nom: f.nom, tol: f.tol, val, dev, err, ok: !err && Math.abs(dev) <= f.tol, tool: f.t, k: f.k, z: f.z, ...extra });
    });
    group('Done'); fast([at[0], at[1], 1112]); fast(PARK);
    return { segs, touches, groups, rows, end: t, part: P, pass: rows.every((r) => r.ok), top, off: OFFSET };
  }

  // ball centre at time t
  function pose(R, t) {
    let lo = 0, hi = R.segs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (R.segs[m].t <= t) lo = m; else hi = m - 1; }
    const s = R.segs[lo]; let u = Math.max(0, Math.min(1, (t - s.t) / s.d)); if (!s.slow) u = u * u * (3 - 2 * u); let l = u * s.L;
    for (let i = 1; i < s.pts.length; i++) { const a = s.pts[i - 1], b = s.pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (l <= d || i === s.pts.length - 1) { const k = d ? Math.min(1, l / d) : 1; return { p: a.map((q, j) => q + (b[j] - q) * k), slow: s.slow }; } l -= d; }
    return { p: s.pts[0], slow: s.slow };
  }
  const api = { plan, pose, Part, PLATE, TIP, BALL, PARK, SPHERE, OFFSET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CMM = api;
})(typeof self !== 'undefined' ? self : this);
