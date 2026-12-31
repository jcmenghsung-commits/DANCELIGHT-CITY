// 六套原創空間的幾何與燈具定義。單位：公尺，Y 軸向上。
// 頁面顯示、光照計算與 GLB 匯出都共用這個檔案，改一處即可。

const lin = h => [16, 8, 0].map(s => { const v = ((h >> s) & 255) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
// 圖樣：0 素面 1 方磚 2 木板 3 紅磚 4 瓦片 5 石材 6 草地 7 水面 8 直紋板 9 織品
export const M = (hex, o = {}) => ({ hex, c: lin(hex), p: 0, s: 1, e: -1, k: 1, g: 0, nb: 0, ...o });
export const LAYERS = ['基礎光', '任務光', '重點光', '氛圍光', '引導光'];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(...a);
const norm = a => { const l = len(a) || 1; return a.map(v => v / l); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const PI = Math.PI;

export class Builder {
  constructor(seed = 7) {
    this.pos = []; this.nor = []; this.uv = []; this.mat = []; this.smp = [];
    this.idx = []; this.gidx = []; this.mats = []; this.glass = []; this.lights = []; this.fix = new Map();
    this.st = []; this.r = seed; this.keys = new Map(); this.grids = [];
  }
  rnd() { this.r = (this.r * 16807) % 2147483647; return (this.r & 0xfffff) / 0xfffff; }
  at(x, y, z, ry, fn) { this.st.push([x, y, z, Math.cos(ry), Math.sin(ry)]); fn(); this.st.pop(); }
  T(p) { for (let i = this.st.length - 1; i >= 0; i--) { const [x, y, z, c, s] = this.st[i]; p = [p[0] * c + p[2] * s + x, p[1] + y, -p[0] * s + p[2] * c + z]; } return p; }
  mid(m) { const k = m.hex + '|' + m.p + '|' + m.s + '|' + m.e + '|' + m.k + '|' + m.g + '|' + m.nb; let i = this.keys.get(k); if (i === undefined) { i = this.mats.push(m) - 1; this.keys.set(k, i); } return i; }
  // 任意參數曲面
  surf(fn, nu, nv, m, lu = 1, lv = 1, flip = false) {
    const b = this.pos.length / 3, id = this.mid(m), P = []; if (nu > 2 && nv > 2) this.grids.push([b, nu, nv]);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(this.T(fn(i / nu, j / nv)));
    const W = nu + 1, g = (i, j) => P[Math.max(0, Math.min(nv, j)) * W + Math.max(0, Math.min(nu, i))];
    const shut = len(sub(P[Math.min(P.length - 1, W)], P[Math.min(P.length - 1, W + nu)])) < 1e-6; // 首尾相接的曲面
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = g(i, j);
      let n = cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)));
      if (len(n) < 1e-9) n = cross(sub(g(i + 1, j ? j - 1 : 1), g(i - 1, j ? j - 1 : 1)), sub(g(i, 1), g(i, 0)));
      n = norm(n); if (flip) n = n.map(v => -v);
      // 取樣點略往面內縮，避免角落漏光
      let q = p; const pull = t => { const d = sub(t, p), l = len(d); if (l > 1e-6) q = add(q, d, Math.min(.03, l * .15) / l); };
      if (!shut) { if (i === 0) pull(g(1, j)); if (i === nu) pull(g(nu - 1, j)); }
      if (j === 0) pull(g(i, 1)); if (j === nv) pull(g(i, nv - 1));
      this.pos.push(...p); this.nor.push(...n); this.uv.push(i / nu * lu, j / nv * lv); this.mat.push(id);
      this.smp.push(...add(q, n, .012));
    }
    const out = m.g ? this.gidx : this.idx;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = b + j * W + i, q = [a, a + 1, a + W + 1, a + W];
      flip ? out.push(q[0], q[2], q[1], q[0], q[3], q[2]) : out.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  patch(a, b, c, d, m, res = 99) {
    const lu = Math.max(len(sub(b, a)), len(sub(c, d))), lv = Math.max(len(sub(d, a)), len(sub(c, b)));
    this.surf((u, v) => mix(mix(a, b, u), mix(d, c, u), v), Math.max(1, Math.ceil(lu / res)), Math.max(1, Math.ceil(lv / res)), m, lu, lv);
  }
  floor(x0, x1, z0, z1, y, m, res) { this.patch([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], m, res); }
  ceil(x0, x1, z0, z1, y, m, res) { this.patch([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], m, res); }
  // 牆：由 p 走到 q，正面朝左手側；ops 為開口 [起, 迄, 下緣, 上緣]
  wall(p, q, y0, y1, m, res, ops = [], th = .18, rm = m) {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [-d[1], d[0]];
    const P = (s, y, o = 0) => [p[0] + d[0] * s - n[0] * o, y, p[1] + d[1] * s - n[1] * o];
    const f = (s, e, a, b) => { if (e - s > .001 && b - a > .001) this.patch(P(s, a), P(e, a), P(e, b), P(s, b), m, res); };
    let s = 0;
    for (const [a, b, lo, hi] of ops) {
      f(s, a, y0, y1); f(a, b, y0, lo); f(a, b, hi, y1); s = b;
      this.patch(P(a, lo), P(a, lo, th), P(a, hi, th), P(a, hi), rm, .4); this.patch(P(b, lo, th), P(b, lo), P(b, hi), P(b, hi, th), rm, .4);
      this.patch(P(a, hi), P(a, hi, th), P(b, hi, th), P(b, hi), rm, .4); if (lo > y0) this.patch(P(a, lo, th), P(a, lo), P(b, lo), P(b, lo, th), rm, .4);
    }
    f(s, L, y0, y1);
  }
  box(cx, y, cz, w, h, d, m, o = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, r = o.res || 99, t = o.top || m, F = o.f || 'fblrtu';
    const W = (a, b) => this.patch([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]], m, r);
    if (F.includes('f')) W([x0, z1], [x1, z1]); if (F.includes('r')) W([x1, z1], [x1, z0]);
    if (F.includes('b')) W([x1, z0], [x0, z0]); if (F.includes('l')) W([x0, z0], [x0, z1]);
    if (F.includes('t')) this.floor(x0, x1, z0, z1, y + h, t, r); if (F.includes('u') && y > .02) this.ceil(x0, x1, z0, z1, y, m, r);
  }
  tube(a, b, r, m, seg = 8, r2 = r, res = 99, caps = false) {
    const ax = norm(sub(b, a)), t = norm(cross(ax, Math.abs(ax[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), s = cross(ax, t), L = len(sub(b, a));
    const ring = (c, R, u) => { const w = -u * 2 * PI; return add(add(c, t, Math.cos(w) * R), s, Math.sin(w) * R); };
    this.surf((u, v) => ring(mix(a, b, v), r + (r2 - r) * v, u), seg, Math.max(1, Math.ceil(L / res)), m, 2 * PI * r, L, true);
    if (caps) { this.surf((u, v) => ring(b, r2 * (1 - v) + 1e-4, u), seg, 1, m, 1, 1, true); this.surf((u, v) => ring(a, r * v + 1e-4, u), seg, 1, m, 1, 1, true); }
  }
  cyl(x, y, z, r, h, m, o = {}) { this.tube([x, y, z], [x, y + h, z], r, m, o.seg || 14, o.r2 ?? r, o.res || 99, o.caps ?? true); }
  blob(x, y, z, r, m, sy = 1, nu = 10, nv = 7, amp = .18) {
    const a = this.rnd() * 9, b = this.rnd() * 9;
    this.surf((u, v) => { const t = u * 2 * PI, f = v * PI, k = r * (1 + amp * Math.sin(3 * t + a) * Math.sin(2 * f + b) + amp * .6 * Math.sin(5 * t + b)*Math.sin(f)); return [x - Math.cos(t) * Math.sin(f) * k, y - Math.cos(f) * k * sy, z + Math.sin(t) * Math.sin(f) * k]; }, nu, nv, m);
  }
  tree(x, y, z, h, leaf, bark, n = 6) {
    this.tube([x, y, z], [x + .1, y + h * .55, z + .05], .05 * h * .45, bark, 7, .03 * h * .4, .5);
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + this.rnd(), d = h * .17 * (i ? 1 : 0); this.blob(x + Math.cos(a) * d, y + h * (.62 + this.rnd() * .22), z + Math.sin(a) * d, h * (.16 + this.rnd() * .06), leaf, .85, 12, 8, .22); }
  }
  person(x, z, ry, top, bot, y = 0) {
    const skin = SK; this.at(x, y, z, ry, () => {
      this.tube([-.09, 0, 0], [-.08, .82, 0], .07, bot, 7, .09); this.tube([.09, 0, .06], [.08, .82, 0], .07, bot, 7, .09);
      this.tube([0, .8, 0], [0, 1.42, 0], .17, top, 9, .19, 99, true); this.tube([-.23, 1.38, 0], [-.27, .85, .06], .05, top, 6); this.tube([.23, 1.38, 0], [.27, .85, .06], .05, top, 6);
      this.blob(0, 1.62, 0, .12, skin, 1.2, 9, 7, 0);
    });
  }
  pane(a, b, c, d, op = .1) { this.glass.push([this.T(a), this.T(b), this.T(c), this.T(d), op]); }

  // ── 燈具 ──
  tally(l, n, w, q, unit) { const k = l + n, f = this.fix.get(k) || { l, n, w, q: 0, unit }; f.q += q; this.fix.set(k, f); }
  emit(l, p, d, lm, b) { this.lights.push({ l, p: this.T(p), d: norm(sub(this.T(add(p, d)), this.T(p))), lm, b }); }
  panel(l, x, y, z, w, d, o) {
    this.tally(l, o.n, o.w, 1, '盞'); this.box(x, y - .015, z, w + .04, .03, d + .04, FX, { f: 'fblru' });
    this.ceil(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - .02, EM[l]);
    const nx = w > .9 ? 4 : 2, nz = d > .9 ? 4 : 2;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) this.emit(l, [x + ((i + .5) / nx - .5) * w, y - .03, z + ((j + .5) / nz - .5) * d], [0, -1, 0], o.lm / nx / nz, 110);
  }
  down(l, x, y, z, o) {
    this.tally(l, o.n, o.w, 1, '盞'); const r = o.r || .055;
    this.surf((u, v) => [x + Math.cos(-u * 6.2832) * r * (1 - v), y - .006, z + Math.sin(-u * 6.2832) * r * (1 - v)], 12, 1, EM[l], 1, 1, true);
    this.surf((u, v) => [x + Math.cos(-u * 6.2832) * r * (1.35 - .35 * v), y - .008, z + Math.sin(-u * 6.2832) * r * (1.35 - .35 * v)], 12, 1, FX, 1, 1, true);
    this.emit(l, [x, y - .03, z], o.d || [0, -1, 0], o.lm, o.b);
  }
  track(l, p, t, o) {
    this.tally(l, o.n, o.w, 1, '盞'); const d = norm(sub(t, p)), r = o.r || .042, a = add(p, d, -.07), b = add(p, d, .09), m = o.m || FXD;
    this.tube(a, b, r, m, 10, r, 99, true); this.tube(add(b, d, .001), add(b, d, .004), r * .8, EM[l], 10, r * .8, 99, true);
    if (o.stem) this.tube([p[0], p[1], p[2]], [p[0], o.stem, p[2]], .012, m, 6);
    this.emit(l, add(p, d, .11), d, o.lm, o.b);
  }
  line(l, a, b, dir, o) {
    const L = len(sub(b, a)), n = Math.max(1, Math.round(L / (o.step || .5))); this.tally(l, o.n, o.w, L, 'm');
    if (!o.hide) this.tube(a, b, o.r || .018, EM[l], 6, o.r || .018, 99, true);
    for (let i = 0; i < n; i++) this.emit(l, add(mix(a, b, (i + .5) / n), norm(dir), .04), dir, o.lm * L / n, o.b || 115);
  }
}
const SK = M(0xc99a78, { n: '人物' }), FX = M(0xe8e6e0, { n: '燈具外殼', nb: 1 }), FXD = M(0x22242a, { n: '燈具外殼深色', nb: 1 });
const EM = [0, 1, 2, 3, 4].map(l => M(0xf4f1ea, { n: '發光面' + LAYERS[l], e: l, k: 1, nb: 1 }));
const WHITE = M(0xe9e6df, { n: '白漆' }), WARMW = M(0xe0d8ca, { n: '米白牆' }), CEIL = M(0xe6e4de, { n: '天花' });
const OAK = M(0xb98d5c, { n: '橡木', p: 2 }), OAKD = M(0x7d5535, { n: '深木', p: 2 }), PLY = M(0xc9a878, { n: '淺木' });
const STEEL = M(0x8d9298, { n: '金屬' }), DARK = M(0x2a2c31, { n: '深灰' }), BLACK = M(0x17181b, { n: '黑' });
const LEAF = M(0x51703f, { n: '葉' }), LEAF2 = M(0x40603f, { n: '葉深' }), BARK = M(0x5c4634, { n: '樹幹' }), SOIL = M(0x4a382b, { n: '土' });
const shirts = [0x9c4a3a, 0x3f5f7f, 0xc9b48a, 0x55684f, 0x77706a].map(h => M(h, { n: '衣物' })), pants = M(0x31343c, { n: '褲' });

