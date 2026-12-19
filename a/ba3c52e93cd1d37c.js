// 손님·계산원·대장장이를 그림 묶음 대신 3D 파일 그대로 그리는 부분 (시험판)
// 게임 코드는 그대로 두고, 게임이 "몇 번째 장면을 보여 달라"고 정한 자리(.cust)에 그 장면을 3D로 바로 그려 넣음.
// 장면이 바뀔 때만 다시 그리므로 한 사람당 1초에 열두 번쯤만 그림.
import * as THREE from 'three';
import { GLTFLoader } from 'l3/gltf';

let BASE = ''; try { BASE = new URL('.', import.meta.url).href; } catch (e) {}   // 웹판(blob 주소)에서는 아래 url()이 받아 둔 파일을 씀
// 파일 주소: 웹판은 처음에 받아 둔 것(window.__U['l3:파일이름'])을 쓰고, 없으면 같은 폴더에서 받음
const url = (f) => (window.__U && window.__U['l3:' + f]) || BASE + f;
// 쓸 때 받는 파일(칼): 폰 보관함에 있으면 꺼내 쓰고, 없으면 받아서 보관함에 넣어 둠
const lazyURL = (f) => { const p = window.__LZ && window.__LZ[f]; if (!p) return Promise.resolve(url(f));
  const net = (C) => fetch(p).then((r) => { if (!r.ok) throw new Error(r.status); return (C ? C.put(p, r.clone()).catch(() => {}) : Promise.resolve()).then(() => r); });
  return (window.caches ? caches.open('forge-v1').then((C) => C.match(p).then((r) => r || net(C)), () => net(null)) : net(null)).then((r) => r.blob()).then((b) => URL.createObjectURL(b)); };
// 그림 묶음을 만들 때 쓴 값 그대로: fw·fh = 한 장면 크기, ax·ay = 발밑 자리, s = 크기 배율, amb·sun = 빛
const MODELS = {
  cust: { glb: 'l3_cust.glb', tex: 'l3_cust.webp', flipY: true },
  cash: { glb: 'l3_cash.glb', tex: 'l3_cash.webp', flipY: true },
  smith: { glb: 'l3_smith.glb', tex: 'l3_smith.webp', flipY: false }
  // 용병(k1~k3)은 뺌: 용병 9명은 사용자가 만든 새 모델을 찍은 그림 묶음으로 나옴. 예전 기사 모델을 여기서 덮어 그리면 안 됨
};
const VIEWS = {
  custWalk: { fw: 211, fh: 372, ax: 105.5, ay: 331, s: 400, amb: 1.87, sun: 2.13, ox: 0.014, oz: -0.009 },
  custAct: { fw: 300, fh: 372, ax: 150, ay: 331, s: 400, amb: 1.8, sun: 2.05 },
  cash: { fw: 300, fh: 372, ax: 150, ay: 331, s: 400, amb: 1.6, sun: 1.8 },
  smith: { fw: 213, fh: 365, ax: 106.5, ay: 325, s: 400, amb: 1.6, sun: 1.8 },
  // 용병: 거의 옆에서(위로 8도) 보고, 몸을 카메라 쪽으로 돌려 둠 (rc = 몸 방향)
  merc: { fw: 230, fh: 240, ax: 115, ay: 224, s: 240, amb: 1.6, sun: 1.8, el: 8, rc: 75 },
  mercRest: { fw: 230, fh: 240, ax: 115, ay: 188, s: 240, amb: 1.6, sun: 1.8, el: 8, rc: 75 },
  mercRdy: { fw: 230, fh: 240, ax: 121, ay: 218, s: 240, amb: 1.6, sun: 1.8, el: 8, rc: 60 }
};
const DIRS = ['zp', 'zm', 'xp', 'xm'], ROT = { zp: 0, zm: Math.PI, xp: Math.PI / 2, xm: -Math.PI / 2 };
// 게임의 그림 종류(class) → 모델·보는 틀·가로 칸 수·세로 줄 수·동작
const KINDS = {
  'cust-zp': { m: 'cust', v: 'custWalk', cols: 12, rows: 1, clip: 'walk', dir: 'zp' },
  'cust-zm': { m: 'cust', v: 'custWalk', cols: 12, rows: 1, clip: 'walk', dir: 'zm' },
  'cust-xp': { m: 'cust', v: 'custWalk', cols: 12, rows: 1, clip: 'walk', dir: 'xp' },
  'cust-xm': { m: 'cust', v: 'custWalk', cols: 12, rows: 1, clip: 'walk', dir: 'xm' },
  'cact-think': { m: 'cust', v: 'custAct', cols: 12, rows: 3, clip: 'think', dir: 'zm' },
  'cact-talk': { m: 'cust', v: 'custAct', cols: 12, rows: 2, clip: 'talk', dir: 'zm' },
  'cact-grab': { m: 'cust', v: 'custAct', cols: 12, rows: 2, clip: 'grab', dir: 'zm' },
  'cact-look': { m: 'cust', v: 'custAct', cols: 12, rows: 12, clip: 'look', dirRows: 3 },
  'cust-smith': { m: 'smith', v: 'smith', cols: 13, rows: 4, clip: 'walk', dirRows: 1, lastCol: 'idle' },
  'cash-idle': { m: 'cash', v: 'cash', cols: 12, rows: 3, clip: 'idle', dir: 'zp' },
  'cash-greet': { m: 'cash', v: 'cash', cols: 12, rows: 2, clip: 'greet', dir: 'zp' },
  'cash-bow': { m: 'cash', v: 'cash', cols: 12, rows: 2, clip: 'bow', dir: 'zp' }
};

