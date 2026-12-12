// 손님·계산원·대장장이를 그림 묶음 대신 3D 파일 그대로 그리는 부분 (시험판)
// 게임 코드는 그대로 두고, 게임이 "몇 번째 장면을 보여 달라"고 정한 자리(.cust)에 그 장면을 3D로 바로 그려 넣음.
// 장면이 바뀔 때만 다시 그리므로 한 사람당 1초에 열두 번쯤만 그림.
import * as THREE from 'three';
import { GLTFLoader } from './GLTFLoader.js';

const BASE = new URL('.', import.meta.url).href;
// 그림 묶음을 만들 때 쓴 값 그대로: fw·fh = 한 장면 크기, ax·ay = 발밑 자리, s = 크기 배율, amb·sun = 빛
const MODELS = {
  cust: { glb: 'l3_cust.glb', tex: 'l3_cust.webp', flipY: true },
  cash: { glb: 'l3_cash.glb', tex: 'l3_cash.webp', flipY: true },
  smith: { glb: 'l3_smith.glb', tex: 'l3_smith.webp', flipY: false }
};
const VIEWS = {
  custWalk: { fw: 211, fh: 372, ax: 105.5, ay: 331, s: 400, amb: 1.87, sun: 2.13, ox: 0.014, oz: -0.009 },
  custAct: { fw: 300, fh: 372, ax: 150, ay: 331, s: 400, amb: 1.8, sun: 2.05 },
  cash: { fw: 300, fh: 372, ax: 150, ay: 331, s: 400, amb: 1.6, sun: 1.8 },
  smith: { fw: 213, fh: 365, ax: 106.5, ay: 325, s: 400, amb: 1.6, sun: 1.8 }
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

const GLW = 720, GLH = 720, SS = 2;   // SS: 두 배 크기로 그린 뒤 줄여서 붙임 (그림 묶음을 만들 때처럼 가장자리와 무늬가 부드러워짐)
let renderer = null, glc = null, gen = 0;
const models = {}, views = {};
const stat = { draws: 0, ms: 0, max: 0, ready: false, err: '' };

function mkView(V) {
  const scene = new THREE.Scene(), holder = new THREE.Group(); scene.add(holder);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb0a090, V.amb));
  const cam = new THREE.OrthographicCamera(-V.ax / V.s, (V.fw - V.ax) / V.s, V.ay / V.s, -(V.fh - V.ay) / V.s, 0.01, 100);
  const el = Math.asin(0.5), D = 10; cam.position.set(D * Math.cos(el) * Math.SQRT1_2, D * Math.sin(el), D * Math.cos(el) * Math.SQRT1_2); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
  const sun = new THREE.DirectionalLight(0xffffff, V.sun); sun.position.copy(new THREE.Vector3(-1, 2, 1).normalize().multiplyScalar(5).transformDirection(cam.matrixWorld)); scene.add(sun);
  return { scene, holder, cam, V };
}
async function loadModel(k) {
  const M = MODELS[k], gl = await new GLTFLoader().loadAsync(BASE + M.glb);
  const tex = await new THREE.TextureLoader().loadAsync(BASE + M.tex); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = M.flipY; tex.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  gl.scene.traverse((o) => { if (o.isMesh) { o.material = mat; o.frustumCulled = false; } });
  const mixer = new THREE.AnimationMixer(gl.scene), acts = {};
  gl.animations.forEach((c) => { const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); acts[c.name] = a; });
  const wrap = new THREE.Group(); wrap.add(gl.scene);
  models[k] = { root: wrap, mixer, acts, cur: null, n: Object.fromEntries(gl.animations.map((c) => [c.name, Math.round(c.duration)])) };
}
export async function init() {
  glc = document.createElement('canvas'); glc.width = GLW; glc.height = GLH;
  renderer = new THREE.WebGLRenderer({ canvas: glc, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  glc.addEventListener('webglcontextrestored', () => { gen++; });   // 폰이 그래픽을 한 번 비웠다가 돌려주면 전부 다시 그림
  renderer.setPixelRatio(1); renderer.setClearColor(0, 0); renderer.autoClear = false;
  for (const k in VIEWS) views[k] = mkView(VIEWS[k]);
  await Promise.all(Object.keys(MODELS).map(loadModel));
  // 처음 그릴 때의 그래픽 준비를 미리 끝내 둠
  const tmp = document.createElement('canvas'); tmp.width = 64; tmp.height = 80; const cx = tmp.getContext('2d');
  for (const c in KINDS) draw(cx, c, 0, 0, 64, 80);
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
  if (M.root.parent !== view.holder) view.holder.add(M.root);
  view.holder.rotation.y = ROT[dir] || 0;
  M.root.position.set(view.V.ox || 0, 0, view.V.oz || 0);
  const k = (w * SS <= GLW && h * SS <= GLH) ? SS : 1, gw = Math.min(GLW, w * k), gh = Math.min(GLH, h * k);
  renderer.setViewport(0, 0, gw, gh); renderer.setScissor(0, 0, gw, gh); renderer.setScissorTest(true); renderer.clear();
  renderer.render(view.scene, view.cam);
  ctx.clearRect(0, 0, w, h); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(glc, 0, GLH - gh, gw, gh, 0, 0, w, h);
  const dt = performance.now() - t0; stat.draws++; stat.ms += dt; if (dt > stat.max) stat.max = dt;
  return true;
}
// 게임 화면에 붙이기: 매 장면마다 .cust 자리를 살펴보고, 보여 줄 장면이 바뀐 자리만 다시 그림
export function attach(root) {
  const css = document.createElement('style');
  css.textContent = Object.keys(KINDS).map((c) => '.' + c).join(',') + '{background-image:none!important}.cust>canvas.l3{position:absolute;left:0;top:0;display:block;pointer-events:none}';
  document.head.appendChild(css);
  const px = (s) => parseFloat(s) || 0;
  const tick = () => {
    requestAnimationFrame(tick);
    const els = root.querySelectorAll('.cust'); if (!els.length) return;
    const sc = root.getBoundingClientRect().width / 844, pr = Math.min(3, Math.max(1, (window.devicePixelRatio || 1) * sc));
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
  };
  requestAnimationFrame(tick);
  if (/[?&]stat=1/.test(location.search)) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:4px;top:4px;z-index:99999;background:rgba(0,0,0,.6);color:#fff;font:11px sans-serif;padding:2px 6px;border-radius:4px;pointer-events:none'; document.body.appendChild(d);
    let n0 = 0, m0 = 0; setInterval(() => { const n = stat.draws - n0, m = stat.ms - m0; n0 = stat.draws; m0 = stat.ms; d.textContent = '3D ' + n + '번/초 · 한 번 ' + (n ? (m / n).toFixed(2) : '0') + 'ms · 최대 ' + stat.max.toFixed(1) + 'ms'; }, 1000); }
}
export { stat, KINDS, VIEWS };
window.__l3 = { init, draw, attach, stat, KINDS, VIEWS };