// ───────────────────────── 1 教室 ─────────────────────────
function classroom() {
  const B = new Builder(11), FL = M(0xb99a72, { n: '木地板', p: 2, s: 1, g: .1 }), W = M(0xe6e1d4, { n: '教室牆' }), G = M(0x2f5a49, { n: '黑板' }), CUB = M(0xd3b48a, { n: '矮櫃' });
  const X = 4.7, Z = 4.1, H = 3.2;
  B.floor(-X, X, -Z, Z, 0, FL, .16); B.ceil(-X, X, -Z, Z, H, CEIL, .2);
  B.wall([-X, -Z], [X, -Z], 0, H, W, .14); // 前牆
  B.wall([X, -Z], [X, Z], 0, H, W, .16, [[.7, 1.7, 0, 2.2], [2.6, 4.2, 1.9, 2.6], [4.8, 6.4, 1.9, 2.6]]);
  B.wall([X, Z], [-X, Z], 0, H, W, .14); B.wall([-X, Z], [-X, -Z], 0, H, W, .16, [[.7, 2.6, .9, 2.7], [3.1, 5, .9, 2.7], [5.5, 7.4, .9, 2.7]], .25);
  for (const z of [2.45, .05, -2.35]) { B.pane([-X - .1, .9, z + .95], [-X - .1, .9, z - .95], [-X - .1, 2.7, z - .95], [-X - .1, 2.7, z + .95]); B.box(-X - .1, .9, z, .05, 1.8, .05, WHITE); B.box(-X - .1, 1.9, z, .04, .04, 1.9, WHITE); }
  B.box(X + .1, 0, -Z + 1.2, .06, 2.2, 1, M(0x3d6c8c, { n: '門' })); B.box(X + .06, .95, -Z + 1.58, .05, .16, .03, STEEL);
  // 講台、黑板
  B.box(0, 0, -Z + .75, 5.6, .14, 1.5, OAK, { res: .2 }); B.box(0, .98, -Z + .03, 4.6, 1.3, .05, G, { res: .12, f: 'fblrt' });
  B.box(0, .93, -Z + .07, 4.7, .05, .12, PLY); B.box(-3.35, 1.05, -Z + .03, 1.5, 1.1, .04, M(0xf2f1ec, { n: '白板' }), { res: .2 });
  B.box(1.7, .14, -Z + 1.1, 1.3, .8, .55, PLY, { res: .25 });
  // 課桌椅：小組式排列
  const dk = M(0xd8bb8c, { n: '桌面' }), ch = [0x4f86a6, 0xd98a4a, 0x6f9a62].map(h => M(h, { n: '椅' }));
  const desk = (x, z, r, c) => B.at(x, 0, z, r, () => {
    B.box(0, .66, 0, .66, .035, .46, dk, { res: .16 }); for (const [a, b] of [[-.28, -.18], [.28, -.18], [-.28, .18], [.28, .18]]) B.tube([a, 0, b], [a, .66, b], .014, STEEL, 6);
    B.box(0, .4, .46, .38, .03, .36, ch[c]); B.box(0, .52, .64, .38, .3, .025, ch[c]); for (const [a, b] of [[-.16, .31], [.16, .31], [-.16, .62], [.16, .62]]) B.tube([a, 0, b], [a, .41, b], .011, STEEL, 5);
    if (B.rnd() > .35) B.box(-.1 + B.rnd() * .2, .695, 0, .19, .012, .26, M(0xf3efe4, { n: '紙本' }));
  });
  [[-2.55, -.95], [0, -.95], [2.55, -.95], [-2.55, 1.15], [0, 1.15]].forEach(([x, z], i) => { const c = i % 3; desk(x - .34, z, 0, c); desk(x + .34, z, 0, c); desk(x - .34, z - .47, PI, c); desk(x + .34, z - .47, PI, c); });
  // 後牆作品展示與矮櫃
  B.box(-1.1, 1.15, Z - .03, 5.2, 1.35, .05, M(0xcdb591, { n: '軟木板' }), { res: .13, f: 'bt' });
  for (let i = 0; i < 14; i++) { const c = M([0xe8a33d, 0x5b93b8, 0xd96b4c, 0x7dae7a, 0xf0e6cf, 0x9c7bb0][i % 6], { n: '作品' }); B.box(-3.3 + (i % 7) * .73, 1.28 + (i > 6 ? .62 : 0), Z - .06, .44, .46, .008, c, { f: 'b', res: .15 }); }
  for (let i = 0; i < 6; i++) { const x = -3.4 + i * .92; B.box(x, 0, Z - .2, .9, .05, .4, CUB); B.box(x, .82, Z - .2, .92, .04, .42, CUB, { res: .3 }); B.box(x - .44, .05, Z - .2, .03, .78, .4, CUB); B.box(x, .42, Z - .2, .88, .02, .38, CUB); for (let k = 0; k < 5; k++) B.box(x - .32 + k * .14, .45, Z - .22, .1, .2 + B.rnd() * .12, .24, M([0xb84f3e, 0x3d6c8c, 0xe2b04a, 0x5e8a5a][(i + k) % 4], { n: '書' }), { f: 'btlr' }); }
  // 閱讀角
  B.cyl(3.3, 0, 2.3, 1.15, .02, M(0xc7694a, { n: '地毯', p: 9 }), { seg: 28 }); B.cyl(3.9, .02, 1.7, .32, .3, shirts[2]); B.cyl(2.7, .02, 2.9, .32, .3, M(0x5b93b8, { n: '坐墊' })); B.cyl(3.4, .02, 2.95, .3, .28, M(0xe2b04a, { n: '坐墊' }));
  B.box(4.45, 0, 2.6, .4, 1.1, 1.5, CUB, { res: .3 }); B.tree(4.15, 0, 3.65, 1.7, LEAF, BARK, 5); B.cyl(4.15, 0, 3.65, .2, .34, WHITE);
  B.person(1.2, -2.95, .3, shirts[1], pants, .14);
  // 燈具
  for (const x of [-3, 0, 3]) for (const z of [-2.2, -.2, 1.9]) { B.panel(0, x, 2.86, z, .3, 1.2, { n: '懸吊格柵燈 1.2 m', w: 36, lm: 4300 }); for (const d of [-.45, .45]) B.tube([x, 2.86, z + d], [x, H, z + d], .006, FXD, 4); }
  for (const x of [-1.5, 0, 1.5]) { B.tally(1, '黑板專用燈 1.2 m', 28, 1, '盞'); B.box(x, 2.8, -Z + .95, 1.2, .07, .09, FX); B.patch([x - .58, 2.8, -Z + .9], [x + .58, 2.8, -Z + .9], [x + .58, 2.798, -Z + .99], [x - .58, 2.798, -Z + .99], EM[1]); for (const d of [-.4, 0, .4]) B.emit(1, [x + d, 2.77, -Z + .92], [0, -.86, -.62], 1000, 74); }
  B.box(-1.1, H - .05, Z - 1.25, 5.2, .035, .04, FXD); for (const x of [-3.1, -2.1, -1.1, -.1, .9]) B.track(2, [x, H - .16, Z - 1.25], [x, 1.75, Z], { n: '軌道投射燈 36°', w: 12, lm: 1050, b: 36, stem: H - .03 });
  B.line(3, [-3.85, .9, Z - .03], [1.6, .9, Z - .03], [0, 1, -.15], { n: '矮櫃間接燈帶', w: 9.6, lm: 800, r: .01 });
  B.tally(3, '閱讀角球形吊燈', 15, 1, '盞'); B.blob(3.3, 2.05, 2.3, .22, EM[3], 1, 14, 10, 0); B.tube([3.3, 2.27, 2.3], [3.3, H, 2.3], .008, FXD, 5); for (const d of [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) B.emit(3, [3.3 + d[0] * .24, 2.05 + d[1] * .24, 2.3 + d[2] * .24], d, 260, 120);
  for (const [x, z, d] of [[X - .02, -3.75, -1], [X - .02, -1.6, -1], [X - .02, .4, -1], [-X + .02, 3.6, 1], [-X + .02, .6, 1]]) { B.tally(4, '壁面腳燈', 2, 1, '盞'); B.box(x, .28, z, .02, .07, .16, EM[4]); B.emit(4, [x + d * .04, .3, z], [d * .5, -.8, 0], 110, 100); }
  return { B, day: 1, sun: [-.75, .55, .35], k: [4000, 4000, 3500, 2700, 2700], bg: 'day',
    views: [['教室後方', [-3.6, 2.1, 3.6], [1, .95, -2.6], 62], ['看黑板', [.3, 1.35, 2.6], [0, 1.5, -4.1], 58], ['作品牆', [.9, 1.6, -2.4], [-.9, 1.2, 4.1], 58], ['整體剖視', [8.5, 8.5, 9.5], [0, .8, .2], 38]] };
}

// ───────────────────────── 2 商場中庭 ─────────────────────────
function atrium() {
  const B = new Builder(23), FL = M(0xcfc6b8, { n: '石材地坪', p: 1, s: 1.2, g: .3 }), FL2 = M(0xc3b9aa, { n: '樓面石材', p: 1, s: 1.2 }), SL = M(0xe4dfd5, { n: '樓板白' }), COP = M(0xa8714a, { n: '銅色板', p: 8 });
  const RI = 8.2, RO = 13, RS = 15.6, N = 48, FH = 4.4, P = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const ring = (r0, r1, y, m, res, up, a0 = 0, a1 = 2 * PI) => { const L = r1 * (a1 - a0); B.surf((u, v) => P(r0 + (r1 - r0) * v, a0 + (a1 - a0) * u, y), Math.ceil(L / res), Math.max(1, Math.ceil((r1 - r0) / res)), m, L, r1 - r0, !up); };
  const drum = (r, y0, y1, m, res, inw, a0 = 0, a1 = 2 * PI) => { const L = r * (a1 - a0); B.surf((u, v) => P(r, a0 + (a1 - a0) * u, y0 + (y1 - y0) * v), Math.ceil(L / res), Math.max(1, Math.ceil((y1 - y0) / res)), m, L, y1 - y0, !inw); };
  ring(.01, RO, 0, FL, .36, true);
  for (let f = 0; f < 3; f++) {
    const y = f * FH, top = y + FH - .75;
    if (f) { ring(RI, RO, y, FL2, .4, true); drum(RI, y - .75, y + .12, f === 1 ? COP : SL, .3, true); }
    ring(RI + (f === 2 ? 0 : 0), RO, y + FH - .75, SL, .34, false);
    // 店面：16 開間，內凹 2.6 m
    const n = 16, st = 2 * PI / n;
    for (let i = 0; i < n; i++) {
      const a = i * st, w = .16, a0 = a + w / RO * 2.2, a1 = a + st - w / RO * 2.2, hue = [0x8c4a3c, 0x3f5a6b, 0xc7a46a, 0x5d6b4c, 0xb9b0a2, 0x6b4a5c, 0xd0c4b0, 0x34414a][(i * 3 + f * 5) % 8], sm = M(hue, { n: '店面' });
      drum(RO, y, top, SL, .5, true, a - w / RO * 2.2 + (i ? 0 : 0), a0); drum(RO, y + 3.05, top, sm, .4, true, a0, a1);
      ring(RO, RS, y + .01, M(0xa98e70, { n: '店內木地板', p: 2 }), .7, true, a0, a1); ring(RO, RS, y + 3.05, SL, .8, false, a0, a1); drum(RS, y, y + 3.05, sm, .5, true, a0, a1);
      for (const [q, fl] of [[a0, 0], [a1, 1]]) B.surf((u, v) => P(RO + (RS - RO) * u, q, y + 3.05 * v), 5, 5, SL, 2.6, 3, !!fl);
      B.at(...P(0, 0, y), 0, () => { const c = (a0 + a1) / 2; B.at(Math.cos(c) * 14.7, 0, Math.sin(c) * 14.7, -c + PI / 2, () => {
        if (i % 3 === 0) { B.person(-.9, 0, PI, shirts[i % 5], pants); B.box(.6, 0, 0, 1.2, .85, .5, OAK, { res: .4 }); for (let k = 0; k < 3; k++) B.box(.25 + k * .35, .85, 0, .2, .16 + B.rnd() * .2, .2, M([0xd9c7a8, 0x8c4a3c, 0x44606e][k], { n: '商品' })); }
        else if (i % 3 === 1) { for (const s of [.4, 1.1, 1.8]) { B.box(0, s, .55, 2.9, .04, .4, OAKD); for (let k = 0; k < 9; k++) B.box(-1.25 + k * .31, s + .04, .55, .18, .15 + B.rnd() * .28, .2, M([0xe0d2b8, 0xb0603e, 0x5a7a86, 0x8a8f5a][(k + i) % 4], { n: '商品' }), { f: 'fblrt' }); } }
        else { B.tube([-1.3, 1.6, .2], [1.3, 1.6, .2], .02, STEEL, 6); for (let k = 0; k < 11; k++) B.box(-1.15 + k * .23, .75, .2, .05, .82, .42, shirts[(k + f) % 5]); B.box(0, 0, -.5, .9, .5, .9, WHITE); }
      }); });
      B.track(2, P(RO - 1.1, a + st / 2, top - .14), P(RO + 1.5, a + st / 2, y + 1.1), { n: '店面軌道投射燈 24°', w: 20, lm: 2300, b: 30, stem: top, m: FX });
    }
    // 迴廊筒燈、扶手
    for (let i = 0; i < 24; i++) B.down(0, ...P(10.4, (i + .5) / 24 * 2 * PI, top), { n: '防眩筒燈 60°', w: 15, lm: 1500, b: 60, r: .07 });
    if (f) { for (let i = 0; i < N; i++) { const a = i / N * 2 * PI, b = (i + 1) / N * 2 * PI; B.pane(P(RI, a, y + .12), P(RI, b, y + .12), P(RI, b, y + 1.05), P(RI, a, y + 1.05), .08); B.tube(P(RI, a, y + 1.08), P(RI, b, y + 1.08), .03, STEEL, 6); } }
    for (let i = 0; i < 8; i++) B.tube(P(9, (i + .5) / 8 * 2 * PI, y), P(9, (i + .5) / 8 * 2 * PI, top), .22, SL, 14, .22, .45);
    // 樓板邊燈帶
    if (f) for (let i = 0; i < N; i++) B.line(3, P(RI - .06, i / N * 2 * PI, y - .8), P(RI - .06, (i + 1) / N * 2 * PI, y - .8), [0, -1, 0], { n: '樓板環形燈帶', w: 14.4, lm: 900, step: 1.2, r: .035 });
  }
  // 屋頂與天窗
  const RT = 3 * FH - .75; ring(RI, RO, RT + .02, SL, 2, true);
  drum(RI, RT, RT + 1.4, SL, .5, true); for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; B.tube(P(RI, a, RT + 1.4), [0, RT + 3, 0], .07, SL, 6); } for (const [r, h] of [[5.6, 1.93], [2.8, 2.47]]) for (let i = 0; i < 24; i++) B.tube(P(r, i / 24 * 6.2832, RT + h), P(r, (i + 1) / 24 * 6.2832, RT + h), .04, SL, 5);
  // 懸吊光環（三環錯層）
  for (const [r, y, cx, cz] of [[3.1, 7.6, -.6, .3], [2.2, 9, 1, -.8], [1.4, 6.3, 1.5, 1.4]]) { const n = Math.round(r * 9); for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; B.line(3, [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [cx + Math.cos(b) * r, y, cz + Math.sin(b) * r], [0, -1, 0], { n: '懸吊光環', w: 20, lm: 1700, step: 1, r: .05 }); } for (let i = 0; i < 4; i++) B.tube([cx + Math.cos(i * 1.57) * r, y, cz + Math.sin(i * 1.57) * r], [cx + Math.cos(i * 1.57) * r, RT + 1.6, cz + Math.sin(i * 1.57) * r], .008, STEEL, 4); }
  // 中央綠島與環形座椅
  B.cyl(0, 0, 0, 2.7, .5, WHITE, { seg: 40, res: .2 }); B.surf((u, v) => P(2.45 * (1 - v) + .01, -u * 6.2832, .52), 30, 4, SOIL, 1, 1, true);
  for (const [x, z, h] of [[-.9, .5, 4.4], [1.1, -.6, 3.6], [.4, 1.3, 2.8]]) B.tree(x, .5, z, h, LEAF, BARK, 8); for (let i = 0; i < 16; i++) { const a = i * .39; B.blob(Math.cos(a) * 1.9, .66, Math.sin(a) * 1.9, .3, i % 2 ? LEAF2 : LEAF, .8, 8, 6); }
  ring(2.75, 3.35, .46, OAK, .3, true); drum(3.35, .36, .46, OAK, .4, false); ring(2.75, 3.3, .36, OAK, .5, false);
  for (let i = 0; i < 28; i++) B.line(4, P(3.05, i / 28 * 6.2832, .33), P(3.05, (i + 1) / 28 * 6.2832, .33), [0, -1, 0], { n: '座椅底部燈帶', w: 7.2, lm: 420, step: .7, r: .012 });
  for (let i = 0; i < 6; i++) B.track(2, P(2.2, i * 1.047, .72), P(.4, i * 1.047, 3.4), { n: '樹木投射燈 24°', w: 9, lm: 800, b: 32 });
  // 手扶梯
  B.at(0, 0, 0, -.42, () => { for (const z of [-.62, .62]) {
    const a = [-1.2 + 5.2, 0, z], S = z < 0 ? 1 : 1, x0 = 3.9, x1 = 9.2, n = 22; const st = M(0x54585e, { n: '梯級', p: 8 });
    for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * i / n, h = FH * (i + 1) / n; B.patch([x, h - .2, z + .42], [x, h - .2, z - .42], [x, h, z - .42], [x, h, z + .42], st); B.floor(x, x + (x1 - x0) / n, z - .42, z + .42, h, st); }
    for (const s of [-.5, .5]) { B.patch(...(s > 0 ? [[x0, -.0, z + s], [x1, FH - .5, z + s], [x1, FH + .1, z + s], [x0, .35, z + s]] : [[x1, FH - .5, z + s], [x0, 0, z + s], [x0, .35, z + s], [x1, FH + .1, z + s]]), STEEL, .5); B.pane([x0, .35, z + s], [x1, FH + .1, z + s], [x1, FH + .95, z + s], [x0, 1.1, z + s], .08); B.tube([x0, 1.12, z + s], [x1, FH + .97, z + s], .04, BLACK, 6); }
    B.patch([x0, 0, z - .5], [x1, FH - .5, z - .5], [x1, FH - .5, z + .5], [x0, 0, z + .5], STEEL, .6);
    B.line(4, [x0, .3, z - .44], [x1, FH + .05, z - .44], [0, .3, 1], { n: '扶梯踢腳燈帶', w: 7.2, lm: 380, r: .012 });
  } });
  // 服務台（任務）
  B.at(-5.4, 0, 3.4, .55, () => { B.box(0, 0, 0, 2.6, 1.05, .7, OAK, { res: .25, top: WHITE }); B.box(0, 0, -.9, 2.2, .75, .5, WHITE); B.person(0, -.5, 0, shirts[1], pants); B.box(0, 2.55, 0, 2.8, .12, .8, OAKD); for (const s of [-1.3, 1.3]) B.tube([s, 0, -.3], [s, 2.55, -.3], .03, DARK, 6); for (const s of [-.9, -.3, .3, .9]) B.down(1, s, 2.55, .05, { n: '服務台筒燈 50°', w: 10, lm: 950, b: 50 }); });
  for (const [x, z] of [[7, 0], [6.8, 6], [-7.2, -5.6]]) for (const d of [-.5, .5]) B.down(1, x + d, FH - .75, z, { n: '扶梯口筒燈 50°', w: 15, lm: 1500, b: 50 });
  [[4.9, 4.4, 1], [-3.8, -3.4, 2.4], [-4.3, -3, .6], [3.4, 6.4, 2.6], [6.6, -2.6, -1], [-6.4, .4, 1.8]].forEach(([x, z, r], i) => B.person(x, z, r, shirts[i % 5], pants)); [[9.4, 2.6], [-9.2, 3], [-8.9, -4]].forEach(([x, z], i) => B.person(x, z, i, shirts[i], pants, FH + .01));
  return { B, day: 1, sun: [.25, .92, .3], k: [3500, 4000, 3000, 2700, 2700], bg: 'day', dayK: .8,
    views: [['一樓入口', [-1.2, 1.65, 9.6], [.6, 3.9, -2.4], 66], ['二樓俯視', [6.2, 6.1, 6.9], [-2.4, 1.6, -2.6], 60], ['仰望光環', [3.9, .8, -3.4], [-.6, 8.4, .6], 72], ['整體剖視', [21, 15, 21], [-1, 5, -1], 36, [.7071, 0, .7071, 3.7]]] };
}