const GLMAX = 1600, SS = 2;   // 그리는 판 최대 크기, 크게 그려 줄이는 배율(계단 없애기)
let GLW = 720, GLH = 720;   // SS: 두 배 크기로 그린 뒤 줄여서 붙임 (그림 묶음을 만들 때처럼 가장자리와 무늬가 부드러워짐)
let renderer = null, glc = null, gen = 0;
const models = {}, views = {};
const stat = { draws: 0, ms: 0, max: 0, ready: false, err: '' };

function mkView(V) {
  const scene = new THREE.Scene(), holder = new THREE.Group(); scene.add(holder);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb0a090, V.amb));
  const cam = new THREE.OrthographicCamera(-V.ax / V.s, (V.fw - V.ax) / V.s, V.ay / V.s, -(V.fh - V.ay) / V.s, 0.01, 100);
  const el = V.el !== undefined ? V.el * Math.PI / 180 : Math.asin(0.5), D = 10; cam.position.set(D * Math.cos(el) * Math.SQRT1_2, D * Math.sin(el), D * Math.cos(el) * Math.SQRT1_2); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
  const sun = new THREE.DirectionalLight(0xffffff, V.sun); sun.position.copy(new THREE.Vector3(-1, 2, 1).normalize().multiplyScalar(5).transformDirection(cam.matrixWorld)); scene.add(sun);
  return { scene, holder, cam, V };
}
async function loadModel(k) {
  const M = MODELS[k], gl = await new GLTFLoader().loadAsync(url(M.glb));
  const tex = await new THREE.TextureLoader().loadAsync(url(M.tex)); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = M.flipY; tex.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  gl.scene.traverse((o) => { if (o.isMesh) { o.material = mat; o.frustumCulled = false; } });
  const mixer = new THREE.AnimationMixer(gl.scene), acts = {};
  gl.animations.forEach((c) => { const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); acts[c.name] = a; });
  const wrap = new THREE.Group(); wrap.add(gl.scene);
  let hand = null; gl.scene.traverse((o) => { if (o.isBone && /RightHand$/.test(o.name)) hand = o; });
  const fb = {}; if (hand) hand.traverse((o) => { const m = /RightHand(Index1|Pinky1|Middle1|Middle2)$/.exec(o.name); if (m) fb[m[1]] = o; });
  models[k] = { hand, fb, root: wrap, mixer, acts, cur: null, n: Object.fromEntries(gl.animations.map((c) => [c.name, Math.round(c.duration)])) };
}
export async function init() {
  glc = document.createElement('canvas'); glc.width = GLW; glc.height = GLH;
  renderer = new THREE.WebGLRenderer({ canvas: glc, alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'default', depth: true, stencil: false });
  glc.addEventListener('webglcontextrestored', () => { gen++; });   // 폰이 그래픽을 한 번 비웠다가 돌려주면 전부 다시 그림
  renderer.setPixelRatio(1); renderer.setClearColor(0, 0); renderer.autoClear = false;
  for (const k in VIEWS) views[k] = mkView(VIEWS[k]);
  await Promise.all(Object.keys(MODELS).map(loadModel));
  // 처음 그릴 때의 그래픽 준비를 미리 끝내 둠
  const tmp = document.createElement('canvas'); tmp.width = 64; tmp.height = 80; const cx = tmp.getContext('2d');
  mercMap();
  for (const c in KINDS) draw(cx, c, 0, 0, 64, 80);
  // 칼 재질도 처음 그릴 때 멈칫하지 않게 미리 한 번 그려 둠 (작은 세모 하나)
  if (!swMat) swMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x555555 });
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    const t = new THREE.Mesh(g, swMat), V = views.merc; V.holder.add(t); renderer.setViewport(0, 0, 8, 8); renderer.render(V.scene, V.cam); V.holder.remove(t); g.dispose(); }
  stat.ready = true; stat.draws = 0; stat.ms = 0; stat.max = 0;
}
// 한 장면 그리기: 종류(cls), 가로 칸(col), 세로 줄(row) → ctx에 w×h 크기로 (t를 주면 장면 사이를 이어서 더 부드럽게)
export function draw(ctx, cls, col, row, w, h, t) {
  const K = KINDS[cls]; if (!K) return false;
  const t0 = performance.now(), M = models[K.m], view = views[K.v];
  let clip = K.clip, frame = col, dir = K.dir;
  if (K.dirRows) { dir = DIRS[Math.min(3, Math.floor(row / K.dirRows))]; frame = (row % K.dirRows) * K.cols + col; }
  else frame = row * K.cols + col;
  if (K.lastCol && col === K.cols - 1) { clip = K.lastCol; frame = 0; }
  if (t !== undefined) frame = t;
  if (M.cur !== clip) { for (const k in M.acts) M.acts[k].setEffectiveWeight(k === clip ? 1 : 0); M.cur = clip; }
  M.acts[clip].time = Math.min(frame, M.n[clip] - (t === undefined ? 0 : 1e-4)); M.mixer.update(0);
  if (K.merc !== undefined) holdSword(M, swordNo(K.merc));
  for (let i = view.holder.children.length - 1; i >= 0; i--) if (view.holder.children[i] !== M.root) view.holder.remove(view.holder.children[i]);   // 같은 틀을 쓰는 다른 사람은 빼 둠
  if (M.root.parent !== view.holder) view.holder.add(M.root);
  view.holder.rotation.y = dir === 'c' ? view.V.rc * Math.PI / 180 : (ROT[dir] || 0);
  M.root.position.set(view.V.ox || 0, 0, view.V.oz || 0);
  w = Math.min(w, GLMAX); h = Math.min(h, GLMAX);
  const k = Math.max(1, Math.min(SS, GLMAX / Math.max(w, h))), gw = Math.round(w * k), gh = Math.round(h * k);   // 큰 그림(용병 상세)도 1.3배쯤은 크게 그려 줄임
  if (gw > GLW || gh > GLH) { GLW = Math.max(GLW, gw); GLH = Math.max(GLH, gh); renderer.setSize(GLW, GLH, false); }
  renderer.setViewport(0, 0, gw, gh); renderer.setScissor(0, 0, gw, gh); renderer.setScissorTest(true); renderer.clear();
  renderer.render(view.scene, view.cam);
  ctx.clearRect(0, 0, w, h); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(glc, 0, GLH - gh, gw, gh, 0, 0, w, h);
  const dt = performance.now() - t0; stat.draws++; stat.ms += dt; if (dt > stat.max) stat.max = dt;
  return true;
}
// 용병 그림(움직임 그림 묶음)이 쓰인 자리 찾기: 그림 주소 → 3D 종류. 칸 수는 게임의 용병 정보에서 가져옴
const MCLIP = { idle: ['idle', 'merc'], move: ['move', 'merc'], fight: ['fight', 'merc'], rest: ['rest', 'mercRest'] };
let mercSel = '', mercBy = {};
function mercMap() {
  const G = window.G, U = window.__U; if (!G || !G.mercDefs || !U) return;
  const urls = [];
  const defs = G.knightForms ? G.knightForms.map((d, f) => [d, 'k' + (f + 1), 0]) : [];   // 지금 용병은 그림 묶음을 그대로 씀 (3D로 덮어 그릴 모델 없음)   // 검사는 전직 모습 셋(견습·강철·암흑 = k1·k2·k3)이 모두 용병 0번
  defs.forEach(([d, m, i]) => { if (!MODELS[m] || !d.anims) return;
    const add = (a, clip, v) => { const u = U[a.img]; if (!u) return; const key = m + '-' + clip; KINDS[key] = { m, v, cols: a.cols, rows: a.rows, clip, dir: 'c', merc: i }; mercBy[u] = key; urls.push(u); };
    for (const k in MCLIP) if (d.anims[k]) add(d.anims[k], MCLIP[k][0], MCLIP[k][1]);
    if (d.big) add(d.big, 'rdy', 'mercRdy'); });
  mercSel = urls.map((u) => '[style*="' + u + '"]').join(',');
}
// 게임 화면에 붙이기: 매 장면마다 .cust 자리를 살펴보고, 보여 줄 장면이 바뀐 자리만 다시 그림
export function attach(root) {
  const css = document.createElement('style');
  css.textContent = Object.keys(KINDS).map((c) => '.' + c).join(',') + ',.l3m{background-image:none!important}.l3p{position:relative}.cust>canvas.l3{position:absolute;left:0;top:0;display:block;pointer-events:none}.l3m>canvas.l3{position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none}';
  mercMap();
  document.head.appendChild(css);
  const px = (s) => parseFloat(s) || 0;
  let craftT = 0;
  const tick = () => {
    requestAnimationFrame(tick);
    const G = window.G, inCraft = !!(G && G.g && G.g.view === 'craft'), now = performance.now();
    if (!inCraft) craftT = 0; else if (!craftT) craftT = now;
    const cover = !!(G && G.g && G.g.result) || (inCraft && now - craftT > 2500);   // 제작 화면이 다 덮은 뒤(들어가는 움직임이 끝난 뒤)와 결과 화면 동안은 가게 사람들을 다시 그리지 않음
    const els = cover ? [] : root.querySelectorAll('.cust');
    const sc = Math.min(window.innerWidth / 844, window.innerHeight / 390) || 1, pr = Math.min(3, Math.max(1, (window.devicePixelRatio || 1) * sc));
    for (let i = 0; i < els.length; i++) {
      const el = els[i], st = el.style; if (st.opacity === '0') { if (el.__l3 && el.__l3.key) { el.__l3.key = ''; } continue; }
      let cls = ''; for (let j = 0; j < el.classList.length; j++) if (KINDS[el.classList[j]]) { cls = el.classList[j]; break; }
      if (!cls) continue;
      const K = KINDS[cls], bs = st.backgroundSize.split(' '), bw = px(bs[0]), bh = px(bs[1]); if (!(bw > 30) || !(bh > 30)) continue;   // 미리 받기용 작은 자리는 건너뜀
      const fw = bw / K.cols, fh = bh / K.rows, bp = (st.backgroundPosition || '0px 0px').split(' ');
      const col = Math.max(0, Math.min(K.cols - 1, Math.round(-px(bp[0]) / fw))), row = Math.max(0, Math.min(K.rows - 1, Math.round(-px(bp[1]) / fh)));
      const w = Math.round(fw * pr), h = Math.round(fh * pr), key = cls + ':' + col + ':' + row + ':' + w + ':' + h + ':' + gen;
      let L = el.__l3; if (!L) { const cv = document.createElement('canvas'); cv.className = 'l3'; el.appendChild(cv); L = el.__l3 = { cv, cx: cv.getContext('2d'), key: '' }; }
      if (L.key === key) continue;
      if (L.cv.width !== w || L.cv.height !== h) { L.cv.width = w; L.cv.height = h; }
      if (L.fw !== fw || L.fh !== fh) { L.cv.style.width = fw + 'px'; L.cv.style.height = fh + 'px'; L.fw = fw; L.fh = fh; }
      draw(L.cx, cls, col, row, w, h); L.key = key;
    }
    const mView = !!(G && G.g && (G.g.view === 'mercs' || G.g.view === 'explore'));   // 용병 그림은 용병·탐험 화면에만 나옴. 다른 화면에서 매 장면 전체를 뒤지던 일을 멈춤 (대장간 들어갈 때 장면이 밀렸음)
    if (mercSel && mView) { const ms = root.querySelectorAll(mercSel);
      for (let i = 0; i < ms.length; i++) { const el = ms[i], cs = getComputedStyle(el), m = /blob:[^"')\s]+/.exec(el.style.cssText), kind = m && mercBy[m[0]]; if (!kind) continue;
        const K = KINDS[kind], rk = el.style.cssText + '|' + sc; let r = el.__l3r; if (!r || r.k !== rk || r.width < 4) { const b = el.getBoundingClientRect(); r = el.__l3r = { k: rk, width: b.width, height: b.height }; } if (r.width < 4 || r.height < 4) continue;   /* 크기는 모양이 바뀔 때만 다시 잼 */
        if (!el.classList.contains('l3m')) { el.classList.add('l3m'); if (cs.position === 'static') el.classList.add('l3p'); }
        const pp = (v, n) => { v = String(v || '0'); const f = parseFloat(v) || 0; return Math.max(0, Math.min(n - 1, /%/.test(v) ? Math.round(f / 100 * (n - 1)) : Math.round(-f / (r.width / sc)))); };
        const col = pp(cs.backgroundPositionX, K.cols), row = pp(cs.backgroundPositionY, K.rows);
        const w = Math.round(r.width * (window.devicePixelRatio || 1)), h = Math.round(r.height * (window.devicePixelRatio || 1)), key = kind + ':' + col + ':' + row + ':' + w + ':' + h + ':' + gen + ':' + weaponKey(K.merc);
        let L = el.__l3; if (!L || L.cv.parentNode !== el) { const cv = document.createElement('canvas'); cv.className = 'l3'; el.appendChild(cv); L = el.__l3 = { cv, cx: cv.getContext('2d'), key: '' }; }
        if (L.key === key) continue;
        if (L.cv.width !== w || L.cv.height !== h) { L.cv.width = w; L.cv.height = h; }
        draw(L.cx, kind, col, row, w, h); L.key = key; } }
  };
  requestAnimationFrame(tick);
  if (/[?&]stat=1/.test(location.search)) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:4px;top:4px;z-index:99999;background:rgba(0,0,0,.6);color:#fff;font:11px sans-serif;padding:2px 6px;border-radius:4px;pointer-events:none'; document.body.appendChild(d);
    let n0 = 0, m0 = 0; setInterval(() => { const n = stat.draws - n0, m = stat.ms - m0; n0 = stat.draws; m0 = stat.ms; d.textContent = '3D ' + n + '번/초 · 한 번 ' + (n ? (m / n).toFixed(2) : '0') + 'ms · 최대 ' + stat.max.toFixed(1) + 'ms'; }, 1000); }
}
// ── 용병 손의 칼: 장착한 검(레벨)에 맞는 칼 3D를 쓸 때 받아서 오른손에 쥐여 줌 ──
const SWORDS = {}, SWT = { len: 0.4, g: 0.5, up: 0.0 };   // len: 칼 길이(키 0.8 기준), g: 손가락 뿌리와 둘째 마디 사이 어디를 쥘지
let swMat = null;
function swordNo(i) { const G = window.G, m = G && G.g && G.g.mercs && G.g.mercs[i], it = m && m.eq && m.eq.w; if (!it || it.type !== 0 || typeof it.lv !== 'number') return 0; return Math.max(1, Math.min(21, it.lv + 1)); }
function sword(n) { let S = SWORDS[n]; if (S) return S.mesh; S = SWORDS[n] = { mesh: null };
  if (!swMat) swMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x555555 });
  lazyURL('l3_sw' + n + '.glb').then((u) => new GLTFLoader().loadAsync(u)).then((g) => { g.scene.traverse((o) => { if (o.isMesh && !S.mesh) { o.material = swMat; o.frustumCulled = false; o.matrixAutoUpdate = false; S.mesh = o; } }); gen++; }, () => {});
  return null; }
