/* The measuring machine in 3D. Its frame, bridge, carriage, ram, probe and stylus rack come from
   the person's own CMM simulator (cmm-geo.json); layers s, y, x, z move as in that page. */
function buildCMM(THREE, scene, lathe3) {
  'use strict';
  const C = CMM, ORG = new THREE.Vector3(2250, -900, 0), REF = [60.5, 12.65, 982.5];
  const root = new THREE.Group(); root.position.copy(ORG); root.rotation.x = -Math.PI / 2; scene.add(root);
  const L = {}, layer = (n) => L[n] || (root.add(L[n] = new THREE.Group()), L[n]), out = { ORG, ready: false, mid: ORG.clone().setY(100) };
  const std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const add = (p, g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  { const g = new THREE.CylinderGeometry(55, 58, 15, 64); g.rotateX(Math.PI / 2); add(root, g, std(0x5b656a, 0.8, 0.4), 0, 0, 882.5); } // locating plate for turned parts

  // lighter triangles for when the machine is far away: corners closer than 3 mm are joined
  const lods = []; let far = null;
  function light(q, nr, ix, sp) {
    const c = 3 / sp, n = q.length / 3, cell = new Float64Array(n), rep = new Uint16Array(n), seen = new Map(), o = [];
    for (let i = 0; i < n; i++) {
      cell[i] = Math.round(q[i * 3] / c) + 2048 * (Math.round(q[i * 3 + 1] / c) + 2048 * Math.round(q[i * 3 + 2] / c));
      const k = cell[i] * 125 + Math.round(nr[i * 4] / 64) + 2 + 5 * (Math.round(nr[i * 4 + 1] / 64) + 2) + 25 * (Math.round(nr[i * 4 + 2] / 64) + 2), r = seen.get(k); if (r === undefined) { seen.set(k, i); rep[i] = i; } else rep[i] = r;
    }
    for (let i = 0; i < ix.length; i += 3) { const a = ix[i], b = ix[i + 1], d = ix[i + 2]; if (cell[a] !== cell[b] && cell[b] !== cell[d] && cell[a] !== cell[d]) o.push(rep[a], rep[b], rep[d]); }
    return new THREE.BufferAttribute(new Uint16Array(o), 1);
  }
  out.load = async (progress) => {
    const r = await fetch('cmm-geo.json'); if (!r.ok) throw new Error('machine file missing');
    let txt = ''; if (r.body) { const rd = r.body.getReader(), dec = new TextDecoder(); let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; txt += dec.decode(value, { stream: true }); progress(n / 1e6); } } else txt = await r.text();
    const J = JSON.parse(txt), raw = Uint8Array.from(atob(J.data), (c) => c.charCodeAt(0)), buf = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const K = { m: [0.62, 0.42], p: [0, 0.6], r: [0.05, 0.32], c: [0, 0.12] }, up = (n) => Math.ceil(n / 4) * 4;
    for (const m of J.meta) {
      let o = m.o; const q = new Uint16Array(buf, o, m.v * 3); o += up(m.v * 6); const nr = new Int8Array(buf, o, m.v * 4); o += m.v * 4; const ix = new Uint16Array(buf, o, m.i), p = new Float32Array(m.v * 3);
      for (let i = 0; i < p.length; i++) p[i] = J.lo[i % 3] + q[i] * J.sp;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nr, 4), 3, 0, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); const lo = light(q, nr, ix, J.sp); if (lo.count) lods.push([g, g.index, lo]);
      const c = new THREE.Color(m.color), dark = c.r + c.g + c.b < 0.35, [a, b] = K[m.m]; const o3 = add(layer(m.L.replace('_g', '')), g, std(m.color, a * (dark ? 0.4 : 0.8), b)); o3.matrixAutoUpdate = true;
    }
    if (L.main) L.main.visible = true; out.ready = true; far = null;
  };

  const scr = document.createElement('canvas'); scr.width = 1240; scr.height = 740; const st = new THREE.CanvasTexture(scr); st.encoding = THREE.sRGBEncoding; st.anisotropy = 8;
  { const o = add(root, new THREE.PlaneGeometry(496, 296), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }), 680, -152.6, 1320); o.rotation.x = Math.PI / 2; o.castShadow = false; }
  out.screen = (draw) => { draw(scr.getContext('2d'), scr.width, scr.height); st.needsUpdate = true; };

  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3a16 }), 200); dots.count = 0; dots.frustumCulled = false; root.add(dots);
  const ring = add(root, new THREE.RingGeometry(3, 4.2, 40), new THREE.MeshBasicMaterial({ color: 0xff3a16, transparent: true, side: THREE.DoubleSide, depthTest: false })); ring.castShadow = false; ring.visible = false;
  out.setRun = (R) => { const m = new THREE.Matrix4(); if (R) R.touches.forEach((t, i) => dots.setMatrixAt(i, m.setPosition(...t.p))); dots.instanceMatrix.needsUpdate = true; dots.count = 0; };
  out.tip = new THREE.Vector3();
  out.update = (p, R, t, cam) => {
    const f = cam.position.distanceTo(out.mid) > (far ? 2100 : 2300); if (lods.length && f !== far) { far = f; for (const [g, a, b] of lods) g.setIndex(f ? b : a); }
    const e = [p[0] - REF[0], p[1] - REF[1], p[2] + C.TIP - REF[2]];
    if (L.y) L.y.position.y = e[1]; if (L.x) L.x.position.set(e[0], e[1], 0); for (const n of ['z', 'main']) if (L[n]) L[n].position.set(...e);
    let n = 0; if (R) while (n < R.touches.length && R.touches[n].t <= t) n++; dots.count = n; const last = n ? R.touches[n - 1] : null, age = last ? t - last.t : 9; ring.visible = age < 0.6;
    if (ring.visible) { ring.position.set(...last.p); ring.quaternion.copy(root.quaternion).invert().multiply(cam.quaternion); ring.scale.setScalar(1 + age * 3); ring.material.opacity = 1 - age / 0.6; }
    out.tip.set(p[0], p[1], p[2]).applyEuler(root.rotation).add(ORG); return n;
  };

  // the turned part: carried over in an arc, then stood on its cut-off end
  const Q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); let held = null;
  out.take = (pc, from, fine) => { // pc: coarse piece, from: {p, q} pose now
    if (held) { scene.remove(held.g); held.mesh.userData.dispose(); }
    const mesh = lathe3.stockMesh(pc.n), g = new THREE.Group(); mesh.userData.set(pc); mesh.position.x = -pc.mid; g.add(mesh); g.position.copy(from.p); g.quaternion.copy(from.q); scene.add(g);
    const end = new THREE.Vector3(C.OFFSET[0], C.PLATE + pc.mid - fine.x0, -C.OFFSET[1]).add(ORG), a = from.p.clone();
    held = { g, mesh, a, q: from.q.clone(), end, b: new THREE.Vector3(a.x + 150, 300, 1000), c: new THREE.Vector3(end.x, end.y + 420, 750), d: end.clone().setY(end.y + 330) };
  };
  out.carry = (u) => { // 0..1
    if (!held) return; const H = held, e = (x) => x * x * (3 - 2 * x), k = Math.min(1, u / 0.75), s = e(k), i = 1 - s;
    if (u < 0.75) H.g.position.set(0, 0, 0).addScaledVector(H.a, i * i * i).addScaledVector(H.b, 3 * i * i * s).addScaledVector(H.c, 3 * i * s * s).addScaledVector(H.d, s * s * s);
    else H.g.position.lerpVectors(H.d, H.end, e((u - 0.75) / 0.25));
    H.g.quaternion.slerpQuaternions(H.q, Q1, e(Math.min(1, u / 0.6)));
  };
  out.partPos = () => held ? held.g.position : null;
  out.clear = () => { if (held) { scene.remove(held.g); held.mesh.userData.dispose(); held = null; } };
  return out;
}