// ───────────────────────── 3 紅磚合院 ─────────────────────────
function courtyard() {
  const B = new Builder(31), BR = M(0xa9553a, { n: '紅磚', p: 3 }), PV = M(0x9a6d55, { n: '紅磚埕', p: 1, s: .4 }), ST = M(0x9b968c, { n: '石材', p: 5 }), LM = M(0xe0d6c3, { n: '灰泥牆' }), RF = M(0x8a4632, { n: '紅瓦', p: 4 }), WD = M(0x5a3524, { n: '木構' }), GR = M(0x55643a, { n: '草地', p: 6 }), WINL = M(0xf2c98a, { n: '室內燈火', e: 3, k: .5, nb: 1 }), DR = M(0x7a2f22, { n: '木門' });
  B.floor(-26, 26, -22, 20, -.06, GR, .8); B.floor(-7.2, 7.2, -6.6, 8.6, 0, PV, .2); B.floor(-1.1, 1.1, 8.6, 20, .0, ST, .25);
  const roof = (L, W, y, H, up) => { // 沿 x 展開的兩坡曲面屋頂，兩端起翹
    const e = u => up * Math.abs(2 * u - 1) ** 5, nu = Math.ceil(L / .45);
    for (const s of [1, -1]) { const f = (u, v) => [(u - .5) * L, y + H * ((1 - v) ** 1.45) + e(u) * (1 - v * .4), s * v * W]; B.surf(f, nu, 10, RF, L, W * 1.2, s < 0 ? true : false); B.surf((u, v) => { const p = f(u, v); return [p[0], p[1] - .14, p[2]]; }, Math.ceil(L / .4), 7, WD, L, W, s > 0); B.surf((u, v) => { const p = f(u, 1); return [p[0], p[1] - .14 * (1 - v), p[2]]; }, nu, 1, WD, L, .1, s < 0); }
    const n = 26; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, h = u => y + H + e(u) + .12; const sw = u => Math.max(0, Math.abs(2 * u - 1) - .82) * 1.2; B.tube([(a - .5) * L * 1.02, h(a) + sw(a), 0], [(b - .5) * L * 1.02, h(b) + sw(b), 0], .15, M(0xb96a4a, { n: '屋脊' }), 7); }
    return e;
  };
  const gable = (x, W, y, H, m, s) => B.surf((u, v) => { const z = (u - .5) * 2 * W * .8, t = Math.abs(z) / W; return [x, y + v * H * ((1 - t) ** 1.45) , z * s]; }, 12, 5, m, W * 1.6, H);
  // 正身（主屋）
  B.at(0, 0, -9.6, 0, () => {
    B.box(0, 0, .3, 15.6, .45, 7, ST, { res: .22 }); const y = .45, h = 3.3;
    B.wall([-7.2, 1.7], [7.2, 1.7], y, y + h, BR, .16, [[1.2, 2.6, y + 1, y + 2.3], [3.6, 5, y + 1, y + 2.3], [6.1, 8.3, y, y + 2.6], [9.4, 10.8, y + 1, y + 2.3], [11.8, 13.2, y + 1, y + 2.3]], .22, WD);
    B.wall([7.2, 1.7], [7.2, -2.8], y, y + h, BR, .3); B.wall([7.2, -2.8], [-7.2, -2.8], y, y + h, BR, .8); B.wall([-7.2, -2.8], [-7.2, 1.7], y, y + h, BR, .3);
    for (const x of [-5.3, -2.9, 2.9, 5.3]) { B.patch([x - .7, y + 1, 1.5], [x + .7, y + 1, 1.5], [x + .7, y + 2.3, 1.5], [x - .7, y + 2.3, 1.5], WINL); for (let i = -2; i <= 2; i++) B.box(x + i * .23, y + 1, 1.62, .05, 1.3, .05, WD); B.box(x, y + 1.62, 1.62, 1.4, .05, .05, WD); }
    B.patch([-1.1, y, 1.45], [1.1, y, 1.45], [1.1, y + 2.6, 1.45], [-1.1, y + 2.6, 1.45], WINL); for (const s of [-1, 1]) B.at(s * 1.1, 0, 1.7, s * 1.25, () => B.box(-s * .5, y, 0, 1, 2.6, .06, DR, { res: .4 }));
    B.box(0, y + 2.75, 1.78, 2.2, .5, .08, M(0x2f2018, { n: '匾額' }), { res: .3 }); B.box(0, y + 2.85, 1.83, 1.5, .28, .02, M(0xc79a4a, { n: '匾額金' }));
    for (const x of [-7, -4.1, -1.7, 1.7, 4.1, 7]) { B.cyl(x, y, 3.35, .2, .16, ST); B.cyl(x, y + .16, 3.35, .13, h - .3, WD, { res: .3 }); } B.box(0, y + h - .3, 3.35, 15, .26, .2, WD, { res: .5 });
    for (const x of [-7.21, 7.21]) B.at(x, 0, -.2, 0, () => gable(0, 4.6, y + h, 2.1, BR, x > 0 ? -1 : 1));
    B.at(0, 0, 0, 0, () => roof(16.4, 4.5, y + h - .1, 2.2, .75));
    for (let i = 0; i < 3; i++) B.box(0, 0, 4 + i * .32, 3.2, .45 - i * .15, .34, ST, { res: .16 });
  });
  // 左右護龍
  for (const s of [-1, 1]) B.at(s * 9.6, 0, .7, s * -PI / 2, () => {
    B.box(0, 0, .15, 12.4, .3, 5, ST, { res: .26 }); const y = .3, h = 2.8;
    B.wall([-5.9, 1.45], [5.9, 1.45], y, y + h, BR, .18, [[1, 2.1, y + .9, y + 2], [3.1, 4.2, y, y + 2.2], [5.4, 6.5, y + .9, y + 2], [7.7, 8.8, y, y + 2.2], [9.8, 10.9, y + .9, y + 2]], .2, WD); B.wall([5.9, 1.45], [5.9, -2], y, y + h, LM, .4); B.wall([5.9, -2], [-5.9, -2], y, y + h, LM, .9); B.wall([-5.9, -2], [-5.9, 1.45], y, y + h, LM, .3);
    for (const x of [-4.35, .05, 4.45]) { B.patch([x - .55, y + .9, 1.28], [x + .55, y + .9, 1.28], [x + .55, y + 2, 1.28], [x - .55, y + 2, 1.28], WINL); for (let i = -1; i < 2; i++) B.box(x + i * .27, y + .9, 1.38, .05, 1.1, .05, WD); } for (const x of [-2.25, 2.35]) B.box(x, y, 1.32, 1.1, 2.2, .06, DR, { res: .5 });
    for (const x of [-5.7, -2.9, 0, 2.9, 5.7]) B.cyl(x, y, 2.35, .1, h - .15, WD, { res: .4 }); for (const x of [-5.91, 5.91]) gable(x, 3.4, y + h, 1.5, LM, x > 0 ? -1 : 1);
    roof(12.8, 3.3, y + h - .1, 1.55, .35);
  });
  // 前牆與門樓
  for (const s of [-1, 1]) { B.box(s * 4.6, 0, 8.7, 5.8, 1.15, .3, BR, { res: .22, top: ST }); B.box(s * 1.5, 0, 8.7, .5, 2.7, .5, BR, { res: .2, top: ST }); } B.at(0, 0, 8.7, 0, () => roof(4.4, .95, 2.75, .6, .22));
  // 院中物件
  B.cyl(-3.6, 0, 3.4, .55, .62, ST, { res: .15, r2: .62 }); B.cyl(-3.6, .62, 3.4, .5, .02, M(0x20343a, { n: '水面' })); B.cyl(-2.7, 0, 4.1, .36, .44, M(0x6d4a34, { n: '陶甕' }), { r2: .42 });
  B.cyl(3.7, 0, 3.8, .7, .72, ST, { res: .2 }); for (let i = 0; i < 4; i++) B.cyl(3.7 + Math.cos(i * 1.57 + .5) * 1.2, 0, 3.8 + Math.sin(i * 1.57 + .5) * 1.2, .22, .44, ST); B.cyl(3.7, .72, 3.8, .14, .16, M(0x8c4a3c, { n: '茶壺' }));
  B.tree(-5.2, 0, 6.6, 5.4, LEAF, BARK, 9); B.tree(5.4, 0, 6.7, 3.6, LEAF2, BARK, 7); for (const [x, z, h] of [[-15, -12, 8], [15.5, -13, 9], [-17, 5, 7], [17, 8, 8], [-9, -17, 9], [8, -18, 8], [-13, 14, 6], [12, 15, 7]]) B.tree(x, -.06, z, h, z % 2 ? LEAF : LEAF2, BARK, 9); for (let i = 0; i < 14; i++) B.blob((i % 2 ? 1 : -1) * (2 + B.rnd() * .5 + (i >> 1) * .15), .2, 9.8 + (i >> 1) * 1.4, .42, LEAF2, .8, 9, 6);
  B.person(-1.4, 1.6, .4, shirts[0], pants); B.person(-.8, 1.9, -.6, shirts[2], pants); B.person(2.9, 2.8, 1, shirts[3], pants);
  // 燈具
  for (const [x, z] of [[-6.4, -2], [6.4, -2], [-6.4, 4.6], [6.4, 4.6]]) { B.tally(0, '庭園矮柱燈', 10, 1, '盞'); B.cyl(x, 0, z, .06, .85, DARK); B.cyl(x, .85, z, .06, .1, EM[0]); B.cyl(x, .95, z, .09, .03, DARK); for (let i = 0; i < 4; i++) B.emit(0, [x + Math.cos(i * 1.57) * .1, .9, z + Math.sin(i * 1.57) * .1], [Math.cos(i * 1.57), -.45, Math.sin(i * 1.57)], 230, 110); }
  for (const x of [-5.5, -2.85, 0, 2.85, 5.5]) B.down(1, x, 3.62, -7.05, { n: '簷廊筒燈 60°', w: 8, lm: 720, b: 60 }); for (const s of [-1, 1]) for (const z of [-3.6, -.8, 2, 4.8]) B.down(1, s * 7.55, 2.95, z, { n: '簷廊筒燈 60°', w: 8, lm: 720, b: 60 });
  for (const x of [-7, -4.1, -1.7, 1.7, 4.1, 7]) B.track(2, [x, .52, -5.85], [x, 3.4, -6.15], { n: '柱面窄角埋地燈 10°', w: 6, lm: 480, b: 16 }); for (const x of [-6.4, -4.1, -1.75, 1.75, 4.1, 6.4]) B.track(2, [x, .5, -7.6], [x, 3.6, -7.86], { n: '磚牆擦牆燈', w: 9, lm: 760, b: 34 }); for (const [x, z, t] of [[-5.2, 5.6, 3.6], [5.4, 5.8, 2.4]]) B.track(2, [x + .6, .1, z], [x, t, z + .9], { n: '樹木投射燈 36°', w: 12, lm: 1000, b: 40 });
  B.at(0, 0, -9.6, 0, () => { for (let i = 0; i < 16; i++) { const a = i / 16, b = (i + 1) / 16, y = u => 3.52 + .45 * Math.abs(2 * u - 1) ** 5; B.line(3, [(a - .5) * 15.8, y(a), 4.05], [(b - .5) * 15.8, y(b), 4.05], [0, .5, -1], { n: '屋簷燈帶', w: 9.6, lm: 700, step: 1, r: .012 }); } });
  for (const [x, y, z] of [[-1.7, 3, -5.8], [1.7, 3, -5.8], [-1.05, 2.2, 8.3], [1.05, 2.2, 8.3]]) { B.tally(3, '布面燈籠', 7, 1, '盞'); B.blob(x, y, z, .24, M(0xe8793a, { n: '燈籠', e: 3, k: .55, nb: 1 }), 1.15, 14, 9, 0); B.tube([x, y + .27, z], [x, y + .6, z], .01, DARK, 4); for (const d of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) B.emit(3, [x + d[0] * .27, y + d[1] * .3, z + d[2] * .27], d, 90, 120); }
  for (let i = 0; i < 3; i++) B.line(4, [-1.55, .4 - i * .15, -5.43 + i * .32], [1.55, .4 - i * .15, -5.43 + i * .32], [0, -.7, 1], { n: '台階燈帶', w: 4.8, lm: 260, r: .008, step: .5 }); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { B.tally(4, '步道地埋燈', 1, 1, '盞'); B.cyl(s * .95, 0, 9.6 + i * 1.7, .05, .012, EM[4]); B.emit(4, [s * .95, .05, 9.6 + i * 1.7], [-s * .8, .35, 0], 60, 120); }
  return { B, day: 0, sun: [.5, .7, .55], k: [3000, 3000, 2700, 2400, 2700], bg: 'dusk',
    views: [['埕前正面', [0, 1.75, 7.6], [0, 2.4, -7], 60], ['簷廊側看', [-6.1, 1.6, -3.4], [3.4, 2.1, -7.2], 60], ['院中茶席', [6.9, 1.75, 5], [.4, 1.35, -1.6], 60], ['鳥瞰全院', [15, 14, 21], [0, .5, -1.5], 38]] };
}