function weaponKey(i) { if (i === undefined) return ''; const n = swordNo(i); return n ? n + (SWORDS[n] && SWORDS[n].mesh ? '' : 'p') : 0; }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
function holdSword(M, n) {
  if (M.held && (!n || !SWORDS[n] || M.held !== SWORDS[n].mesh)) { M.root.remove(M.held); M.held = null; }   // 아직 안 받은 칼로 바꾸면 SWORDS[n]이 없음
  if (!n || !M.hand || !M.fb.Index1 || !M.fb.Pinky1) return;
  const mesh = sword(n); if (!mesh) return;
  if (M.held !== mesh) { M.root.add(mesh); M.held = mesh; }
  M.root.updateMatrixWorld(true);
  const toL = (o, v) => M.root.worldToLocal(o.getWorldPosition(v));
  toL(M.fb.Index1, _a); toL(M.fb.Pinky1, _b); toL(M.fb.Middle1 || M.fb.Index1, _c); toL(M.fb.Middle2 || M.fb.Middle1 || M.fb.Index1, _d); toL(M.hand, _p);
  _y.subVectors(_a, _b).normalize();                       // 칼 방향: 새끼손가락 쪽 → 검지 쪽으로 뻗음
  _x.subVectors(_c, _p); _x.addScaledVector(_y, -_x.dot(_y)).normalize();   // 칼날 넓은 면: 손가락이 뻗는 쪽과 나란히
  _z.crossVectors(_x, _y).normalize();
  const gp = _s.copy(_c).lerp(_d, SWT.g).addScaledVector(_y, SWT.up * 0.01);
  const L = SWT.len * (M.H || 1);
  _m.makeBasis(_x, _y, _z).scale(_p.set(L, L, L)).setPosition(gp); mesh.matrix.copy(_m); mesh.matrixWorldNeedsUpdate = true;
}
export { stat, KINDS, VIEWS, SWT };
window.__l3 = { init, draw, attach, stat, KINDS, VIEWS, SWT, models };
