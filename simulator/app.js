/* Page logic: scene, controls, readouts. */
{
  const $ = (i) => document.getElementById(i), L = Lathe, KEY = 'machining-cell-1';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let S = { sample: 'hub', text: SAMPLES.hub.code, stock: { ...SAMPLES.hub.stock }, view: 'Lathe inside', speed: 4, path: true, auto: true, wear: 0 };
  const m = new L.Machine(new L.Stock(S.stock));
  m.exact = true; m.setStock(m.stock);
  let cmm3 = null; const q = { st: 'empty', R: null, t: 0, u: 0, piece: null, n: 0, next: null };
  let scene3 = null, segs0 = [], errLine = -1, dirtyProg = true, manual = false, fast = false, stopAll = false;

  /* ---------- messages ---------- */
  const say = (t, c = '') => { if (fast) return; const p = document.createElement('p'); p.className = c; p.textContent = t; $('msg').prepend(p); while ($('msg').children.length > 60) $('msg').lastChild.remove(); };
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  /* ---------- program editor ---------- */
  const code = $('code'), LH = 21;
  const gutter = () => { $('gut').textContent = code.value.split('\n').map((_, i) => i + 1).join('\n'); };
  const mark = (line, bad) => { const h = $('hl'); h.style.display = line < 0 ? 'none' : 'block'; h.className = bad ? 'bad' : ''; h.dataset.l = line; place(); };
  const place = () => { const h = $('hl'); h.style.transform = `translateY(${6 + (+h.dataset.l || 0) * LH - code.scrollTop}px)`; $('gut').scrollTop = code.scrollTop; };
  const reveal = (line) => { const y = line * LH; if (y < code.scrollTop + LH || y > code.scrollTop + code.clientHeight - 4 * LH) code.scrollTop = Math.max(0, y - code.clientHeight / 3); };
  code.addEventListener('scroll', place);
  let timer; code.addEventListener('input', () => { S.text = code.value; dirtyProg = true; gutter(); mark(-1); clearTimeout(timer); timer = setTimeout(() => check(true), 700); save(); });

  function check(quiet) {
    const r = L.dryRun(S.text, S.stock); dirtyProg = false; segs0 = r.segs; errLine = r.errors.length ? r.errors[0].line : -1;
    $('est').textContent = r.errors.length ? 'has a problem' : `about ${clock(r.time)}`;
    if (scene3 && m.state === 'idle') scene3.setPath(segs0, { mx: L.HOME.x, mz: L.HOME.z, tool: 1 });
    if (r.errors.length) { const e = r.errors[0]; mark(e.line, true); if (!quiet) reveal(e.line); say(`Line ${e.line + 1}: ${e.msg}`, 'bad'); }
    else { if (m.state === 'idle') mark(-1); if (!quiet) say(`Program check: no problems. Cycle time about ${clock(r.time)}.`, 'ok'); for (const w of r.warnings) say(`Line ${w.line + 1}: ${w.msg}.`); }
    return r;
  }

  /* ---------- machine events ---------- */
  m.on = (k, msg, line, x) => {
    if (k === 'alarm') { say(`${line >= 0 && !manual ? `Line ${line + 1}: ` : ''}${msg}. Press Reset.`, 'bad'); if (!manual) { mark(line, true); reveal(line); } }
    if (k === 'warn') say(msg + '.');
    if (k === 'tool') say(`Tool change: T${x} ${L.TOOLS[x].name.toLowerCase()}, ${L.TOOLS[x].spec}`);
    if (k === 'stop') say('Program stop. Press Cycle start to go on.');
    if (k === 'part') { say(`Part cut off, ${(x.fine ? new CMM.Part(x.fine).H : x.len).toFixed(2)} mm long.`, 'ok'); if (scene3) scene3.dropPart(x); q.next = { piece: x, wait: 1.6 }; }
    if (k === 'done') { if (!manual) { say(`Program finished in ${clock(m.t)} of machine time.`, 'ok'); m.finished = true; if (m.stock.tail && m.stock.cut) q.next = { piece: unload(), wait: 0.5 }; } mark(-1); manual = false; }
  };
  // a part that was not cut off is taken out of the chuck whole
  function unload() {
    const cp = (s) => { const p = { n: s.n, dz: s.dz, pitch: s.pitch, mat: s.mat, len: s.len, mid: s.len / 2 }; for (const k of ['outer', 'inner', 'thr', 'fin']) { p[k] = s[k].slice(); s[k].fill(0); } s.dirty = true; return p; };
    const p = cp(m.stock); p.fine = cp(m.fine); m.parts++; say('Shaft taken out of the chuck.', 'ok'); return p;
  }
  /* ---------- measuring machine ---------- */
  function measure(piece) {
    if (!piece || !piece.fine) return say('There is no finished part to measure yet.', 'bad');
    q.piece = piece; q.draw = SAMPLES[S.sample].draw; q.title = SAMPLES[S.sample].title; q.R = CMM.plan(piece.fine, q.draw, 7 + 13 * ++q.n); q.t = 0; q.u = 0; q.st = 'carry'; q.mat = piece.mat; q.shown = -1;
    if (cmm3) { cmm3.take(piece, scene3.pickUp(piece), q.R.part); cmm3.setRun(null); if (S.auto) view('Both machines'); }
    say(`${q.title}: moved to the measuring machine.`); rows();
  }
  function cell(dt) { // simulated seconds
    if (q.next && !S.auto) { q.last = q.next.piece; q.next = null; }
    if (q.next && (q.next.wait -= dt / Math.max(1, S.speed)) <= 0 && (q.st === 'empty' || q.st === 'done')) { const p = q.next.piece; q.next = null; q.last = p; measure(p); }
    if (q.st === 'carry') { q.u += dt / Math.max(1, S.speed) / 4.2; if (cmm3) cmm3.carry(Math.min(1, q.u)); if (q.u >= 1) { q.st = 'run'; if (cmm3) { cmm3.setRun(q.R); if (S.auto) view('Measuring'); } } }
    else if (q.st === 'run') { q.t += dt / Math.max(1, S.speed / 4); if (q.t >= q.R.end) { q.t = q.R.end; q.st = 'done'; const bad = q.R.rows.filter((r) => !r.ok).length; say(q.R.pass ? 'Measured: every size is inside its tolerance. Pass.' : `Measured: ${bad} of ${q.R.rows.length} sizes outside the tolerance. Fail.`, q.R.pass ? 'ok' : 'bad'); } }
    const s = q.R ? q.R.rows.filter((r) => q.st !== 'carry' && r.t <= q.t).length : 0; if (s + q.st !== q.shown) { q.shown = s + q.st; rows(); }
  }
  const worn = () => q.R && q.st === 'done' ? q.R.rows.filter((r) => r.tool === 2 && r.k === 'od' && !r.err) : [];
  function rows() {
    const tb = $('mrows'), d = q.R ? q.R.rows.slice(0, 1e9) : []; tb.replaceChildren();
    for (const r of d) {
      const on = q.st !== 'carry' && r.t <= q.t, tr = tb.insertRow(), c = (t, k) => { const x = tr.insertCell(); x.textContent = t; if (k) x.className = k; };
      c(r.name); c(r.k === 'con' ? `max ${r.tol}` : `${r.nom} ± ${r.tol}`); c(!on ? '' : r.err ? '–' : r.val.toFixed(3)); c(!on ? '' : r.ok ? 'OK' : 'Out', on ? (r.ok ? 'ok' : 'bad') : ''); if (on && r.err) { tr.title = r.err; tr.cells[2].textContent = 'not reached'; }
    }
    const v = $('verdict'); v.textContent = { empty: 'No part yet. Cut one, and it comes here by itself.', carry: 'Part on its way', run: 'Measuring', done: q.R && q.R.pass ? 'Pass' : 'Fail' }[q.st]; v.className = q.st === 'done' ? (q.R.pass ? 'ok' : 'bad') : '';
    const w = worn(), dv = w.map((r) => r.dev), off = w.length ? -dv.reduce((a, d) => a + d, 0) / w.length : 0, wearLike = w.length > 0 && Math.max(...dv) - Math.min(...dv) <= 0.03 && Math.abs(off) > 0.02 && Math.abs(off) <= 0.3, bad = q.st === 'done' && !q.R.pass;
    $('fix').hidden = !(bad && wearLike); $('hint').textContent = bad && !wearLike ? 'This does not look like tool wear. Check the program and the blank against the drawing.' : ''; $('fix').textContent = `Correct T2 by ${off < 0 ? '−' : '+'}${Math.abs(off).toFixed(3)} mm and cut again`; $('fix').dataset.v = off;
    $('mhow').hidden = q.st !== 'empty';
  }
  const setWear = (v) => { S.wear = v; m.wear = { 2: v }; $('wear').value = String(v); $('offs').textContent = m.offs[2] ? `T2 offset now ${m.offs[2] > 0 ? '+' : '−'}${Math.abs(m.offs[2]).toFixed(3)} mm` : ''; };
  // side view of the part with its touches, for the panel and the machine's own screen
  function sheet(g, W, H, ink, dim, big) {
    if (!q.R) return; const P = q.R.part, k = Math.min(W * 0.9 / P.H, H * 0.84 / (2 * (P.rmax = P.rmax || Math.max(...P.ro)))), X = (h) => W / 2 + (P.H / 2 - h) * -k, Y = (r) => H / 2 - r * k, st = Math.max(1, Math.round(0.2 / P.dz));
    g.fillStyle = { steel: '#a9b8bf', aluminium: '#c3cbce', brass: '#d9b04e' }[q.mat]; for (const s of [-1, 1]) { g.beginPath(); for (let i = 0; i < P.n; i += st) g.lineTo(X(i * P.dz), Y(s * P.ro[i])); g.lineTo(X(P.H), Y(s * P.ro[P.n - 1])); for (let i = P.n - 1; i >= 0; i -= st) g.lineTo(X(i * P.dz), Y(s * P.ri[i])); g.fill(); }
    g.strokeStyle = dim; g.lineWidth = big ? 2 : 1; g.setLineDash([10, 4, 3, 4]); g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke(); g.setLineDash([]);
    if (q.st === 'carry') return; g.fillStyle = '#e5381a'; for (const t of q.R.touches) { if (t.t > q.t) break; if (t.fid === 'cal') continue; const x = t.p[0] - CMM.OFFSET[0], y = t.p[1] - CMM.OFFSET[1]; g.beginPath(); g.arc(X(t.p[2] - CMM.PLATE), Y(-y || 0) + 0 * x, big ? 7 : 2.6, 0, 7); g.fill(); }
  }
  function board(g, W, H) {
    g.fillStyle = '#f3f6f4'; g.fillRect(0, 0, W, H); g.fillStyle = '#0e5a5e'; g.fillRect(0, 0, W, 84); g.fillStyle = '#fff'; g.font = '700 44px Barlow, Arial'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(q.title || 'Waiting for a part', 36, 44); if (!q.R) return;
    g.save(); g.translate(20, 100); sheet(g, 720, 400, '#111', '#6b7c79', true); g.restore(); g.font = '600 34px Barlow, Arial'; g.fillStyle = '#10201f'; const gr = q.st === 'run' ? q.R.groups.filter((x) => x.t <= q.t).pop().name : q.st === 'carry' ? 'Part on its way' : 'Finished'; g.fillText(gr, 36, 548);
    const n = q.st === 'carry' ? 0 : q.R.touches.filter((t) => t.t <= q.t).length; g.font = '500 30px Barlow, Arial'; g.fillStyle = '#516361'; g.fillText(`Touches ${n} of ${q.R.touches.length}`, 36, 600); g.fillStyle = '#d3dad6'; g.fillRect(36, 636, 690, 14); g.fillStyle = '#0e5a5e'; g.fillRect(36, 636, 690 * n / q.R.touches.length, 14); g.font = '500 24px Barlow, Arial'; g.fillStyle = '#516361'; g.fillText('Simulated values', 36, 696);
    q.R.rows.forEach((r, i) => { const y = 140 + i * 74, on = q.st !== 'carry' && r.t <= q.t; g.textAlign = 'left'; g.font = '500 27px Barlow, Arial'; g.fillStyle = '#516361'; g.fillText(r.name, 770, y); if (on) { g.font = '700 32px Barlow, Arial'; g.fillStyle = r.ok ? '#1b6e40' : '#c5341a'; g.fillText(r.err ? 'not reached' : r.val.toFixed(3), 770, y + 33); g.textAlign = 'right'; g.fillText(r.ok ? 'OK' : 'Out', 1205, y + 33); } });
    if (q.st === 'done') { g.fillStyle = q.R.pass ? '#1f7f49' : '#c8281a'; g.fillRect(770, 610, 435, 100); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 64px Barlow, Arial'; g.fillText(q.R.pass ? 'PASS' : 'FAIL', 987, 664); g.textAlign = 'left'; }
  }
  const newBlank = (quiet) => { m.setStock(new L.Stock(S.stock)); if (!S.stock.tail) m.tail = 0; m.finished = false; if (scene3) scene3.setStock(m.stock); if (!quiet) say(`New ${S.stock.mat} blank, ø${S.stock.d} × ${S.stock.stick} mm.`); };
  const toHome = () => { m.reset(); m.mx = L.HOME.x; m.mz = L.HOME.z; };

  function start() {
    if (m.state === 'alarm') return say('Press Reset first.', 'bad');
    if (m.state === 'hold') { if (scene3 && scene3.doorOpen) door(false); m.state = 'run'; return; }
    if (m.state === 'run') return;
    if (m.stock.cut) { toHome(); newBlank(); } // clear the tool before a fresh blank goes in
    const c = L.compile(S.text, m.ctx());
    if (c.errors.length) { const e = c.errors[0]; mark(e.line, true); reveal(e.line); return say(`Line ${e.line + 1}: ${e.msg}`, 'bad'); }
    if (!c.segs.length) return say('The program is empty.', 'bad');
    manual = false; if (scene3) { scene3.setPath(c.segs, m); if (S.auto && ['Measuring', 'Probe', 'CMM screen'].includes(S.view) && q.st !== 'run' && q.st !== 'carry') view('Lathe inside'); if (scene3.doorOpen) door(false); }
    say('Cycle started.'); m.run(c.segs);
  }
  function door(open) { if (open && m.state === 'run') return say('The door stays shut while a program runs. Use Feed hold first.'); if (scene3) scene3.doorOpen = open; $('door').setAttribute('aria-pressed', open); $('door').textContent = open ? 'Door open' : 'Door shut'; }
  function block(text) {
    if (m.state !== 'idle') return say('Manual moves need the program stopped. Press Reset first.', 'bad');
    const c = L.compile(text, Object.assign(m.ctx(), { f: 0.2 })); if (c.errors.length) return say(c.errors[0].msg, 'bad'); if (!c.segs.length) return;
    manual = true; const t = m.t; m.run(c.segs); m.t = t;
  }
  $('start').onclick = start;
  $('auto').onchange = (e) => { S.auto = e.target.checked; save(); };
  $('wear').onchange = (e) => { setWear(+e.target.value); say(S.wear ? `T2 now cuts ${S.wear.toFixed(2)} mm too big, as a worn edge does.` : 'T2 has a sharp edge again.'); if (!S.wear) { m.offs = {}; setWear(0); } save(); };
  $('fix').onclick = (e) => { m.offs = { 2: (m.offs[2] || 0) + +e.currentTarget.dataset.v }; setWear(S.wear); say(`T2 offset corrected by ${(+e.currentTarget.dataset.v).toFixed(3)} mm.`, 'ok'); if (m.state === 'idle') { start(); if (scene3) view('Lathe inside'); } else say('The lathe is busy. Its next cuts use the new offset.'); };
  $('again').onclick = () => { if (q.last && q.last !== q.piece && q.st !== 'run' && q.st !== 'carry') measure(q.last); else if (q.st === 'done') { q.t = 0; q.st = 'run'; q.shown = -1; if (scene3) view('Measuring'); } };
  $('hold').onclick = () => { if (m.state === 'run') { m.state = 'hold'; say('Feed hold.'); } };
  $('estop').onclick = () => { stopAll = true; m.seg = null; m.alarm('Emergency stop'); };
  $('reset').onclick = () => { stopAll = false; m.reset(); manual = false; mark(-1); say('Reset.'); if (errLine >= 0) mark(errLine, true); };
  $('single').onclick = (e) => { m.single = !m.single; e.currentTarget.setAttribute('aria-pressed', m.single); };
  $('door').onclick = () => { if (scene3 && cut) setCut(false); door(!(scene3 && scene3.doorOpen)); };
  $('check').onclick = () => check(false);
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(S.text); say('Program copied.'); } catch { code.select(); say('Copy was blocked. The program is selected, press Ctrl C.'); } };
  $('home').onclick = () => block(m.tailOn ? 'G28 U0\nG28 W0' : 'G28 U0 W0');
  $('mdi').onsubmit = (e) => { e.preventDefault(); if ($('mt').value.trim()) block($('mt').value); };
  document.querySelectorAll('[data-j]').forEach((b) => { b.onclick = () => { const [x, z] = b.dataset.j.split(',').map(Number), k = parseFloat($('inc').value); block(`G98 G1 U${(x * k * 2).toFixed(3)} W${(z * k).toFixed(3)} F1500`); }; });
  for (const k of ['fo', 'ro', 'so']) { const f = () => { m[k] = $(k).value / 100; $(k).nextElementSibling.value = $(k).value + '%'; }; $(k).oninput = f; f(); }
  $('play').innerHTML = [1, 4, 10, 30].map((v) => `<button data-v="${v}">${v}×</button>`).join('');
  const speed = (v) => { S.speed = v; $('play').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.v === v)); save(); };
  $('play').onclick = (e) => { if (e.target.dataset.v) speed(+e.target.dataset.v); };

  /* ---------- samples and blank ---------- */
  $('sample').innerHTML = Object.entries(SAMPLES).map(([k, s]) => `<option value="${k}">${s.title}</option>`).join('');
  const fields = () => { $('sd').value = S.stock.d; $('sl').value = S.stock.stick; $('sm').value = S.stock.mat; $('st').value = S.stock.tail ? 1 : 0; };
  const loadSample = (k) => { S.sample = k; S.text = SAMPLES[k].code; S.stock = { ...SAMPLES[k].stock }; code.value = S.text; code.scrollTop = 0; gutter(); fields(); toHome(); m.tailOn = false; m.tail = 0; m.parts = 0; m.t = 0; newBlank(true); q.next = null; q.last = null; mark(-1); say(`Loaded "${SAMPLES[k].title}" with its blank.`); check(false); save(); };
  $('sample').onchange = (e) => loadSample(e.target.value);
  $('revert').onclick = () => loadSample(S.sample);
  $('blank').onclick = () => {
    const c = (v, a, b, d) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : d));
    S.stock = { d: c(parseFloat($('sd').value), 20, 70, 60), stick: c(parseFloat($('sl').value), 40, 180, 95), mat: $('sm').value, tail: $('st').value === '1' };
    fields(); toHome(); m.tailOn = false; newBlank(); check(false); save();
  };

  /* ---------- section view ---------- */
  const sec = $('sec'); let hover = null;
  sec.addEventListener('pointermove', (e) => { hover = e.offsetX; }); sec.addEventListener('pointerleave', () => { hover = null; $('dia').textContent = ''; });
  function section() {
    const W = sec.clientWidth, H = sec.clientHeight; if (!W) return; const d = devicePixelRatio || 1; if (sec.width !== Math.round(W * d)) { sec.width = W * d; sec.height = H * d; }
    const g = sec.getContext('2d'), s = m.stock, cs = getComputedStyle(sec), ink = cs.color; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    const k = Math.min((W - 20) / (s.len + 6), (H - 10) / s.d), X = (i) => 6 + i * L.DZ * k, y = H / 2, dim = getComputedStyle(document.querySelector('h2 span')).color;
    g.fillStyle = dim; g.globalAlpha = 0.35; g.fillRect(0, 0, 6 + L.JAW * k, y - s.d / 2 * k - 1); g.fillRect(0, y + s.d / 2 * k + 1, 6 + L.JAW * k, H); g.globalAlpha = 1;
    g.fillStyle = { steel: '#8fa3ad', aluminium: '#b4bec2', brass: '#d0a23a' }[s.mat];
    for (const q of [-1, 1]) { g.beginPath(); for (let i = 0; i < s.n; i++) g.lineTo(X(i), y + q * (s.outer[i] - (s.thr[i] && i % 7 < 4 ? s.thr[i] : 0)) * k); for (let i = s.n - 1; i >= 0; i--) g.lineTo(X(i), y + q * Math.min(s.inner[i], s.outer[i]) * k); g.fill(); }
    g.strokeStyle = dim; g.setLineDash([8, 3, 2, 3]); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]);
    const p = m.tip, tx = 6 + p.x * k, ty = y - p.r * k; if (tx < W && ty > 0) { g.fillStyle = '#e5482d'; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + 7, ty - 9); g.lineTo(tx, ty - 9); g.fill(); }
    if (hover !== null) { const i = Math.round((hover - 6) / k / L.DZ); g.strokeStyle = ink; g.beginPath(); g.moveTo(hover, 0); g.lineTo(hover, H); g.stroke(); $('dia').textContent = s.outer[i] > 0 ? `Z ${(i * L.DZ - s.zero).toFixed(1)}: ø${(s.outer[i] * 2).toFixed(2)}${s.inner[i] > 0 ? `, bore ø${(s.inner[i] * 2).toFixed(2)}` : ''}` : ''; }
  }

  /* ---------- tool list, tabs, views ---------- */
  $('tools').querySelector('ol').innerHTML = Object.entries(L.TOOLS).map(([n, t]) => `<li data-n="${n}"><b>T${n}</b><span>${t.name}</span><i>${t.spec}</i></li>`).join('');
  const panes = [...document.querySelectorAll('.pane')];
  $('tabs').innerHTML = panes.map((p, i) => `<button role="tab" id="tab${i}" aria-controls="${p.id}">${p.dataset.t}</button>`).join('');
  const tab = (i) => { panes.forEach((p, k) => { p.classList.toggle('on', k === i); $('tab' + k).setAttribute('aria-selected', k === i); }); };
  panes.forEach((_, i) => { $('tab' + i).onclick = () => tab(i); }); tab(2); code.scrollTop = 0;

  // [camera, target, hide the front panels, follow: 1 lathe tool, 2 CMM probe]
  const VIEWS = {
    'Both machines': [[1750, 1500, 6900], [1330, -120, 0], false],
    Lathe: [[1500, 760, 2850], [210, -170, 0], false], 'Lathe inside': [[560, 360, 780], [130, 60, -70], true], 'Tool close-up': [[95, 80, 250], [0, 8, 0], true, true],
    Turret: [[-60, 420, 420], [250, 200, -170], true], Workpiece: [[230, 95, 330], [95, 0, 0], true], Tailstock: [[760, 260, 520], [330, 10, -30], true], Front: [[95, -130, 2700], [95, -170, 0], false],
    Measuring: [[1650, 560, 1500], [2280, 60, 0], false], Probe: [[-150, 110, 300], [0, 12, 0], false, 2], 'CMM screen': [[2860, 440, 1750], [2955, 420, 900], false]
  };
  let camera, ctl, renderer, sc, tween = null, follow = null, followT = null, light = () => {}, cut = true;
  function view(name, jump) {
    S.view = name; const [c, t, hide, fol] = VIEWS[name]; setCut(hide); const asp = Math.max(1, 1.25 / camera.aspect);
    const T = new THREE.Vector3(...t), C = new THREE.Vector3(...c).sub(T).multiplyScalar(asp).add(T); const tp = fol === 2 ? cmm3.tip : scene3.tip; if (fol) { T.add(tp); C.add(tp); }
    follow = fol ? tp.clone() : null; followT = tp; light(['Measuring', 'Probe', 'CMM screen'].includes(name) ? 2 : name === 'Both machines' ? 1 : 0); if (jump || calm) { camera.position.copy(C); ctl.target.copy(T); tween = null; } else tween = { a: camera.position.clone(), b: ctl.target.clone(), C, T, u: 0 };
    $('views').querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.w === name)); save();
  }
  const setCut = (v) => { cut = v; scene3.cutaway(v); $('vcut').setAttribute('aria-pressed', !v); };
  const setPath = (v) => { S.path = v; scene3.showPath(v); $('vpath').setAttribute('aria-pressed', v); save(); };

  /* ---------- readouts ---------- */
  const n3 = (v) => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);
  let lastLine = -2;
  function readout() {
    const w = m.work, t = m.T, s = m.seg, e = s && s.k === 'mv' ? s.end : null;
    $('wx').textContent = n3(w.x); $('wz').textContent = n3(w.z); $('mx').textContent = n3((m.mx - L.HOME.x) * 2); $('mz').textContent = n3(m.mz - L.HOME.z);
    $('gx').textContent = n3(e ? (e.mx - m.mx) * 2 : 0); $('gz').textContent = n3(e ? e.mz - m.mz : 0);
    $('rpm').textContent = (m.dir < 0 && m.rpm > 1 ? '−' : '') + Math.round(m.rpm); $('tl').textContent = `T${m.tool}`; $('cy').textContent = clock(m.t); $('pc').textContent = m.parts;
    $('fd').textContent = m.state === 'run' && e ? (s.rapid ? 'rapid' : s.perRev ? `${s.f} /rev` : `${s.f} /min`) : '0';
    const ld = Math.round(m.load * 100); $('ld').textContent = ld + '%'; $('load').firstChild.style.width = Math.min(100, ld) + '%';
    $('tools').querySelectorAll('li').forEach((l) => l.classList.toggle('on', +l.dataset.n === m.tool));
    $('hold').classList.toggle('on', m.state === 'hold'); $('start').textContent = m.state === 'hold' ? 'Continue' : 'Cycle start'; code.readOnly = m.state === 'run' || m.state === 'hold'; $('sample').disabled = false;
    if (m.state !== 'alarm' && !manual && m.line !== lastLine) { lastLine = m.line; if (m.line >= 0) { mark(m.line); if (document.activeElement !== code) reveal(m.line); } }
    const line = m.line >= 0 && !manual ? S.text.split('\n')[m.line] : ''; const stt = { idle: m.finished ? 'Finished' : 'Ready', run: 'Running', hold: 'Hold', alarm: 'Alarm' }[m.state];
    $('block').textContent = line ? `${stt}, line ${m.line + 1}: ${line.trim()}` : manual ? 'Manual move' : stt;
    if (scene3 && !cut) scene3.screen([`X ${n3(w.x).padStart(9)}`, `Z ${n3(w.z).padStart(9)}`, `S ${Math.round(m.rpm)}`, `T${m.tool} ${t.name}`], stt, { idle: '#0e5a5e', run: '#1f7f49', hold: '#a86a08', alarm: '#c8281a' }[m.state]);
    section();
    const cp = q.R && q.st !== 'carry' ? CMM.pose(q.R, q.t).p : CMM.PARK; $('mpos').textContent = `X ${cp[0].toFixed(2)}   Y ${cp[1].toFixed(2)}   Z ${(cp[2] - CMM.PLATE).toFixed(2)}`;
    $('mnow').textContent = q.st === 'run' ? `${q.R.groups.filter((x) => x.t <= q.t).pop().name}, touch ${q.R.touches.filter((t) => t.t <= q.t).length} of ${q.R.touches.length}` : ''; $('again').textContent = q.last && q.last !== q.piece ? 'Measure the new part' : 'Measure again'; $('again').disabled = !(q.st === 'done' || (q.st === 'empty' && q.last));
    if (['Measuring', 'Probe', 'CMM screen'].includes(S.view)) $('block').textContent = 'Measuring machine: ' + (q.st === 'run' ? q.R.groups.filter((x) => x.t <= q.t).pop().name : q.st === 'empty' ? 'waiting for a part' : $('verdict').textContent);
    const mc = $('msec'), W = mc.clientWidth, H = mc.clientHeight, d = devicePixelRatio || 1; mc.hidden = !q.R; if (W && q.R) { mc.width = W * d; mc.height = H * d; const g = mc.getContext('2d'); g.scale(d, d); sheet(g, W, H, '', getComputedStyle(document.querySelector('h2 span')).color); }
  }

  /* ---------- saved state ---------- */
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
  window.claude?.hot?.snapshot(() => S);
  const restore = (d) => { let q = d && d.text ? d : null; if (!q) try { q = JSON.parse(localStorage.getItem(KEY)); } catch {} if (q && typeof q.text === 'string' && SAMPLES[q.sample] && q.stock && L.MATERIALS[q.stock.mat]) { S = { ...S, ...q }; if (!VIEWS[S.view]) S.view = 'Lathe inside'; } if (['Measuring', 'Probe', 'CMM screen'].includes(S.view)) S.view = 'Lathe inside'; };

  /* ---------- scene ---------- */
  function init3d() {
    THREE.ColorManagement.legacyMode = false; // hex colours are sRGB
    const box = $('scene'); renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is missing');
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFSoftShadowMap; box.prepend(renderer.domElement);
    sc = new THREE.Scene(); camera = new THREE.PerspectiveCamera(34, 1, 20, 16000);
    // studio light boxes, baked into an environment map so metal has something to reflect
    const es = new THREE.Scene(), E = (c, i, w, h, d, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); o.position.set(x, y, z); es.add(o); };
    es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.MeshBasicMaterial({ color: 0x59605f, side: THREE.BackSide })));
    E(0xffffff, 9, 16, 0.5, 5, 0, 18, 4); E(0xffffff, 6, 16, 0.5, 4, 0, 18, -9); E(0xeaf6ff, 5, 0.5, 14, 5, -20, 6, 8); E(0xfff0e0, 4, 0.5, 12, 4, 21, 5, 6); E(0xffffff, 3, 12, 5, 0.5, 4, 8, 22); E(0x1c2222, 1, 60, 0.5, 60, 0, -14, 0);
    const pg = new THREE.PMREMGenerator(renderer); sc.environment = pg.fromScene(es, 0.02).texture; pg.dispose();
    const key = new THREE.DirectionalLight(0xfffaf0, 1.5); key.position.set(520, 1500, 1050); key.target.position.set(150, -100, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -800, right: 800, top: 800, bottom: -800, near: 200, far: 3600 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 1.2; key.shadow.radius = 3; sc.add(key, key.target);
    const lamp = new THREE.PointLight(0xf2faff, 0.55, 1500, 1.2); lamp.position.set(240, 480, -120); sc.add(lamp);
    light = (k) => { const x = [0, 1180, 2300][k], r = [800, 2100, 900][k]; key.position.set(520 + x, 1500, 1050); key.target.position.set(150 + x, -100, 0); if (k === 2) key.position.x = x - 700; Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r }); key.shadow.camera.updateProjectionMatrix(); };
    scene3 = buildMachine(THREE, sc); scene3.setStock(m.stock); cmm3 = buildCMM(THREE, sc, scene3);
    ctl = new THREE.OrbitControls(camera, renderer.domElement); ctl.enableDamping = !calm; ctl.minDistance = 60; ctl.maxDistance = 9000; ctl.maxPolarAngle = 1.75; ctl.addEventListener('start', () => { tween = null; });
    const bg = () => { const c = getComputedStyle(box).backgroundColor; sc.background = new THREE.Color(c); sc.fog = new THREE.Fog(new THREE.Color(c), 6500, 12000); const v = sc.background.getHSL({}).l; scene3.floor.color.set(v > 0.5 ? 0xa9b1ad : 0x3a4644); renderer.toneMappingExposure = v > 0.5 ? 1 : 0.86; }; bg();
    const mo = new MutationObserver(bg); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', bg);
    const size = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(size); ro.observe(box); size();
    $('views').innerHTML = Object.keys(VIEWS).map((v) => `<button data-w="${v}">${v}</button>`).join('') + '<hr><button id="vcut">Covers</button><button id="vpath">Toolpath</button>';
    $('views').onclick = (e) => { if (e.target.dataset.w) view(e.target.dataset.w); }; $('vcut').onclick = () => setCut(!cut); $('vpath').onclick = () => setPath(!S.path);
    $('wait').remove();
  }

  let last = 0, rd = 0, bd = 0, odd = false;
  function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    m.tick(dt * S.speed); if (!stopAll) cell(dt * S.speed);
    if (m.stock.dirty) { m.stock.dirty = false; scene3.updateStock(m.stock); }
    scene3.update(m, dt, 1); const cp = q.R && q.st !== 'carry' ? CMM.pose(q.R, q.t).p : CMM.PARK; cmm3.update(cp, q.st === 'carry' ? null : q.R, q.t, camera);
    if (tween) { tween.u = Math.min(1, tween.u + dt / 0.9); const k = tween.u * tween.u * (3 - 2 * tween.u); camera.position.lerpVectors(tween.a, tween.C, k); ctl.target.lerpVectors(tween.b, tween.T, k); if (tween.u === 1) tween = null; }
    if (follow) { const d = followT.clone().sub(follow); follow.copy(followT); if (tween) for (const k of ['a', 'b', 'C', 'T']) tween[k].add(d); else { camera.position.add(d); ctl.target.add(d); } }
    ctl.update(); renderer.shadowMap.needsUpdate = odd = !odd; renderer.render(sc, camera);
    if ((rd += dt) > 0.07) { rd = 0; readout(); if (++bd % 3 === 0) cmm3.screen(board); }
  }

  function boot(d) {
    restore(d); $('sample').value = S.sample; code.value = S.text; gutter(); fields(); m.setStock(new L.Stock(S.stock)); speed(S.speed);
    try { init3d(); } catch (e) { console.error(e); if ($('wait')) $('wait').textContent = 'The 3D view could not start. It needs WebGL 2 and access to cdn.jsdelivr.net.'; scene3 = null; }
    const r = check(false);
    $('auto').checked = S.auto; setWear(S.wear || 0); rows();
    if (scene3) {
      cmm3.load((mb) => { $('load3').hidden = false; $('load3').textContent = `Loading the measuring machine, ${mb.toFixed(1)} MB`; }).then(() => { $('load3').hidden = true; }).catch((e) => { console.error(e); $('load3').textContent = 'The measuring machine could not load. Results still work.'; });
      setPath(S.path);
      // open part-way through the first cuts, so there is something to see
      if (!r.errors.length) { start(); fast = true; while (m.state === 'run' && m.t < Math.min(38, r.time * 0.25)) m.tick(0.1); fast = false; if (calm && m.state === 'run') m.state = 'hold'; }
      scene3.update(m, 0, 0); view(S.view, true); requestAnimationFrame(frame);
    } else setInterval(() => { m.tick(0.1 * S.speed); if (!stopAll) cell(0.1 * S.speed); readout(); }, 100);
    readout(); window.sim = { m, S, view, start, q, cell, measure };
  }
  const go = window.claude?.hot?.ready; if (go) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data);
}