// ───────────────────────── 4 港邊步道 ─────────────────────────
function harbour() {
  const B = new Builder(41), DK = M(0x8d7358, { n: '木棧道', p: 2 }), PV = M(0x8b8780, { n: '石板步道', p: 1, s: .6 }), WT = M(0x14272e, { n: '水面', p: 7, g: .62 }), ST = M(0x77756f, { n: '岸壁石', p: 5 }), RL = M(0x33363b, { n: '欄杆' }), TR = M(0xe0d9cb, { n: '線板' }), RF = M(0x4a4d52, { n: '金屬屋面', p: 8 });
  B.floor(-24, 24, 8, 34, -1.1, WT, 1.2); B.floor(-24, 24, 1, 5.4, 0, PV, .3); B.floor(-24, 24, 5.4, 8, 0, DK, .24); B.wall([-24, 8], [24, 8], -1.1, 0, ST, .3); B.floor(-24, 24, -9, 1, -.12, PV, .9); B.floor(-24, 24, 0, 1, -.002, PV, .3);
  const cols = [[0x9c4f38, 3], [0xc9a56a, 0], [0x6d7f7a, 0], [0xa8583c, 3], [0xd6c9b2, 0], [0x7c5a48, 3]];
  const LIT = M(0xf5cf95, { n: '室內燈火', e: 3, k: .5, nb: 1 }), SHOP = M(0xf7dcae, { n: '櫥窗', e: 1, k: .62, nb: 1 });
  // 六棟山牆倉庫：尺寸、開窗各異
  let x = -22.2; const spec = [[7, 6.2, 2.4, 3], [6.2, 7.6, 1.8, 2], [8.2, 6.6, 3, 4], [6.6, 7.2, 2.2, 3], [7.4, 5.8, 2.7, 3], [7, 7.4, 2, 3]];
  spec.forEach(([w, h, g, n], i) => { const m = M(cols[i][0], { n: '立面' + i, p: cols[i][1] }), cx = x + w / 2; B.at(cx, 0, 0, 0, () => {
    const ops = [], bay = w / n; for (let k = 0; k < n; k++) ops.push([bay * (k + .5) - .95, bay * (k + .5) + .95, .35, 2.9]); B.wall([-w / 2, 0], [w / 2, 0], 0, 3.5, m, .17, ops, .3, TR);
    const up = []; for (let k = 0; k < n; k++) up.push([bay * (k + .5) - .5, bay * (k + .5) + .5, 4.1, Math.min(5.6, h - .5)]); B.wall([-w / 2, 0], [w / 2, 0], 3.5, h, m, .2, up, .22, TR);
    B.surf((u, v) => { const X = (u - .5) * w; return [X, h + v * g * (1 - Math.abs(X) / (w / 2)), 0]; }, 14, 6, m, w, g);
    for (const s of [-1, 1]) { B.wall(s > 0 ? [w / 2, 0] : [-w / 2, -8], s > 0 ? [w / 2, -8] : [-w / 2, 0], 0, h, m, .7); B.patch(...(s > 0 ? [[w / 2 + .25, h - .12, .35], [w / 2 + .25, h - .12, -8], [0, h + g + .12, -8], [0, h + g + .12, .35]] : [[-w / 2 - .25, h - .12, -8], [-w / 2 - .25, h - .12, .35], [0, h + g + .12, .35], [0, h + g + .12, -8]]), RF, .8); B.tube([s * (w / 2 + .25), h - .14, .36], [0, h + g + .1, .36], .07, TR, 6); }
    B.box(0, 3.3, .09, w, .16, .2, TR, { res: .4 }); for (const s of [-1, 1]) B.box(s * (w / 2 - .12), 0, .05, .26, h, .14, TR, { res: .4 });
    for (let k = 0; k < n; k++) { const X = -w / 2 + bay * (k + .5); B.patch([X - .95, .35, -.27], [X + .95, .35, -.27], [X + .95, 2.9, -.27], [X - .95, 2.9, -.27], SHOP); for (const d of [-.32, .32]) B.box(X + d, .35, -.2, .05, 2.55, .05, RL); B.box(X, 2.25, -.2, 1.9, .05, .05, RL); const y1 = Math.min(5.6, h - .5); B.patch([X - .5, 4.1, -.2], [X + .5, 4.1, -.2], [X + .5, y1, -.2], [X - .5, y1, -.2], (k + i) % 3 ? LIT : M(0x232a30, { n: '暗窗' })); B.box(X, 4.1, -.12, .05, y1 - 4.1, .05, TR); B.box(X, (4.1 + y1) / 2, -.12, 1, .05, .05, TR);
      if (i % 2 === 0) { const aw = M([0xb5533a, 0x3f6474, 0x55684f][k % 3], { n: '雨遮', p: 9 }); B.patch([X - 1.05, 2.65, 1.05], [X + 1.05, 2.65, 1.05], [X + 1.05, 3.12, .05], [X - 1.05, 3.12, .05], aw, .3); B.patch([X - 1.05, 3.08, .05], [X + 1.05, 3.08, .05], [X + 1.05, 2.6, 1.05], [X - 1.05, 2.6, 1.05], aw, .3); }
      B.down(1, X, 2.92, .16, { n: '騎樓壁燈', w: 8, lm: 700, b: 80 }); }
    for (const s of [-1, 1]) B.track(2, [s * (w / 2 - .5), .1, .75], [s * (w / 2 - .5), h, -.05], { n: '立面窄角投射燈 15°', w: 18, lm: 1900, b: 22 }); B.track(2, [0, 3.5, .45], [0, h + g * .5, -.02], { n: '山牆投射燈 40°', w: 12, lm: 1100, b: 46 });
    for (const s of [-1, 1]) B.line(3, [s * w / 2 * 1.02, h - .02, .46], [0, h + g + .16, .46], [0, -.5, -1], { n: '屋簷輪廓燈帶', w: 9.6, lm: 420, step: 1, r: .02 });
  }); x += w + .25; });
  // 欄杆、棧道座椅
  for (let i = -24; i <= 24; i += 1.5) if (i < 9.4 || i > 13.1) { B.tube([i, 0, 7.85], [i, 1.05, 7.85], .025, RL, 6); if (i < 24 && !(i > 8 && i < 13)) for (const y of [.45, .75, 1.05]) B.tube([i, y, 7.85], [i + 1.5, y, 7.85], y > 1 ? .03 : .01, RL, 5); }
  for (const X of [-17, -9, -1, 5, 18]) { B.box(X, .4, 6.6, 2.4, .07, .5, OAK, { res: .4 }); for (const d of [-.9, .9]) B.box(X + d, 0, 6.6, .12, .4, .42, ST); B.line(4, [X - 1.1, .37, 6.6], [X + 1.1, .37, 6.6], [0, -1, 0], { n: '座椅底部燈帶', w: 7.2, lm: 420, r: .01 }); }
  // 步行橋
  B.at(11.3, 0, 8, 0, () => { const L = 24, y = t => .02 + 1.5 * Math.sin(t * PI), n = 30, W = 1.5;
    for (const [o, m, f] of [[0, DK, 0], [-.3, RL, 1]]) B.surf((u, v) => [(v - .5) * 2 * W * (f ? -1 : 1), y(u) + o, u * L], n * 2, 8, m, L, 3, false);
    for (const s of [-1, 1]) { B.surf((u, v) => [s * W, y(u) - .3 + v * .32, u * L], n * 2, 1, RL, L, .3, s > 0); for (let i = 0; i <= n; i++) { const t = i / n, z = t * L; B.tube([s * W, y(t), z], [s * W, y(t) + 1.05, z], .02, RL, 5); if (i < n) { const t2 = (i + 1) / n; for (const h of [.4, .72, 1.05]) B.tube([s * W, y(t) + h, z], [s * W, y(t2) + h, t2 * L], h > 1 ? .035 : .01, RL, 5); B.line(3, [s * (W + .03), y(t) - .32, z], [s * (W + .03), y(t2) - .32, t2 * L], [0, -1, 0], { n: '橋身輪廓燈帶', w: 9.6, lm: 520, step: .9, r: .025 }); if (i % 2) { B.tally(4, '扶手腳燈', 2, 1, '盞'); B.box(s * (W - .03), y(t) + .28, z, .03, .05, .12, EM[4]); B.emit(4, [s * (W - .07), y(t) + .3, z], [-s * .7, -.7, 0], 120, 100); } } } }
    for (const t of [.3, .7]) for (const s of [-1, 1]) B.tube([s, -2, t * L], [s, y(t) - .3, t * L], .22, ST, 10); });
  // 對岸
  B.box(0, -1.1, 36, 60, 1.3, 4, ST, { res: 1.5 }); for (let i = 0; i < 16; i++) { const w = 2.4 + B.rnd() * 2.4, h = 2.5 + B.rnd() * 5, X = -27 + i * 3.6; B.box(X, .2, 38.5, w, h, 4, M(0x3b424a, { n: '對岸建築' }), { f: 'bt', res: 1 }); for (let k = 0; k < 5; k++) if (B.rnd() > .35) B.box(X + (B.rnd() - .5) * (w - .8), .8 + B.rnd() * (h - 1.4), 36.48, .5, .6, .02, LIT, { f: 'b' }); }
  // 廣場：樹、桌椅、串燈
  for (const [X, z, h] of [[-20, 3.6, 4.6], [-13, 3.8, 5], [-5.4, 3.7, 4.4], [2.2, 3.8, 5.2], [15.5, 3.7, 4.8], [21, 3.6, 4.4]]) { B.tree(X, 0, z, h, LEAF, BARK, 8); B.cyl(X, 0, z, .7, .06, SOIL); }
  for (const [X, z] of [[-10.8, 2.6], [-8.6, 3], [5.4, 2.6], [7.6, 3]]) { B.cyl(X, 0, z, .04, .72, RL); B.cyl(X, .72, z, .38, .03, PLY); for (const a of [.4, 2.5, 4.6]) { B.cyl(X + Math.cos(a) * .7, .42, z + Math.sin(a) * .7, .19, .04, OAKD); B.cyl(X + Math.cos(a) * .7, 0, z + Math.sin(a) * .7, .03, .42, RL); } }
  const str = (a, b, sag) => { const n = 14, q = t => { const p = mix(a, b, t); p[1] -= sag * 4 * t * (1 - t); return p; }; for (let i = 0; i < n; i++) { B.tube(q(i / n), q((i + 1) / n), .008, BLACK, 4); const p = q((i + .5) / n); B.tally(3, '串燈泡', 1, 1, '顆'); B.blob(p[0], p[1] - .07, p[2], .05, EM[3], 1.2, 8, 6, 0); B.emit(3, [p[0], p[1] - .15, p[2]], [0, -1, 0], 75, 125); } };
  for (const [X0, X1] of [[-12.6, -6], [3, 9.4]]) for (const z of [1.6, 3, 4.4]) str([X0, 4, z], [X1, 4, 6 - z], .55);
  for (const X of [-22, -16.5, -3, 0.4, 14.6, 20]) { B.tally(0, '步道高桿燈 4 m', 40, 1, '盞'); B.cyl(X, 0, 5.2, .06, 4, RL, { seg: 10 }); B.box(X, 3.98, 5.5, .16, .07, .8, RL); B.ceil(X - .06, X + .06, 5.5, 5.85, 3.97, EM[0]); B.emit(0, [X, 3.93, 5.7], [0, -1, .05], 4200, 100); }
  for (let i = -23; i < 24; i += 2.4) if (Math.abs(i - 11.3) > 1.8) { B.tally(4, '岸線地埋燈', 2, 1, '盞'); B.cyl(i, 0, 7.55, .05, .012, EM[4]); B.emit(4, [i, .06, 7.55], [0, .5, -1], 90, 120); }
  [[-11.3, 5.6, 1.4], [-10.7, 5.4, -1.7], [-3.8, 4.8, .3], [1.2, 6.9, 3], [7, 6, 2], [11.1, 10.5, .1], [11.8, 11, .3], [16.6, 6.2, -1]].forEach(([X, z, r], i) => B.person(X, z, r, shirts[i % 5], pants, z > 8 ? .02 + 1.5 * Math.sin((z - 8) / 24 * PI) : 0));
  // 小船
  B.at(-6, -1.1, 11.6, .12, () => { const HL = M(0xd9d3c4, { n: '船身' }); B.surf((u, v) => { const t = u * 2 - 1, w = .85 * (1 - Math.abs(t) ** 3) + .02; return [t * 2.8, -.05 + v * .7 + Math.abs(t) ** 3 * .3, w * (.7 + .3 * v)]; }, 14, 3, HL, 5.6, .7); B.surf((u, v) => { const t = u * 2 - 1, w = .85 * (1 - Math.abs(t) ** 3) + .02; return [t * 2.8, -.05 + v * .7 + Math.abs(t) ** 3 * .3, -w * (.7 + .3 * v)]; }, 14, 3, HL, 5.6, .7, true); B.surf((u, v) => { const t = u * 2 - 1, w = .8 * (1 - Math.abs(t) ** 3); return [t * 2.7, .55, (0.5 - v) * 2 * w]; }, 14, 2, OAKD); B.box(-.6, .55, 0, 1.5, .95, 1, WHITE); B.box(-.6, .95, 0, 1.52, .35, 1.02, DARK); });
  return { B, day: 0, sun: [.45, .75, .6], k: [3000, 2700, 3000, 2400, 2700], bg: 'dusk',
    views: [['步道漫遊', [-15.4, 1.75, 5.7], [1.5, 2.9, 1.3], 62], ['橋上回望', [11.3, 3.2, 19.6], [-2.6, 3, 0], 56], ['水岸夜景', [-14, 2.6, 21], [-1, 2.2, 0], 52], ['鳥瞰全區', [-24, 19, 33], [0, 0, 5], 42]] };
}

