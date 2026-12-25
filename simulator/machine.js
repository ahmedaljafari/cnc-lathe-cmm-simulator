/* The 3D slant-bed lathe. Units are mm. World +x runs from chuck to tailstock, +y is up,
   +z points at the operator. `slant` is tilted 45 degrees: its +y is the X axis of the
   machine (up and back), its +z faces up and forward, out of the bed. */
function buildMachine(THREE, scene) {
  'use strict';
  const L = Lathe, { JAW, HOME, DZ, TOOLS } = L, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const mat = (color, metalness, roughness, o) => new THREE.MeshStandardMaterial(Object.assign({ color, metalness, roughness }, o));
  const M = {
    white: mat(0xe9ebe6, 0.05, 0.45), petrol: mat(0x0e5a5e, 0.1, 0.42), inner: mat(0xb9c0bd, 0.35, 0.5), cast: mat(0x7d8986, 0.15, 0.6),
    steel: mat(0xb8bcc0, 1, 0.3), ground: mat(0xd6dadd, 1, 0.14), dark: mat(0x3a3f42, 0.8, 0.42), black: mat(0x15181a, 0.2, 0.6),
    rubber: mat(0x111314, 0, 0.85), gold: mat(0xe0a92e, 0.75, 0.32), carbide: mat(0x8f7bb0, 0.7, 0.35), red: mat(0xd93a22, 0.05, 0.4),
    brass: mat(0xc9a24a, 1, 0.3), cover: mat(0x9aa1a4, 0.85, 0.34), floor: mat(0x8d9490, 0, 0.9),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfd9d6, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false })
  };
  const add = (p, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const grp = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
  // box with chamfered edges, centred
  const bx = (w, h, d, c = 3) => {
    c = Math.min(c, w / 2.2, h / 2.2, d / 2.2); const s = new THREE.Shape(), a = w / 2 - c, b = h / 2 - c;
    s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelSize: c, bevelThickness: c, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -d / 2 + c); return g;
  };
  const cx = (r1, r2, len, n = 48, open) => { const g = new THREE.CylinderGeometry(r2, r1, len, n, 1, open); g.rotateZ(-Math.PI / 2); return g; }; // along +x, r1 at the left
  const lathe = (pts, n = 64) => { const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), n); g.rotateZ(-Math.PI / 2); return g; }; // [radius, x]
  const prism = (pts, depth, bevel = 0) => { // polygon in xy, extruded along z, centred
    const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, bevelOffset: -bevel }); g.translate(0, 0, -depth / 2 + bevel); return g;
  };
  const wall = (pts, t) => { const g = prism(pts.map(([z, y]) => [-z, y]), t); g.rotateY(Math.PI / 2); return g; }; // polygon in (z,y), thickness t in x
  const tube = (pts, r, n = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), n, r, 10);
  const boltG = { x: null };
  { const h = new THREE.CylinderGeometry(1, 1, 0.9, 16); h.rotateZ(-Math.PI / 2); boltG.x = h; }
  const bolt = (p, r, x, y, z, axis = 'x') => { // socket head screw
    const g = grp(p, x, y, z); const b = add(g, boltG.x, M.black); b.scale.setScalar(r); const h = add(g, new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.1, 6).rotateZ(-Math.PI / 2), M.rubber, r * 0.46);
    h.castShadow = false; if (axis === 'y') g.rotation.z = Math.PI / 2; if (axis === 'z') g.rotation.y = -Math.PI / 2; if (axis === '-x') g.rotation.y = Math.PI; if (axis === '-y') g.rotation.z = -Math.PI / 2; return g;
  };

  const root = grp(scene), slant = grp(root); slant.rotation.x = -Math.PI / 4;
  const front = grp(root), out = {};

  /* ---- bed and ways ---- */
  add(root, wall([[-20, -330], [-560, 210], [-600, 210], [-600, -860], [330, -860], [330, -640], [60, -480], [0, -400]], 880), M.cast, 320, 0, 0);
  for (const [y, w] of [[-75, 34], [40, 34], [130, 40], [390, 40]]) {
    add(slant, bx(850, w, 34, 3), M.ground, 325, y, -240); add(slant, bx(850, w + 16, 12, 2), M.dark, 325, y, -256);
  }
  add(slant, cx(14, 14, 850, 24), M.ground, 325, 260, -232); // ball screw
  for (let i = 0; i < 16; i++) for (const y of [130, 390]) bolt(slant, 6, -70 + i * 52, y, -223, 'z');

  /* ---- headstock, spindle, drive ---- */
  const head = grp(root);
  add(head, wall([[-150, -330], [-190, -120], [-190, 120], [-120, 185], [120, 185], [170, 120], [170, -130], [90, -330]], 360), M.cast, -330, 0, 0);
  for (const x of [-480, -400, -320, -240]) add(head, bx(14, 300, 366, 3), M.cast, x, 10, -10);
  add(head, lathe([[112, 0], [128, 6], [128, 26], [96, 34], [0, 34]]), M.steel, -152);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; bolt(head, 6, -121, Math.cos(a) * 113, Math.sin(a) * 113); }
  const motor = grp(head, -420, -480, 30); add(motor, bx(300, 210, 210, 14), M.petrol); for (let i = 0; i < 9; i++) add(motor, bx(8, 226, 226, 6), M.dark, -110 + i * 26);
  const belt = add(head, prism([[-105, -480], [105, -480], [112, 0], [-112, 0]], 46), M.rubber, -545, 0, 30); belt.rotation.y = Math.PI / 2;
  add(head, cx(118, 118, 50), M.dark, -545); add(motor, cx(62, 62, 50), M.dark, -125);

  /* ---- chuck, jaws, workpiece ---- */
  const spin = grp(root);
  add(spin, cx(118, 118, 8), M.steel, -574);
  add(spin, lathe([[60, -115], [70, -112], [70, -92], [90, -90], [95, -84], [95, -46], [92, -44], [92, -40], [95, -38], [95, -5], [90, 0], [32, 0], [30, -2], [30, -40], [0, -40]], 96), M.steel);
  const jaws = [];
  for (let k = 0; k < 3; k++) {
    const a = grp(spin); a.rotation.x = k * Math.PI * 2 / 3 + Math.PI / 6;
    add(a, bx(6, 66, 28, 1), M.dark, -2, 60, 0);
    for (const s of [-1, 1]) add(a, bx(3, 62, 3, 0.5), M.black, 0.6, 61, s * 16);
    const j = grp(a); jaws.push(j);
    add(j, prism([[1, 0], [JAW, 0], [JAW, 14], [22, 20], [22, 34], [12, 40], [12, 54], [1, 54]], 24, 1.2), M.steel);
    for (let i = 0; i < 7; i++) add(j, bx(1.2, 1, 24, 0.2), M.dark, 6 + i * 4.4, 0.1, 0);
    bolt(j, 5.5, 19, 27, 0); bolt(j, 5.5, 9.5, 47, 0);
    for (const s of [-1, 1]) { const q = a.rotation.x; bolt(spin, 6, -1.6, Math.cos(q + s * 0.75) * 76, Math.sin(q + s * 0.75) * 76); }
  }

  /* stock: a grid whose radius comes from a small texture, so cutting only uploads the profile */
  const TH = 80;
  function stockMesh(n) {
    const tex = new THREE.DataTexture(new Float32Array(n * 4), n, 1, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    const u = { uP: { value: tex }, uDz: { value: DZ }, uPitch: { value: 1.5 } };
    const pos = new Float32Array((n - 1) * 2 * (TH + 1) * 3), ia = [], ib = []; let q = 0;
    for (let i = 0; i < n - 1; i++) for (let k = 0; k <= TH; k++) for (let e = 0; e < 2; e++) { pos[q++] = i; pos[q++] = e; pos[q++] = k / TH * Math.PI * 2; }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < TH; k++) { const a = (i * (TH + 1) + k) * 2, b = a + 1, d = a + 2, c = a + 3; ia.push(a, d, c, a, c, b); ib.push(a, c, d, a, b, c); }
    const head = (inner) => `uniform sampler2D uP; uniform float uDz,uPitch; varying float vFin; varying vec3 vL; vec3 gP,gN;
float thr(vec4 T,float x,float a){ if(T.z<=0.) return 0.; float u=abs(fract(x/uPitch-a/6.2831853+.5)-.5)*uPitch; return max(0.,T.z-u*1.732); }
void prof(){ int i=int(position.x+.5); vec4 A=texelFetch(uP,ivec2(i,0),0),B=texelFetch(uP,ivec2(i+1,0),0);
 float x=position.x*uDz,a=position.z; bool eA=A.x<=A.y+.001,eB=B.x<=B.y+.001; float rA,rB;
 ${inner ? 'rA=A.y; rB=B.y;' : 'rA=A.x-thr(A,x,a); rB=B.x-thr(B,x+uDz,a);'}
 if(eA&&eB){rA=0.;rB=0.;} else if(eA) rA=B.y; else if(eB) rB=A.y;
 float r=position.y<.5?rA:rB,dr=rB-rA; vec2 d=vec2(cos(a),sin(a)); vec3 n=normalize(vec3(-dr,uDz*d)); gN=${inner ? '-n' : 'n'};
 gP=vec3(x+position.y*uDz,r*d); vFin=min(A.w,B.w); vL=vec3(gP.x,r,a); }\n`;
    const mk = (idx, inner) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
      const m = mat(0xffffff, 1, 0.3), c = { value: new THREE.Color() }, raw = { value: new THREE.Color() };
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u, { uC: c, uRaw: raw });
        s.vertexShader = head(inner) + s.vertexShader.replace('#include <beginnormal_vertex>', 'prof(); vec3 objectNormal=gN;').replace('#include <begin_vertex>', 'vec3 transformed=gP;');
        s.fragmentShader = `varying float vFin; varying vec3 vL; uniform vec3 uC,uRaw;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }\n` + s.fragmentShader
          .replace('#include <color_fragment>', `float sc=ns(vec2(vL.x*.16,vL.z*5.))*.6+ns(vec2(vL.x*.7,vL.z*16.))*.4;
 float ring=.94+.06*sin((vL.x+vL.y)*12.); float streak=.95+.05*ns(vec2(vL.z*9.,vL.x*.05));
 diffuseColor.rgb=mix(uRaw*(.65+.7*sc),uC*ring*streak,vFin);`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.62+.25*sc,.24,vFin);')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(.55,1.,vFin);');
      };
      m.customProgramCacheKey = () => 'stock' + inner;
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.userData = { c, raw };
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.customProgramCacheKey = () => 'sd' + inner;
      dm.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = head(inner) + s.vertexShader.replace('#include <begin_vertex>', 'prof(); vec3 transformed=gP;'); };
      o.customDepthMaterial = dm; return o;
    };
    const G = new THREE.Group(), o = mk(ia, false), i = mk(ib, true); G.add(o, i);
    G.userData.dispose = () => { tex.dispose(); for (const k of [o, i]) { k.geometry.dispose(); k.material.dispose(); } };
    G.userData.set = (s) => {
      const d = tex.image.data; for (let k = 0; k < n; k++) { d[k * 4] = s.outer[k]; d[k * 4 + 1] = s.inner[k]; d[k * 4 + 2] = s.thr[k]; d[k * 4 + 3] = s.fin[k]; }
      tex.needsUpdate = true; u.uPitch.value = s.pitch;
      const C = { steel: [0xd3d7da, 0x5e5a56], aluminium: [0xeef0f2, 0x9fa4a6], brass: [0xf0c65a, 0x8f6f34] }[s.mat];
      for (const k of [o, i]) { k.userData.c.value.set(C[0]); k.userData.raw.value.set(C[1]); }
    };
    return G;
  }
  let work = null; const pieces = [];
  out.setStock = (s) => {
    if (work) { spin.remove(work); work.userData.dispose(); }
    work = stockMesh(s.n); work.userData.set(s); spin.add(work); jaws.forEach((j) => { j.position.y = s.d / 2; });
    for (const p of pieces.splice(0)) { root.remove(p.g); p.m.userData.dispose(); }
    chips.clear();
  };
  out.stockMesh = stockMesh;
  // hand a finished part over: from the tray, or straight out of the chuck
  out.pickUp = (p) => {
    const i = pieces.findIndex((q) => q.src === p), q = new THREE.Quaternion(), v = new THREE.Vector3(p.mid, 0, 0);
    if (i >= 0) { const c = pieces.splice(i, 1)[0]; v.copy(c.g.position); q.copy(c.g.quaternion); root.remove(c.g); c.m.userData.dispose(); } return { p: v, q };
  };
  out.updateStock = (s) => work.userData.set(s);
  out.dropPart = (p) => {
    const m = stockMesh(p.n), g = grp(root); m.userData.set(p); m.position.x = -p.mid; m.rotation.x = spin.rotation.x; g.add(m); g.position.x = p.mid;
    let r = 0; for (const v of p.outer) r = Math.max(r, v); pieces.push({ src: p, g, m, v: V(25, 0, 60), w: V(2.5, 0.2, -0.7), r, still: false });
    while (pieces.length > 4) { const q = pieces.shift(); root.remove(q.g); q.m.userData.dispose(); }
  };

  /* ---- tailstock ---- */
  const tail = grp(root);
  add(tail, lathe([[0, 0], [14, 24], [14, 34], [27, 36], [27, 52], [22, 54], [22, 100]]), M.ground);
  add(tail, lathe([[30, 0], [48, 4], [55, 10], [55, 118], [50, 124], [0, 124]]), M.white, 88);
  add(tail, cx(34, 34, 22), M.dark, 218); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; bolt(tail, 4, 92, Math.cos(a) * 41, Math.sin(a) * 41); }
  { const t = grp(tail, 150, 0, 0); t.rotation.x = -Math.PI / 4; add(t, prism([[-60, -60], [60, -60], [46, 20], [-46, 20]], 170, 5), M.white, 0, 0, -92).rotation.set(Math.PI / 2, 0, 0);
    add(t, bx(140, 168, 40, 5), M.petrol, 0, -18, -203); for (const y of [-85, 48]) for (const x of [-52, 52]) bolt(t, 7, x, y, -181, 'z'); }

  /* ---- carriage, cross slide, turret ---- */
  const carr = grp(slant), slide = grp(carr), disc = grp(slide);
  // carriage origin = turret face x; slide origin = turret centre height
  add(carr, bx(270, 330, 44, 6), M.cast, 205, 262, -200); add(carr, bx(276, 40, 20, 4), M.petrol, 205, 112, -184);
  for (const x of [90, 320]) add(carr, bx(30, 320, 22, 2), M.ground, x, 262, -168);
  for (const x of [90, 320]) for (let i = 0; i < 6; i++) bolt(carr, 5, x, 125 + i * 54, -157, 'z');
  add(carr, bx(130, 110, 100, 8), M.petrol, 205, 470, -170); add(carr, cx(46, 46, 90), M.dark, 205, 470, -90).rotation.y = Math.PI / 2;
  add(slide, bx(256, 178, 36, 6), M.cast, 205, 0, -140);
  add(slide, bx(190, 150, 70, 10), M.white, 190, 0, -92);
  add(slide, bx(170, 148, 148, 22), M.white, 162, 0, 0); add(slide, bx(174, 40, 152, 10), M.petrol, 162, 0, 0);
  add(slide, cx(62, 62, 60), M.dark, 276); add(slide, cx(70, 70, 10), M.steel, 74);
  for (const y of [-54, 54]) for (const z of [-54, 54]) bolt(slide, 6, 248, y, z);
  add(slide, tube([[250, 62, -40], [300, 110, -60], [330, 60, -150], [340, 0, -190]], 11), M.rubber); add(slide, tube([[250, 40, -58], [290, 80, -90], [310, 30, -160], [315, -20, -190]], 7), M.rubber);
  // telescopic way covers on both sides of the carriage
  const covers = []; for (let i = 0; i < 5; i++) { const c = add(slant, bx(1, 300 + i * 10, 6, 0.4), M.cover, 0, 262, -222 + i * 3.4); covers.push(c); }

  { const s = new THREE.Shape(), R = 130; for (let i = 0; i < 8; i++) for (const d of [-0.355, 0.355]) { const a = i * Math.PI / 4 + d; s[i || d > 0 ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 62, bevelEnabled: true, bevelSize: 4, bevelThickness: 4, bevelSegments: 2, bevelOffset: -4 }); g.rotateY(Math.PI / 2); g.translate(4, 0, 0); add(disc, g, M.steel); }
  add(disc, lathe([[0, -12], [40, -12], [48, -4], [48, 2]]), M.petrol); for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; bolt(disc, 5, 0, Math.cos(a) * 112, Math.sin(a) * 112, '-x'); bolt(disc, 4, -10, Math.cos(a) * 32, Math.sin(a) * 32, '-x'); }

  const label = (n) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#0e5a5e'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.font = '700 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 32, 35); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return mat(0xffffff, 0, 0.5, { map: t }); };
  const insertPoly = (lead, trail, e) => { const a = lead * Math.PI / 180, b = trail * Math.PI / 180, p = [Math.sin(a) * e, Math.cos(a) * e], q = [Math.cos(b) * e, Math.sin(b) * e]; return [[0, 0], q, [p[0] + q[0], p[1] + q[1]], p]; };
  const drill = (g, t, len, x0) => { // fluted drill, tip at x0 pointing to -x
    const r = t.d / 2, N = 90, K = 24, p = [], ix = []; const tipL = r * 0.6;
    for (let i = 0; i <= N; i++) for (let k = 0; k <= K; k++) {
      const x = i / N * len, a = k / K * Math.PI * 2, f = Math.min(1, x / tipL), b = a * 2 - x / r * 1.3, fl = x < len * 0.86 ? Math.pow(Math.max(0, Math.cos(b)), 1.5) * 0.5 : 0;
      const q = r * f * (1 - fl); p.push(x0 + x, Math.cos(a) * q, Math.sin(a) * q); if (i < N && k < K) { const m = i * (K + 1) + k; ix.push(m, m + K + 1, m + 1, m + 1, m + K + 1, m + K + 2); }
    }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setIndex(ix); o.computeVertexNormals(); const m = add(g, o, mat(0xc9b27a, 0.9, 0.28, { side: THREE.DoubleSide })); return m;
  };
  const nozzles = {};
  for (let n = 1; n <= 8; n++) {
    const t = TOOLS[n], g = grp(disc); g.rotation.x = (n - 1) * Math.PI / 4; // station n points along -y of g
    const lb = add(g, new THREE.PlaneGeometry(20, 20), label(n), 36, -131, 0); lb.rotation.set(Math.PI / 2, 0, 0); lb.castShadow = false; lb.position.y = -130.6;
    if (t.tr === 190) {
      const x0 = -t.ta, y0 = -190, dn = n === 4 ? 1 : -1; // side the holder body is on (threading insert is upside down)
      add(g, bx(50, 62, 66, 4), M.dark, -23, -98, 0); add(g, bx(14, 50, 30, 2), M.steel, -30, -100, -dn * 20); for (const y of [-86, -112]) bolt(g, 4.5, -49, y, -dn * 16, '-x');
      const top = t.kind === 'groove' ? y0 + t.reach : t.kind === 'thread' ? y0 + 16 : y0 + 12, sh = [[1, top], [26, top], [26, -80], [1, -80]].map(([u, y]) => [x0 + u, y]);
      add(g, prism(sh, 24, 1), M.black, 0, 0, dn * 12.6);
      if (t.kind === 'od') {
        const P = insertPoly(t.lead, t.trail, 12).map(([u, h]) => [x0 + u, y0 + h]); const ins = add(g, prism(P, 4.6, 0.5), M.gold, 0, 0, dn * 2.3);
        const c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; bolt(g, 2, c[0], c[1], -dn * 0.4, 'z'); ins.castShadow = true;
        const q = n === 1 ? [[1.2, 1.6], [12, 2.6], [26, 14], [26, 26], [1.6, 26]] : [[1.2, 3], [8, 9.5], [17, 22], [26, 26], [26, 34], [2, 34]]; add(g, prism(q.map(([u, h]) => [x0 + u, y0 + h]), 19, 0.5), M.black, 0, 0, dn * 14.3);
      } else if (t.kind === 'groove') {
        add(g, prism([[0.3, 3], [2.7, 3], [2.7, t.reach + 2], [0.3, t.reach + 2]].map(([u, h]) => [x0 + u, y0 + h]), 20), M.steel, 0, 0, dn * 11);
        add(g, prism([[0, 0], [3, 0], [2.7, 7], [0.3, 7]].map(([u, h]) => [x0 + u, y0 + h]), 5), M.gold, 0, 0, dn * 2.5);
      } else {
        add(g, prism([[0, 0], [6, 10.4], [-0.5, 10.4], [-2, 3.46]].map(([u, h]) => [x0 + u, y0 + h]), 4.6, 0.3), M.gold, 0, 0, dn * 2.3);
        add(g, prism([[0, 3], [6, 12], [26, 14], [26, 26], [1, 26], [-1, 10]].map(([u, h]) => [x0 + u, y0 + h]), 19, 0.5), M.black, 0, 0, dn * 14.3);
      }
      const nz = add(g, tube([[-20, -100, -dn * 34], [-22, -126, -dn * 40], [-28, -146, -dn * 32]], 3.6, 14), M.brass); nz.castShadow = false; nozzles[n] = V(-29, -149, -dn * 31);
    } else {
      add(g, bx(54, 78, 60, 5), M.dark, -25, -139, 0); add(g, cx(25, 29, 14), M.steel, -58, -150); for (const z of [-22, 22]) for (const y of [-112, -168]) bolt(g, 4, -53, y, z, '-x');
      if (t.kind === 'drill') { drill(g, t, t.ta - 55, -t.ta).position.y = -150; add(g, cx(t.d / 2 + 5, t.d / 2 + 8, 16), M.ground, -70, -150); }
      else {
        add(g, cx(5, 5, 92), M.black, -62, -150); add(g, prism([[-108.6, -5], [-99, -5], [-99, 4], [-107.5, 4]], 5), M.black, 0, -150, -3.4);
        add(g, prism([[0, 0], [7.5, -2.5], [2, -8]].map(([u, h]) => [-t.ta + u, -t.tr + h]), 2.6, 0.3), M.gold, 0, 0, -1.3); add(g, cx(9, 14, 14), M.ground, -68, -150);
      }
      add(g, tube([[-46, -118, 24], [-70, -112, 28], [-84, -122, 24]], 3.6, 14), M.brass); nozzles[n] = V(-86, -124, 23);
    }
  }

  /* ---- enclosure ---- */
  const X0 = -640, X1 = 830, dx0 = -96, dx1 = 590, side = [[-640, -860], [-640, 560], [250, 560], [430, 380], [430, -860]];
  add(root, wall(side, 14), M.white, X0); // left end
  { const s = new THREE.Shape(side.map(([z, y]) => new THREE.Vector2(-z, y))), h = new THREE.Path(); h.absarc(0, 0, 134, 0, Math.PI * 2, true); s.holes.push(h); const g = new THREE.ExtrudeGeometry(s, { depth: 8, bevelEnabled: false }); g.rotateY(Math.PI / 2); add(root, g, M.inner, -120, 0, 0); }
  const right = add(front, wall(side, 14), M.white, X1);
  add(root, bx(X1 - X0, 1420, 12, 2), M.inner, (X0 + X1) / 2, -150, -640);
  add(root, bx(X1 - X0 + 20, 40, 1090, 4), M.dark, (X0 + X1) / 2, -880, -105);
  const trayY = (z) => z < 20 ? -400 : -400 - (z - 20) * 0.32;
  { const t = add(root, bx(940, 5, 420, 1), M.inner, 352, -466, 222); t.rotation.x = Math.atan(0.32); }
  const fr = (x0, x1, y0, y1, m, z = 424, t = 14, c = 5) => add(front, bx(x1 - x0, y1 - y0, t, c), m, (x0 + x1) / 2, (y0 + y1) / 2, z);
  fr(X0, dx0 - 2, -860, 380, M.white); fr(dx0 + 2, X1, -860, -272, M.white); fr(dx1 + 2, X1, -268, 380, M.petrol);
  fr(X0, X1, -860, -790, M.dark, 432, 8); fr(X0 + 60, dx0 - 60, -560, -200, M.petrol, 430, 8); for (let i = 0; i < 9; i++) fr(X0 + 110, dx0 - 110, -520 + i * 24, -510 + i * 24, M.black, 436, 4, 1);
  { const h = add(front, bx(X1 - X0, 255, 14, 5), M.white, (X0 + X1) / 2, 470, 340); h.rotation.x = -Math.PI / 4; const b = add(front, bx(X1 - X0 - 80, 60, 6, 2), M.petrol, (X0 + X1) / 2, 474, 346); b.rotation.x = -Math.PI / 4;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = '700 70px Barlow, Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('SL-45 turning centre', 8, 50); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    const p = add(front, new THREE.PlaneGeometry(520, 49), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5 }), -300, 477, 349.4); p.rotation.x = -Math.PI / 4; p.castShadow = false; }
  add(front, bx(X1 - X0, 14, 890, 4), M.white, (X0 + X1) / 2, 560, -195);
  const door = grp(front, 0, 0, 438); // slides left to open
  { const w = dx1 - dx0, xm = (dx0 + dx1) / 2, D = (x, y, W, H, m, z = 0, t = 18) => add(door, bx(W, H, t, 5), m, x, y, z);
    D(xm, 320, w, 116, M.white); D(xm, -214, w, 110, M.white); D(dx0 + 55, 52, 110, 430, M.white); D(dx1 - 55, 52, 110, 430, M.white);
    const gl = add(door, new THREE.PlaneGeometry(w - 210, 424), M.glass, xm, 52, 2); gl.castShadow = false;
    for (const [x, y, W, H] of [[xm, 262, w - 200, 10], [xm, -158, w - 200, 10], [dx0 + 110, 52, 10, 430], [dx1 - 110, 52, 10, 430]]) D(x, y, W, H, M.rubber, 5, 14);
    add(door, bx(18, 260, 18, 5), M.dark, dx1 - 48, 40, 40); for (const y of [-70, 150]) add(door, bx(14, 14, 40, 3), M.dark, dx1 - 48, y, 20); }
  add(front, bx(1300, 16, 26, 3), M.dark, -40, 392, 440);
  // work light and wash-down hose in the cabin
  { const l = grp(root, 240, 520, -300); add(l, bx(420, 26, 60, 6), M.dark); const e = add(l, bx(400, 6, 44, 1), mat(0xffffff, 0, 1, { emissive: 0xf4fbff, emissiveIntensity: 1.6 }), 0, -13); e.castShadow = false; }
  // chip conveyor
  const con = grp(root, 860, -700, 170); add(con, bx(220, 120, 300, 8), M.petrol, 30); { const r = add(con, bx(420, 110, 300, 8), M.petrol, 260, 160); r.rotation.z = Math.PI / 3.2; } add(con, bx(150, 130, 306, 8), M.white, 400, 350); add(con, bx(230, 260, 330, 10), M.dark, 430, -60);
  // control pendant
  const pend = grp(front, 712, 90, 452); add(pend, bx(210, 330, 46, 8), M.white); add(pend, bx(186, 140, 6, 2), M.black, 0, 78, 24);
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 368; const sg = sc.getContext('2d'), st = new THREE.CanvasTexture(sc); st.encoding = THREE.sRGBEncoding;
  const scr = add(pend, new THREE.PlaneGeometry(170, 122), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }), 0, 78, 27.6); scr.castShadow = false;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) add(pend, bx(18, 14, 8, 2), (r + c) % 5 ? M.inner : M.petrol, -66 + c * 24, -16 - r * 20, 24);
  add(pend, new THREE.CylinderGeometry(15, 15, 14, 24).rotateX(Math.PI / 2), M.red, 72, -128, 32); add(pend, new THREE.CylinderGeometry(24, 24, 8, 32).rotateX(Math.PI / 2), M.dark, -20, -128, 27); add(pend, new THREE.CylinderGeometry(9, 9, 10, 20).rotateX(Math.PI / 2), mat(0x2f9e5b, 0, 0.4), -76, -118, 27);
  // signal tower
  const tw = grp(root, 760, 568, -200); add(tw, new THREE.CylinderGeometry(7, 7, 60, 16), M.steel, 0, 30); const lamps = [[0x2fae62, 74], [0xf0b429, 104], [0xd93a22, 134]].map(([c, y]) => add(tw, new THREE.CylinderGeometry(20, 20, 28, 24), mat(c, 0, 0.35, { emissive: c, emissiveIntensity: 0 }), 0, y)); add(tw, new THREE.CylinderGeometry(20, 20, 6, 24), M.dark, 0, 152);
  // workshop floor
  { const f = add(root, new THREE.PlaneGeometry(24000, 24000), M.floor, 0, -901, 0); f.rotation.x = -Math.PI / 2; f.castShadow = false; }
  out.floor = M.floor;

  /* ---- coolant and chips ---- */
  const NW = 900, wp = new Float32Array(NW * 6), ws = Array.from({ length: NW }, () => ({ l: 0, p: V(0, 0, 0), v: V(0, 0, 0), s: 0 })); let wi = 0;
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3).setUsage(THREE.DynamicDrawUsage));
  const wm = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.62, depthWrite: false })); wm.frustumCulled = false; root.add(wm);
  const NC = 700, cg = (() => { const p = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * 4.6; p.push(V(Math.cos(a) * 2.6, Math.sin(a) * 2.6, i * 0.35 - 2)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 12, 0.62, 4); })();
  const cm = new THREE.InstancedMesh(cg, mat(0xffffff, 0.9, 0.35), NC); cm.frustumCulled = false; cm.castShadow = true; root.add(cm);
  const cs = Array.from({ length: NC }, () => ({ on: 0, p: V(0, -9999, 0), v: V(0, 0, 0), r: new THREE.Euler(), w: 0, k: 1 })); let ci = 0; const O = new THREE.Object3D();
  const chips = { clear() { cs.forEach((c) => { c.on = 0; c.p.y = -9999; }); wipe = true; } }; let wipe = true;
  const R = (a) => (Math.random() - 0.5) * 2 * a, G = -2600;
  // height of whatever is below (bed slope, tray)
  const ground = (y, z, x) => x > -112 && x < 800 ? (z < -20 ? -340 - z : trayY(z)) : -860;
  const chipCol = { steel: 0xb9c2d6, aluminium: 0xf1f3f4, brass: 0xf0c050 };

  const tipW = V(0, 0, 0), nzW = V(0, 0, 0); out.tip = tipW; let acc = 0, cacc = 0;
  out.update = (m, dt, visRate) => { // dt = wall-clock seconds
    const t = m.T; carr.position.x = m.mz; slide.position.y = m.mx; disc.rotation.x = -m.turret * Math.PI / 4;
    spin.rotation.x += Math.min(Math.abs(m.rpm) * 0.35, 210) / 60 * Math.PI * 2 * dt * (m.dir || out.lastDir || 1) * visRate; if (m.dir) out.lastDir = m.dir;
    const zero = m.stock.len; const adv = zero - 5, park = 560; tail.position.x = park + (adv - park) * (m.tail * m.tail * (3 - 2 * m.tail));
    const L0 = -108, L1 = m.mz + 70, w = (L1 - L0) / 5; covers.forEach((c, i) => { c.scale.x = Math.max(20, w + 12); c.position.x = L1 - w * (i + 0.5); });
    slant.updateMatrixWorld(true); tipW.set(m.mz - t.ta, m.mx - t.tr, 0).applyMatrix4(slant.matrixWorld);
    const nl = nozzles[m.tool]; disc.children.length && nzW.copy(nl).applyAxisAngle(V(1, 0, 0), (m.tool - 1) * Math.PI / 4).applyMatrix4(disc.matrixWorld);
    // coolant
    if (m.cool && dt > 0) { acc += dt * 520; while (acc > 1) { acc--; const q = ws[wi = (wi + 1) % NW], T = 0.06; q.l = T; q.s = 1; q.p.copy(nzW); q.v.copy(tipW).sub(nzW).divideScalar(T); q.v.y -= G * T / 2; q.v.x += R(28); q.v.y += R(28); q.v.z += R(28); q.p.addScaledVector(q.v, Math.random() * dt); q.l -= Math.random() * dt; } }
    ws.forEach((q, i) => {
      if (q.l > 0) {
        q.l -= dt; q.v.y += G * dt; q.p.addScaledVector(q.v, dt);
        if (q.l <= 0 && q.s === 1) { q.s = 2; q.l = 0.9; const a = Math.random() * 6.28, sp = 140 + Math.random() * 420, tw2 = m.rpm > 50 ? m.dir * -1 : 0; q.v.set(R(220), Math.sin(a) * sp * 0.6 + 120, Math.cos(a) * sp * 0.6 + 150 - tw2 * 90); }
        if (q.p.y < ground(q.p.y, q.p.z, q.p.x) || q.p.z > 415) q.l = 0;
      }
      const k = i * 6, f = q.l > 0 ? (q.s === 1 ? 0.007 : 0.012) : 0; wp[k] = q.p.x; wp[k + 1] = q.p.y; wp[k + 2] = q.p.z; wp[k + 3] = q.p.x - q.v.x * f; wp[k + 4] = q.p.y - q.v.y * f; wp[k + 5] = q.p.z - q.v.z * f;
    }); wg.attributes.position.needsUpdate = true;
    // chips
    if (m.cutDepth > 0.01 && dt > 0) { cacc += dt * 70; while (cacc > 1) { cacc--; const c = cs[ci = (ci + 1) % NC]; c.on = 1; c.p.copy(tipW); c.v.set(60 + R(150), 160 + R(200), 200 + R(180)); c.r.set(R(3), R(3), R(3)); c.w = R(14); c.k = 0.5 + Math.random() * 0.8; cm.setColorAt(ci, new THREE.Color(chipCol[m.stock.mat])); cm.instanceColor.needsUpdate = true; } }
    let mv = wipe; wipe = false;
    cs.forEach((c, i) => { if (c.on) { mv = true; c.v.y += G * 0.7 * dt; c.p.addScaledVector(c.v, dt); c.r.x += c.w * dt; c.r.y += c.w * dt; const y = ground(c.p.y, c.p.z, c.p.x) + 3;
      if (c.p.z > 405) { c.p.z = 405; c.v.z *= -0.3; } if (c.p.y < y) { c.p.y = y; if (c.p.z < 0) { c.v.set(c.v.x * 0.5, 0, 260); } else { c.v.y = Math.abs(c.v.y) * 0.25; c.v.x *= 0.5; c.v.z *= 0.5; if (c.v.length() < 60) c.on = 0; } } }
      if (mv) { O.position.copy(c.p); O.rotation.copy(c.r); O.scale.setScalar(c.p.y < -9000 ? 0 : c.k); O.updateMatrix(); cm.setMatrixAt(i, O.matrix); } });
    if (mv) cm.instanceMatrix.needsUpdate = true;
    // finished parts fall into the tray
    for (const p of pieces) if (!p.still) { p.v.y += G * 0.5 * dt; p.g.position.addScaledVector(p.v, dt); p.g.rotation.x += p.w.x * dt; p.g.rotation.y += p.w.y * dt; const y = ground(p.g.position.y, p.g.position.z, p.g.position.x) + p.r; if (p.g.position.y < y) { p.g.position.y = y; if (p.g.position.z < 150) p.v.set(p.v.x * 0.9, 0, 260); else { p.v.y *= -0.2; p.v.x *= 0.6; p.v.z *= 0.6; p.w.multiplyScalar(0.6); if (p.v.length() < 40) p.still = true; } } }
    lamps[0].material.emissiveIntensity = m.state === 'run' ? 1.4 : 0; lamps[1].material.emissiveIntensity = m.state === 'hold' || m.state === 'idle' ? 1 : 0; lamps[2].material.emissiveIntensity = m.state === 'alarm' ? 1.6 : 0;
    const want = out.doorOpen ? -(dx1 - dx0) + 90 : 0; door.position.x += (want - door.position.x) * Math.min(1, dt * 4);
  };
  out.doorOpen = true; door.position.x = -(dx1 - dx0) + 90;
  out.cutaway = (on) => { front.visible = !on; pm.f.depthTest = pm.r.depthTest = !on ? true : false; };
  out.screen = (rows, state, col) => { sg.fillStyle = '#07191b'; sg.fillRect(0, 0, 512, 368); sg.fillStyle = col; sg.fillRect(0, 0, 512, 48); sg.fillStyle = '#fff'; sg.font = '700 30px sans-serif'; sg.fillText(state, 14, 35); sg.font = '700 52px monospace'; rows.forEach((r, i) => { sg.fillStyle = i < 2 ? '#d8fff4' : '#7fb9b0'; sg.fillText(r, 14, 112 + i * 70); }); st.needsUpdate = true; };

  /* ---- toolpath ---- */
  const path = grp(slant); path.renderOrder = 5;
  const pm = { f: new THREE.LineBasicMaterial({ color: 0xff4a24, transparent: true, opacity: 0.8, depthTest: false }), r: new THREE.LineBasicMaterial({ color: 0x0fb5a6, transparent: true, opacity: 0.35, depthTest: false }) };
  out.setPath = (segs, m0) => {
    for (const c of [...path.children]) { path.remove(c); c.geometry.dispose(); } let x = m0.mx, z = m0.mz, t = TOOLS[m0.tool]; const f = [], r = [];
    for (const s of segs) { if (s.k === 'tool') t = TOOLS[s.to]; if (s.k !== 'mv') continue; (s.rapid ? r : f).push(z - t.ta, x - t.tr, 0, s.mz - t.ta, s.mx - t.tr, 0); x = s.mx; z = s.mz; }
    for (const [a, k] of [[f, pm.f], [r, pm.r]]) if (a.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); const l = new THREE.LineSegments(g, k); l.renderOrder = 5; l.frustumCulled = false; path.add(l); }
  };
  out.showPath = (v) => { path.visible = v; };
  return out;
}