// ───────────────────────── 5 鮮食超市 ─────────────────────────
function market() {
  const B = new Builder(53), FL = M(0xc9c5bd, { n: '拋光地坪', p: 1, s: .8, g: .26 }), W = M(0xddd6c8, { n: '賣場牆' }), GRN = M(0x4c6a4d, { n: '牆面綠磚', p: 1, s: .2 }), SH = M(0xe6e4df, { n: '層架' }), SB = M(0x4a4d52, { n: '層架背板' }), CR = M(0xb58a58, { n: '木箱', p: 2 }), CC = M(0x55585c, { n: '開放天花' });
  const X = 10, Z = 7.5, H = 4.2;
  B.floor(-X, X, -Z, Z, 0, FL, .2); B.ceil(-X, X, -Z, Z, H, CC, .35); B.wall([-X, -Z], [X, -Z], 0, H, GRN, .18); B.wall([X, -Z], [X, Z], 0, H, W, .2); B.wall([X, Z], [-X, Z], 0, H, W, .22, [[1.2, 6.2, 0, 3], [7, 12, .6, 3]], .2); B.wall([-X, Z], [-X, -Z], 0, H, W, .2);
  for (const [a, b, y] of [[X - 6.2, X - 1.2, 0], [X - 12, X - 7, .6]]) { B.pane([a, y, Z + .1], [b, y, Z + .1], [b, 3, Z + .1], [a, 3, Z + .1]); for (let i = 0; i <= 4; i++) B.box(a + (b - a) * i / 4, y, Z + .1, .05, 3 - y, .06, DARK); }
  for (let i = -3; i <= 3; i++) B.box(i * 3, H - .35, 0, .16, .3, 2 * Z, CC, { res: .8 }); for (const z of [-5, 0, 5]) B.tube([-X, H - .5, z], [X, H - .5, z], .14, M(0x70757a, { n: '風管' }), 12, .14, .8);
  const pal = [0xc8553d, 0xe9b44c, 0x3e7c8f, 0xf1e6d0, 0x6a994e, 0x8f5d7a, 0xd98f5c, 0x44546a, 0xb8c4bb].map(h => M(h, { n: '商品包裝' })), tag = M(0xf4f1e8, { n: '價標' });
  const goods = (L, y, z, dz, hmax, seed) => { let x = -L / 2 + .06, c = seed; while (x < L / 2 - .1) { const w = .12 + B.rnd() * .16, k = 1 + Math.floor(B.rnd() * 4), h = hmax * (.6 + B.rnd() * .35), m = pal[(c++ % 9 + 9) % 9]; if (x + w >= L / 2) break; for (let i = 0; i < k && x + w < L / 2; i++) { B.box(x + w / 2, y, z, w * .92, h, dz, m, { f: 'flrt' }); x += w; } } };
  // 四座中島貨架
  const gondola = (x, z, L, ry) => B.at(x, 0, z, ry, () => {
    for (const s of [0, PI]) B.at(0, 0, 0, s, () => { B.patch([-L / 2, .12, .03], [L / 2, .12, .03], [L / 2, 1.75, .03], [-L / 2, 1.75, .03], SB, .4); [.12, .5, .88, 1.26].forEach((y, i) => { const d = i ? .36 : .44; B.box(0, y, .03 + d / 2, L, .03, d, SH, { res: .35 }); B.box(0, y - .01, .04 + d, L, .05, .01, tag, { f: 'f', res: .8 }); goods(L, y + .03, .03 + d * .58, d * .7, i === 3 ? .4 : .32, i * 3 + (s ? 5 : 0) + Math.round(x * 2)); }); });
    B.box(0, 0, 0, L, .12, .94, SB); for (const s of [-1, 1]) { B.box(s * (L / 2 + .02), 0, 0, .04, 1.78, .9, OAKD, { res: .3 }); for (let r = 0; r < 4; r++) for (let k = -1; k < 2; k++) B.box(s * (L / 2 + .24), .1 + r * .28, k * .27, .3, .26, .25, pal[(Math.round(x + 9) + (s > 0 ? 2 : 0)) % 9]); }
  });
  for (const x of [-5.6, -2.7, .2]) gondola(x, -1.1, 6.6, PI / 2);
  // 後牆冷藏櫃（開放層板）
  B.at(-1.4, 0, -Z + .5, 0, () => { const L = 15; B.box(0, 0, 0, L, .35, 1, WHITE, { res: .3 }); B.patch([-L / 2, .35, -.4], [L / 2, .35, -.4], [L / 2, 2.1, -.4], [-L / 2, 2.1, -.4], WHITE, .3); B.box(0, 2.1, -.1, L, .28, .8, WHITE, { res: .3 }); for (const s of [-1, 1]) B.box(s * L / 2, 0, 0, .06, 2.38, 1, WHITE, { res: .3 }); [.35, .78, 1.18, 1.58].forEach((y, i) => { B.box(0, y, -.12, L, .025, .5, SH, { res: .4 }); goods(L, y + .025, -.1, .36, .3, i * 2 + 1); }); });
  // 右側生鮮區：斜面木箱
  const veg = [[0xd64a35, .055], [0x6fa043, .07], [0xf0a030, .06], [0x4d7f3a, .09], [0xe7d25a, .06], [0x8e3b57, .05], [0xe07b39, .055], [0x9cc06a, .08]].map(([h, r]) => [M(h, { n: '蔬果' }), r]);
  for (const [cx, cz, L, ry] of [[6.6, -2.2, 3.6, 0], [6.6, 1.2, 3.6, 0]]) B.at(cx, 0, cz, ry, () => { B.box(0, 0, 0, L, .62, 1.9, CR, { res: .25 }); for (const s of [0, PI]) B.at(0, 0, 0, s, () => { for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) { const bx = -L / 2 + (k + .5) * L / 4, y = .66 + (1 - r) * .16, z = .26 + r * .46, [m, R] = veg[(k * 3 + r * 2 + (s ? 1 : 0) + (cz > 0 ? 4 : 0)) % 8]; B.box(bx, y - .05, z, L / 4 - .04, .1, .43, CR); for (let a = 0; a * R * 2.1 < L / 4 - .12; a++) for (let b = 0; b * R * 2.1 < .4; b++) B.blob(bx - L / 8 + .06 + R + a * R * 2.05 + (B.rnd() - .5) * .01, y + .05 + R * .6 + B.rnd() * R * .5, z - .2 + R + b * R * 2.05, R, m, .92, 6, 4, .06); } }); });
  B.at(X - .45, 0, -2.6, -PI / 2, () => { B.box(0, 0, 0, 7.4, .85, .8, CR, { res: .3 }); for (let k = 0; k < 10; k++) { const [m, R] = veg[(k * 5 + 3) % 8]; for (let a = 0; a < 6; a++) for (let b = 0; b < 4; b++) B.blob(-3.55 + k * .74 + a * .11, .88 + R * .7 + (3 - b) * .05, -.25 + b * .15, R, m, .9, 6, 4, .08); } B.box(0, 1.75, -.36, 7.4, .8, .04, M(0x2f4a3a, { n: '招牌板' }), { res: .25 }); });
  // 烘焙島
  B.cyl(6.6, 0, 4.7, 1, .85, OAK, { seg: 28, res: .2 }); B.cyl(6.6, .85, 4.7, 1.05, .04, M(0xe9e2d2, { n: '石檯面' }), { seg: 28 }); B.cyl(6.6, .89, 4.7, .45, .28, OAK, { seg: 20 }); for (let i = 0; i < 22; i++) { const r = i < 15 ? .76 : .26, a = i * (i < 15 ? .419 : .9); B.blob(6.6 + Math.cos(a) * r, i < 15 ? .95 : 1.23, 4.7 + Math.sin(a) * r, .1, M(i % 3 ? 0xc98a4b : 0xa8632f, { n: '麵包' }), .65, 8, 5, .1); }
  // 結帳區
  for (const x of [-7.4, -4.9, -2.4]) B.at(x, 0, 4.7, 0, () => { B.box(0, 0, 0, .8, .85, 2, OAK, { res: .25, top: DARK }); B.box(-.1, .85, -.6, .35, .3, .06, BLACK); B.box(.62, 0, -.5, .3, .5, .3, STEEL); B.person(.75, -.1, -PI / 2, shirts[3], pants); });
  [[-4.1, .4, 0], [-1.2, -3.2, 2], [4.4, -1.2, 1.5], [8.9, 3.4, 2.6], [-7.6, -2.4, 1]].forEach(([x, z, r], i) => { B.person(x, z, r, shirts[(i + 1) % 5], pants); });
  // 燈具
  for (const x of [-7.05, -4.15, -1.25, 1.7]) { B.line(0, [x, 3.05, -4.9], [x, 3.05, 2.6], [0, -1, 0], { n: '貨架走道線性燈', w: 32, lm: 4000, step: .75, r: .03, b: 95 }); for (const z of [-4.5, -1, 2.2]) B.tube([x, 3.08, z], [x, H, z], .008, FXD, 4); }
  for (const x of [-6, -3.6]) B.line(0, [x - 2.6, 3.05, 4.4], [x + 1.6, 3.05, 4.4], [0, -1, 0], { n: '通道線性燈', w: 28, lm: 3400, step: .8, r: .03, b: 100 });
  B.line(1, [-8.8, 2.06, -Z + .72], [6, 2.06, -Z + .72], [0, -.8, -.6], { n: '冷藏櫃層板燈', w: 14.4, lm: 1500, step: .5, r: .015 }); for (const x of [-7.4, -4.9, -2.4]) { B.tally(1, '結帳台吊燈', 18, 1, '盞'); B.tube([x, 2.25, 4.7], [x, 2.48, 4.7], .2, OAKD, 16, .06); B.tube([x, 2.48, 4.7], [x, H, 4.7], .008, FXD, 4); B.ceil(x - .1, x + .1, 4.6, 4.8, 2.26, EM[1]); B.emit(1, [x, 2.22, 4.7], [0, -1, 0], 1700, 70); }
  for (const z of [-3.6, -.7, 2.6]) B.box(6.6, H - .75, z, 4.6, .035, .04, FXD); for (const [zz, tz] of [[-3.6, -2.2], [-.7, -2.2], [-.7, 1.2], [2.6, 1.2]]) for (const x of [5.2, 6.15, 7.1, 8.05]) B.track(2, [x, H - .9, zz], [x + (B.rnd() - .5) * .2, .75, tz], { n: '生鮮軌道投射燈 24°', w: 28, lm: 2900, b: 28, stem: H - .74, m: FXD });
  for (let i = 0; i < 5; i++) { const a = i * 1.2566; B.track(2, [6.6 + Math.cos(a) * 1.3, H - .9, 4.7 + Math.sin(a) * 1.3], [6.6, .95, 4.7], { n: '烘焙投射燈 24°', w: 20, lm: 2000, b: 26, stem: H }); } for (const x of [-5.6, -2.7, .2]) B.track(2, [x, 3.3, 3.7], [x, .9, 2.4], { n: '端架投射燈 24°', w: 20, lm: 2100, b: 28, stem: H });
  B.line(3, [-X + .02, 3.75, -Z + .16], [X - .02, 3.75, -Z + .16], [0, -1, .02], { n: '綠磚牆洗牆燈帶', w: 14.4, lm: 1400, r: .015 }); B.at(X - .45, 0, -2.6, -PI / 2, () => B.line(3, [-3.65, 2.62, -.28], [3.65, 2.62, -.28], [0, -1, -.05], { n: '招牌間接燈帶', w: 9.6, lm: 850, r: .012 }));
  for (let i = 0; i < 9; i++) { B.tally(4, '主動線地面指引燈', 2, 1, '盞'); const z = 6.4 - i * 1.45; B.box(3.6, 0, z, .3, .008, .06, EM[4]); B.emit(4, [3.6, .05, z], [0, 1, -.2], 80, 130); } B.line(4, [3.8, 3.06, Z - .04], [8.8, 3.06, Z - .04], [0, -1, -.3], { n: '入口門楣燈帶', w: 9.6, lm: 850, r: .014 });
  return { B, day: 1, sun: [.3, .5, .8], k: [4000, 4000, 3000, 3000, 3000], bg: 'dusk', dayK: .7,
    views: [['生鮮區', [3.7, 1.65, 3.4], [7.6, .8, -2.8], 62], ['貨架走道', [-1.25, 1.65, 3.3], [-1.3, 1.25, -7], 62], ['結帳與入口', [-8.9, 2, 1.4], [-1.2, 1.1, 5.8], 64], ['整體剖視', [12.5, 13, 14.5], [0, .4, -.4], 40]] };
}

// ───────────────────────── 6 木質辦公室 ─────────────────────────
function office() {
  const B = new Builder(67), FL = M(0x8f8a82, { n: '地毯', p: 9 }), TR = M(0xbfb8ac, { n: '走道地坪', p: 1, s: .9, g: .2 }), W = M(0xdcd6ca, { n: '辦公室牆' }), WD = M(0xa9744a, { n: '木飾牆', p: 8 }), DT = M(0xe6dfd0, { n: '桌板' }), FAB = M(0x5f7180, { n: '椅布' }), GRA = M(0x55595f, { n: '深灰布' }), SCR = M(0x1b1e23, { n: '螢幕' });
  const X = 9, Z = 6, H = 3;
  B.floor(-X, 2.6, -Z, 1.6, 0, FL, .2); B.floor(-X, X, 1.6, 3.4, 0, TR, .2); B.floor(2.6, X, -Z, 1.6, 0, FL, .22); B.floor(-X, X, 3.4, Z, 0, FL, .22); B.ceil(-X, X, -Z, Z, H, CEIL, .24);
  B.wall([-X, -Z], [X, -Z], 0, H, W, .2, [[.6, 3.4, .5, 2.6], [3.8, 6.6, .5, 2.6], [7, 9.8, .5, 2.6], [10.2, 11.4, .5, 2.6], [12.2, 14.6, .5, 2.6], [15, 17.4, .5, 2.6]], .3); B.wall([X, -Z], [X, Z], 0, H, W, .2); B.wall([X, Z], [-X, Z], 0, H, WD, .13); B.wall([-X, Z], [-X, -Z], 0, H, W, .2);
  for (const [a, b] of [[.6, 3.4], [3.8, 6.6], [7, 9.8], [10.2, 11.4], [12.2, 14.6], [15, 17.4]]) { B.pane([-X + a, .5, -Z - .15], [-X + b, .5, -Z - .15], [-X + b, 2.6, -Z - .15], [-X + a, 2.6, -Z - .15]); B.box(-X + (a + b) / 2, .5, -Z - .15, .04, 2.1, .05, DARK); }
  const chair = (x, z, r, m) => B.at(x, 0, z, r, () => { B.cyl(0, .42, 0, .23, .07, m, { seg: 12 }); B.surf((u, v) => { const a = (u - .5) * 1.9; return [Math.sin(a) * .25, .55 + v * .42, .06 + Math.cos(a) * .19]; }, 6, 2, m, .5, .4); B.surf((u, v) => { const a = (u - .5) * 1.9; return [Math.sin(a) * .23, .55 + v * .42, .05 + Math.cos(a) * .17]; }, 6, 2, m, .5, .4, true); B.cyl(0, .08, 0, .025, .34, STEEL, { seg: 6 }); for (let i = 0; i < 5; i++) B.tube([0, .08, 0], [Math.cos(i * 1.257) * .26, .04, Math.sin(i * 1.257) * .26], .018, DARK, 5); });
  // 工作島：兩排，每排 4 座 × 雙面
  for (const z of [-3.9, -.7]) { const x0 = -7.4, n = 5, L = n * 1.45; B.box(x0 + L / 2, .7, z, L, .03, 1.5, DT, { res: .18 }); for (let i = 0; i <= n; i++) for (const s of [-.6, .6]) B.box(x0 + i * 1.45, 0, z + s, .05, .7, .05, DARK); B.box(x0 + L / 2, .73, z, L, .38, .03, GRA, { res: .3 });
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const x = x0 + .72 + i * 1.45; B.at(x, 0, z, s > 0 ? 0 : PI, () => { B.box(0, .85, .22, .6, .34, .02, SCR, { f: 'fblrt' }); B.box(0, .73, .2, .18, .12, .1, DARK); B.box(0, .73, .5, .42, .012, .13, WHITE); if (B.rnd() > .4) B.box(.5, .73, .45, .2, .02 + B.rnd() * .05, .28, M([0xc8553d, 0x3e7c8f, 0xe9b44c][i % 3], { n: '文件' })); if (B.rnd() > .6) { B.cyl(-.5, .73, .5, .04, .09, WHITE, { seg: 10 }); } }); chair(x + (B.rnd() - .5) * .15, z + s * 1.08, s > 0 ? (B.rnd() - .5) * .5 : PI + (B.rnd() - .5) * .5, FAB); } }
  // 玻璃會議室
  B.pane([2.8, 0, 1.4], [2.8, 0, -Z], [2.8, 2.7, -Z], [2.8, 2.7, 1.4], .1); B.pane([2.8, 0, 1.4], [X, 0, 1.4], [X, 2.7, 1.4], [2.8, 2.7, 1.4], .1); for (const y of [0, 2.7]) { B.box(2.8, y, -2.3, .06, .06, 7.4, DARK); B.box(5.9, y, 1.4, 6.2, .06, .06, DARK); } for (const z of [1.4, -1.1, -3.5]) B.box(2.8, 0, z, .05, 2.7, .05, DARK); for (const x of [4.4, 6, 7.6]) B.box(x, 0, 1.4, .05, 2.7, .05, DARK); B.box(2.8, 2.76, -2.3, .1, .24, 7.4, W, { res: .5 }); B.box(5.9, 2.76, 1.4, 6.2, .24, .1, W, { res: .5 });
  B.surf((u, v) => { const a = -u * 6.2832, r = 1 - v, c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** -.25; return [5.9 + s * k * r * .75, .74, -2.3 + c * k * r * 2.1]; }, 40, 8, OAK, 4, 1.5, true); B.surf((u, v) => { const a = -u * 6.2832, c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** -.25; return [5.9 + s * k * .75, .69 + v * .05, -2.3 + c * k * 2.1]; }, 40, 1, OAK, 9, .05, true); for (const z of [-3.4, -1.2]) B.box(5.9, 0, z, .5, .69, .12, DARK); for (const z of [-3.7, -2.75, -1.85, -.9]) { chair(4.8, z, -PI / 2, GRA); chair(7, z, PI / 2, GRA); }
  B.box(X - .05, 1.05, -2.3, .06, 1.15, 2, SCR); B.box(X - .22, 0, -2.3, .4, .5, 2.6, WD, { res: .3 });
  // 沙發休憩區與茶水吧
  B.at(-5.6, 0, 5.1, 0, () => { const S = M(0x7c8a72, { n: '沙發' }); B.box(0, 0, .1, 2.6, .42, .85, S, { res: .3 }); B.box(0, .42, .44, 2.6, .42, .18, S, { res: .3 }); for (const s of [-1.2, 1.2]) B.box(s, .42, .1, .18, .2, .85, S); B.cyl(0, 0, -.85, .42, .36, OAKD, { seg: 24 }); B.cyl(-1.9, 0, -.5, .36, .42, M(0xc27a4a, { n: '單椅' }), { seg: 20 }); B.box(.7, .5, .3, .4, .35, .14, M(0xd9a441, { n: '抱枕' })); });
  B.box(4.9, 0, 5.55, 5.4, .92, .65, WD, { res: .25, top: M(0xe8e4da, { n: '石檯面' }) }); B.box(4.9, 1.55, 5.82, 5.4, .04, .3, OAKD, { res: .3 }); for (let i = 0; i < 16; i++) B.cyl(2.5 + i * .32, 1.59, 5.8, .045, .08 + B.rnd() * .16, M([0xe8e4da, 0xb5653f, 0x5f7180, 0x7c8a72][i % 4], { n: '器皿' }), { seg: 9 }); for (const x of [3.4, 4.6, 5.8, 7]) { B.cyl(x, .66, 4.95, .18, .05, OAK); B.cyl(x, 0, 4.95, .025, .66, DARK, { seg: 6 }); B.cyl(x, 0, 4.95, .2, .02, DARK); }
  for (const [x, z, h] of [[-8.4, 5.3, 2.1], [-3.2, 5.4, 1.7], [2.2, 1, 1.9], [-8.4, 1.1, 1.8], [8.5, 1, 1.6]]) { B.cyl(x, 0, z, .24, .42, M(0xd8d2c6, { n: '花器' }), { r2: .28 }); B.tree(x, .4, z, h, LEAF, BARK, 6); }
  B.person(-8.1, 2.4, 1.5, shirts[1], pants); B.person(-7.4, 2.6, -1.4, shirts[2], pants); B.person(4.1, 4.5, 0, shirts[0], pants); B.person(8, -.6, -2, shirts[3], pants);
  // 燈具
  for (const x of [-7, -4.6, -2.2, .2]) for (const z of [-5.2, -2.3, .7]) B.panel(0, x, H, z, .6, .6, { n: '平板燈 60 × 60', w: 32, lm: 3600 }); for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) B.down(0, x, H, 2.5, { n: '走道筒燈 60°', w: 12, lm: 1200, b: 60, r: .07 }); for (const x of [4.5, 7.3]) for (const z of [-4.2, -.5]) B.panel(0, x, H, z, .6, .6, { n: '平板燈 60 × 60', w: 32, lm: 3600 });
  for (const z of [-3.9, -.7]) { B.box(-3.8, 2.13, z, 7, .06, .07, FXD); B.line(1, [-7.25, 2.12, z], [-.35, 2.12, z], [0, -1, 0], { n: '工作島線性吊燈', w: 24, lm: 2700, step: .6, r: .022, b: 85 }); for (const x of [-7, -3.8, -.6]) B.tube([x, 2.18, z], [x, H, z], .006, FXD, 4); }
  for (const z of [-3.3, -1.3]) { B.tally(1, '會議桌吊燈', 22, 1, '盞'); B.tube([5.9, 1.75, z], [5.9, 1.95, z], .28, OAKD, 20, .1); B.ceil(5.78, 6.02, z - .12, z + .12, 1.77, EM[1]); B.tube([5.9, 1.95, z], [5.9, H, z], .008, FXD, 4); B.emit(1, [5.9, 1.72, z], [0, -1, 0], 2100, 80); }
  for (let i = 0; i < 10; i++) B.down(2, -8.3 + i * 1.03, H, Z - .55, { n: '木牆洗牆筒燈 30°', w: 12, lm: 1150, b: 34, d: [0, -1, .22] }); for (const x of [2.9, 4.2, 5.5, 6.8]) B.down(2, x, H, 5.35, { n: '吧檯重點筒燈 24°', w: 10, lm: 950, b: 26 });
  B.line(3, [2.3, 1.53, 5.78], [7.5, 1.53, 5.78], [0, -1, .1], { n: '層架燈帶', w: 9.6, lm: 850, r: .01 }); B.line(3, [2.95, 2.92, 1.28], [8.9, 2.92, 1.28], [0, .6, -1], { n: '會議室天花燈帶', w: 12, lm: 1100, r: .01 }); B.line(3, [2.95, 2.92, -5.85], [2.95, 2.92, 1.2], [1, .6, 0], { n: '會議室天花燈帶', w: 12, lm: 1100, r: .01 }); B.at(-3.9, 0, 4.7, 0, () => { B.tally(3, '休憩區落地燈', 14, 1, '盞'); B.cyl(0, 0, 0, .14, .02, DARK); B.cyl(0, 0, 0, .012, 1.45, DARK, { seg: 6 }); B.blob(0, 1.6, 0, .19, EM[3], 1, 14, 9, 0); for (const d of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) B.emit(3, [d[0] * .21, 1.6 + d[1] * .21, d[2] * .21], d, 210, 120); });
  B.line(4, [-X + .02, .06, 3.38], [X - .02, .06, 3.38], [0, .25, -1], { n: '走道地面燈帶', w: 4.8, lm: 300, r: .008 });
  return { B, day: 1, sun: [-.35, .5, -.8], k: [4000, 4000, 3000, 2700, 2700], bg: 'day',
    views: [['開放辦公區', [1.9, 1.65, 2.9], [-5.6, 1, -3], 62], ['會議室', [3.3, 1.7, .95], [6.7, .95, -3.2], 64], ['木牆與休憩區', [-1.2, 1.65, 1.9], [-6.2, 1.1, 5.9], 62], ['整體剖視', [10.5, 12, 13], [0, .3, -.4], 40]] };
}

export const SCENES = [
  { id: 'classroom', name: '小學教室', note: '小組式課桌、作品牆與閱讀角', make: classroom },
  { id: 'atrium', name: '商場中庭', note: '三層圓形迴廊、懸吊光環與綠島', make: atrium },
  { id: 'courtyard', name: '紅磚合院', note: '燕尾脊主屋、簷廊與院埕', make: courtyard },
  { id: 'harbour', name: '港邊步道', note: '山牆倉庫、步行橋與水岸棧道', make: harbour },
  { id: 'market', name: '鮮食超市', note: '生鮮木箱、中島貨架與結帳區', make: market },
  { id: 'office', name: '木質辦公室', note: '工作島、玻璃會議室與木牆', make: office },
];
