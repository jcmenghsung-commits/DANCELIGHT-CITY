// 展示頁主程式：載入場景、即時調光、偽色圖、點選讀照度
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SCENES, LAYERS } from './scenes.js';

const $ = id => document.getElementById(id), cv = $('cv'), stage = $('stage');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const kelvin = k => { const t = k / 100, r = 1, g = Math.min(1, (99.47 * Math.log(t) - 161.12) / 255), b = Math.min(1, (138.52 * Math.log(t - 10) - 305.04) / 255), l = v => Math.max(0, v) ** 2.2; const c = [l(r), l(g), l(b)], w = [1, .78, .56]; return c.map((v, i) => .3 + .3 * v + .4 * (1 + (w[i] - 1) * Math.max(0, (4600 - k) / 2200))); };
const PRESETS = [['全部開啟', [1, 1, 1, 1, 1]], ['日常使用', [.85, .8, .6, .35, .5]], ['情境氛圍', [.12, .15, .9, 1, .8]], ['關掉基礎光', [0, 1, 1, 1, 1]], ['深夜引導', [0, 0, 0, .12, 1]]];
const st = { i: 0, dim: [1, 1, 1, 1, 1], on: [1, 1, 1, 1, 1], day: 0, heat: 0, view: 0, cur: [0, 0, 0, 0, 0], curDay: 0, exp: 1 };
const cache = {}; let S = null;

let R; try { R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, stencil: true, powerPreference: 'high-performance' }); } catch { $('msg').textContent = '這個瀏覽器無法顯示 3D 畫面，請改用支援 WebGL 的 Chrome、Edge 或 Safari。'; throw 0; }
R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.autoClear = false; R.outputColorSpace = THREE.LinearSRGBColorSpace;
const cam = new THREE.PerspectiveCamera(60, 1, .08, 400), ctl = new OrbitControls(cam, cv);
ctl.enableDamping = !calm; ctl.dampingFactor = .08; ctl.maxPolarAngle = Math.PI * .93; ctl.minDistance = .4; ctl.maxDistance = 70; ctl.rotateSpeed = .55; ctl.zoomSpeed = .7;

const U = { dim: { value: new Float32Array(5) }, mx: { value: new Float32Array(6) }, cct: { value: Array.from({ length: 5 }, () => new THREE.Vector3(1, 1, 1)) }, day: { value: 0 }, night: { value: 0 }, amb: { value: 0 }, expo: { value: 1 }, heat: { value: 0 }, hmax: { value: 1000 }, time: { value: 0 }, mir: { value: 0 }, eye: { value: new THREE.Vector3() }, cut: { value: new THREE.Vector4(0, 0, 0, 999) } };
const VS = `
in vec4 la; in vec4 lb; in vec3 alb; in vec4 mt; in float gl;
uniform float mx[6]; uniform float time, mir;
out vec3 vP, vN, vA; out vec2 vU; out float L0, L1, L2, L3, L4, Dy, Ao, Sk; flat out vec4 vM; flat out float vG;
void main(){ vec3 p = position; vP = p; vN = normal; vA = alb; vU = uv; vM = mt; vG = gl;
 vec4 a = la*la, b = lb*lb; L0=a.x*mx[0]; L1=a.y*mx[1]; L2=a.z*mx[2]; L3=a.w*mx[3]; L4=b.x*mx[4]; Dy=b.y*mx[5]; Ao=b.z; Sk=b.w;
 if(mir>1.5){ float d=max(0.,p.y+1.1); p.x += (sin(p.y*5.+time*1.3)*.05+sin(p.y*11.-time*2.)*.025)*min(1.,d); }
 gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const FS = `
precision highp float; uniform float dim[5]; uniform vec3 cct[5]; uniform float day, night, amb, expo, heat, hmax, time, mir; uniform vec3 eye; uniform vec4 cut;
in vec3 vP, vN, vA; in vec2 vU; in float L0, L1, L2, L3, L4, Dy, Ao, Sk; flat in vec4 vM; flat in float vG; out vec4 O;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float ln(float x,float w){ float f=fwidth(x)+1e-5; float d=abs(fract(x-.5)-.5); return (1.-smoothstep(w,w+f,d))*clamp(.35/f,0.,1.); }
vec3 pat(vec3 c){ int p=int(vM.x+.5); float s=vM.y; vec2 u=vU;
 if(abs(vN.y)>.9&&(p==1||p==2||p==9||p==6||p==5)) u=vP.xz;
 if(p==1){ vec2 q=u/s; c*=1.-.32*max(ln(q.x,.008/s),ln(q.y,.008/s)); c*=.94+.12*h1(floor(q)); c*=.97+.06*ns(u*9.); }
 else if(p==2){ float r=u.y/.14; float k=floor(r); float o=h1(vec2(k,3.))*3.; c*=1.-.35*ln(r,.02); c*=.84+.3*h1(vec2(k,floor((u.x+o)/1.6))); c*=.93+.14*ns(vec2(u.x*3.+k*7.,u.y*70.)); }
 else if(p==3){ float r=u.y/.075; float k=floor(r); float x=u.x/.24+mod(k,2.)*.5; float m=max(ln(x,.03),ln(r,.09)); c*=.8+.38*h1(vec2(floor(x),k)); c=mix(c,vec3(.42,.36,.3),m*.6); }
 else if(p==4){ float x=u.x/.22; float a=fract(x)-.5; float y=u.y/.3; c*=.62+.5*cos(a*3.1)*1.; c*=1.-.3*ln(y,.05); c*=.88+.24*h1(vec2(floor(x),floor(y))); }
 else if(p==5){ c*=.82+.2*ns(u*3.)+.16*ns(u*17.); }
 else if(p==6){ c*=.6+.4*ns(u*1.3)+.4*ns(u*22.); }
 else if(p==8){ c*=1.-.4*ln(u.x/.16,.045); c*=.92+.16*h1(vec2(floor(u.x/.16),1.)); c*=.95+.1*ns(vec2(u.x*40.,u.y*2.)); }
 else if(p==9){ c*=.86+.28*h1(floor(u*70.))*clamp(.012/fwidth(u.x),0.,1.)+.07; }
 return c; }
vec3 ramp(float t){ t=clamp(t,0.,1.); vec3 a=vec3(.05,.06,.2),b=vec3(.09,.3,.66),c=vec3(.1,.66,.62),d=vec3(.95,.83,.25),e=vec3(.93,.44,.2),f=vec3(.76,.1,.13);
 return t<.2?mix(a,b,t/.2):t<.4?mix(b,c,(t-.2)/.2):t<.6?mix(c,d,(t-.4)/.2):t<.8?mix(d,e,(t-.6)/.2):mix(e,f,(t-.8)/.2); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
 if(dot(vP,cut.xyz)>cut.w) discard; // 剖視圖切面
 if(mir>.5 && vP.y<(mir>1.5?-1.09:.004)) discard;
 int e=int(vM.z); float l[5]=float[5](L0,L1,L2,L3,L4); vec3 E=vec3(0.); float lux=0.;
 for(int i=0;i<5;i++){ E+=l[i]*dim[i]*cct[i]; lux+=l[i]*dim[i]; }
 vec3 c=pat(vA);
 E+=Dy*day*vec3(1.,.97,.92)+Sk*night*vec3(.42,.6,1.)+Ao*amb*vec3(.8,.88,1.); lux+=Dy*day;
 vec3 V=normalize(eye-vP); float al=1.;
 vec3 col=c*E*expo;
 if(e>=0){ float g=dim[e]; col+=cct[e]*vA*g*vM.w*(1.6+.6*expo*40.*.0); }
 if(int(vM.x+.5)==7){ float w=ns(vP.xz*1.4+vec2(time*.25,time*.1))+.5*ns(vP.xz*4.-time*.3); col*=.6+.5*w; }
 if(vG>0.&&heat<.5){ float f=pow(1.-max(0.,dot(V,normalize(vN))),4.); al=1.-clamp(vG*.75+f*(vG>.5?.5:.32),0.,.9); }
 if(heat>.5){ float t=lux/hmax; col=ramp(sqrt(t)); float n=max(0.,dot(normalize(vN),V)); col*=.62+.38*n; col*=.7+.3*Ao; if(e>=0) col=mix(col,vec3(1.),.7*dim[e]); O=vec4(col,1.); return; }
 if(mir>.5) col*=.85;
 O=vec4(pow(aces(col),vec3(1./2.2)),al); }`;
const mat = side => new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, glslVersion: THREE.GLSL3, side, transparent: true, blending: THREE.NormalBlending });
const mMain = mat(THREE.FrontSide), mMir = mat(THREE.FrontSide), mSt = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
mMir.stencilWrite = true; mMir.stencilRef = 1; mMir.stencilFunc = THREE.EqualStencilFunc;
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, stars: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 16), new THREE.ShaderMaterial({ uniforms: skyU, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;uniform vec3 top,hor;uniform float stars;float h(vec3 q){return fract(sin(dot(q,vec3(12.9,78.2,37.7)))*43758.5);}void main(){float t=pow(clamp(p.y,0.,1.),.55);vec3 c=mix(hor,top,t);if(p.y<0.)c=mix(hor,hor*.55,clamp(-p.y*3.,0.,1.));vec3 q=floor(p*140.);float s=step(.9985,h(q))*stars*smoothstep(.08,.4,p.y);gl_FragColor=vec4(c+s*h(q+1.)*.7,1.);}' }));
const scSky = new THREE.Scene(); scSky.add(sky);
const scMir = new THREE.Scene(), scSt = new THREE.Scene(), scMain = new THREE.Scene(), scGl = new THREE.Scene(); scMir.scale.y = -1;

async function light(id) {
  const r = await fetch(`light-${id}.json`); if (!r.ok) throw Error(r.status); const j = await r.json();
  const bin = Uint8Array.from(atob(j.data), c => c.charCodeAt(0));
  const pl = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n = j.n, a = new Uint8Array(n * 4), b = new Uint8Array(n * 4);
  for (let c = 0; c < 8; c++) { let p = 0; for (let i = 0; i < n; i++) { p = (p + pl[c * n + i]) & 255; c < 4 ? a[i * 4 + c] = p : b[i * 4 + c - 4] = p; } }
  return { ...j, a, b };
}
async function load(i) {
  const D = SCENES[i]; if (cache[D.id]) return cache[D.id];
  const lp = light(D.id); await new Promise(r => setTimeout(r, 20));
  const o = D.make(), B = o.B, L = await lp, n = B.pos.length / 3; if (n !== L.n) throw Error('光照資料與模型不符');
  const alb = new Float32Array(n * 3), mt = new Float32Array(n * 4), gl = new Float32Array(n);
  for (let k = 0; k < n; k++) { const m = B.mats[B.mat[k]]; alb.set(m.c, k * 3); mt.set([m.p, m.s, m.e, m.k], k * 4); gl[k] = m.g; }
  const at = { position: [new Float32Array(B.pos), 3], normal: [new Float32Array(B.nor), 3], uv: [new Float32Array(B.uv), 2], alb: [alb, 3], mt: [mt, 4], gl: [gl, 1] };
  const base = {}; for (const k of ['position', 'normal', 'uv', 'alb', 'mt', 'gl']) base[k] = new THREE.BufferAttribute(...at[k]); base.la = new THREE.BufferAttribute(L.a, 4, true); base.lb = new THREE.BufferAttribute(L.b, 4, true);
  const mk = idx => { const g = new THREE.BufferGeometry(); for (const k in base) g.setAttribute(k, base[k]); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200); return g; };
  const main = mk(B.idx), all = mk(B.idx.concat(B.gidx)), gloss = mk(B.gidx), water = B.mats.some(m => m.p === 7);
  const gp = [], ga = []; for (const [a, b, c, d, op] of B.glass) for (const p of [a, b, c, a, c, d]) { gp.push(...p); ga.push(op); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  const f = m => { m.frustumCulled = false; return m; };
  const mir = f(new THREE.Mesh(main, mMir));
  return cache[D.id] = { D, o, B, L, water, mir, st: f(new THREE.Mesh(gloss, mSt)), main: f(new THREE.Mesh(all, mMain)), glass: f(new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: 0x9fb6c4, transparent: true, opacity: .1, side: THREE.DoubleSide, depthWrite: false }))), fix: [...B.fix.values()].sort((a, b) => a.l - b.l), id: B.pos };
}

let tw = null;
function goView(k, jump) { const v = S.o.views[k]; U.cut.value.set(...(v[4] || [0, 0, 0, 999])); st.cut = !!v[4]; const port = cam.aspect < 1.1; st.view = k; const p = new THREE.Vector3(...v[1]), t = new THREE.Vector3(...v[2]); const fov = Math.min(84, v[3] * (port ? 1.28 : 1)); if (jump || calm) { cam.position.copy(p); ctl.target.copy(t); cam.fov = fov; cam.updateProjectionMatrix(); tw = null; } else tw = { t: 0, p0: cam.position.clone(), p, q0: ctl.target.clone(), q: t, f0: cam.fov, f: fov }; [...$('views').children].forEach((b, i) => b.setAttribute('aria-pressed', i === k)); hidePin(); }
ctl.addEventListener('start', () => { tw = null; });

async function open(i) {
  st.i = i; const D = SCENES[i]; [...$('tabs').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); { const b = $('tabs').children[i]; $('tabs').scrollLeft = b.offsetLeft - $('tabs').offsetLeft - ($('tabs').clientWidth - b.offsetWidth) / 2; } $('name').textContent = D.name; $('note').textContent = D.note; $('msg').textContent = '正在載入' + D.name + '…'; $('msg').hidden = false;
  try { const s = await load(i); if (st.i !== i) return; S = s; } catch (e) { $('msg').textContent = D.name + '載入失敗，請重新整理頁面再試一次。'; return; }
  for (const g of [scMir, scSt, scMain, scGl]) g.clear(); scMir.add(S.mir); scSt.add(S.st); scMain.add(S.main); scGl.add(S.glass);
  S.L.max.slice(0, 6).forEach((v, k) => U.mx.value[k] = v); S.o.k.forEach((k, j) => U.cct.value[j].set(...kelvin(k)));
  $('views').innerHTML = S.o.views.map((v, k) => `<button type="button" data-v="${k}">${v[0]}</button>`).join(''); drawRows(); goView(0, true); $('msg').hidden = true; history.replaceState(null, '', '#' + D.id); update(); st.cur = target().slice(); st.curDay = st.day;
}
const target = () => st.dim.map((d, i) => st.on[i] ? d : 0);
const fmt = v => v >= 100 ? Math.round(v).toLocaleString('zh-TW') : v >= 10 ? v.toFixed(0) : v.toFixed(1);
function drawRows() {
  $('rows').innerHTML = LAYERS.map((n, i) => { const f = S.fix.filter(x => x.l === i), w = f.reduce((a, x) => a + x.w * x.q, 0); return `<div class="row"><button type="button" class="sw" id="sw${i}" data-l="${i}" aria-label="${n}開關"><i></i></button><label for="rg${i}"><b>${n}</b><span>${S.o.k[i]} K・${fmt(w)} W</span></label><output id="pc${i}"></output><input type="range" id="rg${i}" data-l="${i}" min="0" max="100" step="1"></div>`; }).join('');
  $('list').innerHTML = S.fix.map(x => `<tr><td>${LAYERS[x.l]}</td><td>${x.n}</td><td>${x.unit === 'm' ? x.q.toFixed(1) : x.q} ${x.unit}</td><td>${+x.w.toFixed(1)} W${x.unit === 'm' ? '/m' : ''}</td></tr>`).join('');
}
function update() {
  if (!S) return; const t = target(); let w = 0, W = 0;
  LAYERS.forEach((_, i) => { const on = st.on[i], p = Math.round(st.dim[i] * 100); $('sw' + i).setAttribute('aria-pressed', !!on); $('rg' + i).value = p; $('rg' + i).style.setProperty('--p', p + '%'); $('pc' + i).textContent = on ? p + '%' : '關'; $('dk' + i).setAttribute('aria-pressed', !!on); $('dr' + i).value = on ? p : 0; $('dr' + i).style.setProperty('--p', (on ? p : 0) + '%'); const s = S.fix.filter(x => x.l === i).reduce((a, x) => a + x.w * x.q, 0); w += s * t[i]; W += s; });
  const lx = S.L.floor.reduce((a, v, i) => a + v * t[i], 0); $('lux').textContent = fmt(lx); $('pw').textContent = fmt(w); $('save').textContent = W ? Math.round((1 - w / W) * 100) + '%' : '—';
  [...$('pre').children].forEach((b, k) => b.setAttribute('aria-pressed', PRESETS[k][1].every((v, i) => Math.abs(v - t[i]) < .006)));
  $('day').setAttribute('aria-pressed', !!st.day); $('night').setAttribute('aria-pressed', !st.day); $('heat').setAttribute('aria-pressed', !!st.heat); $('scale').hidden = !st.heat; if (st.heat) $('hmax').textContent = U.hmax.value.toLocaleString() + ' lx'; hidePin(); dirty = 30;
}
window.appReady = true;
$('dock').innerHTML = LAYERS.map((n, i) => `<div><button type="button" class="sw2" id="dk${i}" data-l="${i}">${n}</button><p><input type="range" id="dr${i}" data-l="${i}" min="0" max="100" step="1" value="100" aria-label="${n}亮度"></p></div>`).join('');
$('tabs').innerHTML = SCENES.map((s, i) => `<button type="button" data-i="${i}">${s.name}</button>`).join(''); $('pre').innerHTML = PRESETS.map((p, i) => `<button type="button" data-p="${i}">${p[0]}</button>`).join('');
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { open(+b.dataset.i); b.scrollIntoView({ block: 'nearest', inline: 'center' }); } };
$('views').onclick = e => { const b = e.target.closest('button'); if (b) goView(+b.dataset.v); };
$('pre').onclick = e => { const b = e.target.closest('button'); if (b) { const v = PRESETS[b.dataset.p][1]; v.forEach((x, i) => { st.on[i] = x > 0 ? 1 : 0; st.dim[i] = x > 0 ? x : st.dim[i] || 1; }); update(); } };
$('rows').onclick = $('dock').onclick = e => { const b = e.target.closest('.sw,.sw2'); if (b) { const i = +b.dataset.l; st.on[i] = st.on[i] ? 0 : 1; if (st.on[i] && !st.dim[i]) st.dim[i] = 1; update(); } };
$('rows').oninput = $('dock').oninput = e => { const i = +e.target.dataset.l; st.dim[i] = e.target.value / 100; st.on[i] = st.dim[i] > 0 ? 1 : 0; update(); };
$('day').onclick = () => { st.day = 1; update(); }; $('night').onclick = () => { st.day = 0; update(); }; $('heat').onclick = () => { st.heat ^= 1; update(); };
const mainEl = document.querySelector('main'); $('full').onclick = () => { try { if (document.fullscreenElement) document.exitFullscreen(); else mainEl.requestFullscreen?.().catch(() => { }); } catch { } }; // 全螢幕時保留控制面板
addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? '離開全螢幕' : '全螢幕'; });

// 點一下讀取該點照度
const rc = new THREE.Raycaster(); let dn = null; function hidePin() { $('pin').hidden = true; }
cv.addEventListener('pointerdown', e => dn = [e.clientX, e.clientY]); cv.addEventListener('pointermove', () => { if (!$('pin').hidden && dn) hidePin(); });
cv.addEventListener('pointerup', e => {
  if (!S || !dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 5) { dn = null; return; } dn = null; const r = cv.getBoundingClientRect(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
  const h = rc.intersectObject(S.main)[0]; if (!h) return; const g = S.main.geometry.attributes, P = h.point, V = new THREE.Vector3(), w = [h.face.a, h.face.b, h.face.c].map(i => [i, 1 / (V.fromBufferAttribute(g.position, i).distanceTo(P) + 1e-3)]), q = w.reduce((a, x) => a + x[1], 0), t = target(); let lx = 0;
  for (const [i, k] of w) { let s = 0; for (let c = 0; c < 5; c++) { const v = (c < 4 ? S.L.a[i * 4 + c] : S.L.b[i * 4]) / 255; s += v * v * S.L.max[c] * t[c]; } lx += s * k / q; }
  const p = $('pin'); p.hidden = false; p.style.left = Math.min(r.width - 96, Math.max(8, e.clientX - r.left)) + 'px'; p.style.top = Math.max(40, e.clientY - r.top) + 'px'; p.textContent = '約 ' + fmt(lx) + ' lx';
});

const ro = new ResizeObserver(() => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; const p = cam.aspect < 1.1; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (S && p !== cam.aspect < 1.1) goView(st.view, true); dirty = 5; }); ro.observe(stage);
const DAY = out => out ? 330 : 260 * (S.o.dayK || 1);
let last = 0, dirty = 10, vis = true; const io = new IntersectionObserver(e => { vis = e[0].isIntersecting; }); io.observe(stage);
const cTop = [new THREE.Color(.004, .007, .02), new THREE.Color(.3, .5, .8)], cHor = [new THREE.Color(.022, .026, .055), new THREE.Color(.78, .85, .92)];
function frame(ms) {
  requestAnimationFrame(frame); if (!S || !vis || document.hidden) return; const dt = Math.min(.05, (ms - last) / 1000 || .016); last = ms;
  if (tw) { tw.t = Math.min(1, tw.t + dt / 1.3); const e = tw.t < .5 ? 4 * tw.t ** 3 : 1 - (-2 * tw.t + 2) ** 3 / 2; cam.position.lerpVectors(tw.p0, tw.p, e); ctl.target.lerpVectors(tw.q0, tw.q, e); cam.fov = tw.f0 + (tw.f - tw.f0) * e; cam.updateProjectionMatrix(); dirty = 3; if (tw.t >= 1) tw = null; }
  if (ctl.update()) dirty = 3; const t = target(), k = calm ? 1 : 1 - Math.exp(-dt * 7);
  t.forEach((v, i) => { const d = v - st.cur[i]; if (Math.abs(d) > .002) dirty = 3; st.cur[i] += d * k; U.dim.value[i] = st.cur[i]; }); { const d = st.day - st.curDay; if (Math.abs(d) > .002) dirty = 3; st.curDay += d * k; }
  const out = S.o.bg === 'dusk' && !['market'].includes(S.D.id), avg = S.L.mean.slice(0, 5).reduce((a, v, i) => a + Math.sqrt(v * st.cur[i]), 0) ** 2 * .6 + st.curDay * S.L.mean[5] * DAY(out);
  const ex = (out ? .5 : .54) / Math.max(.8, avg) ** .86; st.exp += (ex - st.exp) * (st.exp === 1 || calm ? 1 : k * .6); if (Math.abs(ex - st.exp) / ex > .01) dirty = 3;
  if (S.water && !calm) dirty = 1; if (dirty-- <= 0) { dirty = 0; return; }
  U.expo.value = st.exp; U.day.value = st.curDay * DAY(out); U.night.value = out ? .9 : .3; U.amb.value = out ? .02 : .1; U.heat.value = st.heat; U.time.value = calm ? 0 : ms / 1000; U.eye.value.copy(cam.position);
  U.hmax.value = [1000, 1000, 200, 200, 2000, 1000][st.i]; skyU.top.value.lerpColors(cTop[0], cTop[1], st.curDay); skyU.hor.value.lerpColors(cHor[0], cHor[1], st.curDay); skyU.stars.value = 1 - st.curDay; sky.position.copy(cam.position);
  R.clear(); if (!st.heat) { const enc = c => c.setRGB(c.r ** .4545, c.g ** .4545, c.b ** .4545); enc(skyU.top.value); enc(skyU.hor.value); R.render(scSky, cam);
    if (!st.cut) { R.render(scSt, cam); U.mir.value = S.water ? 2 : 1; scMir.position.y = S.water ? -2.2 : 0; /* 以地面或水面為鏡面 */ U.eye.value.y = -cam.position.y; R.render(scMir, cam); U.eye.value.y = cam.position.y; U.mir.value = 0; } }
  R.render(scMain, cam); if (!st.heat && !st.cut) R.render(scGl, cam);
}
R.setClearColor(0x0b0d14, 1); requestAnimationFrame(frame);
const want = SCENES.findIndex(s => '#' + s.id === location.hash); open(want < 0 ? 0 : want); addEventListener('hashchange', () => { const i = SCENES.findIndex(s => '#' + s.id === location.hash); if (i >= 0 && i !== st.i) open(i); });

// 嵌入「舞光照明生態城」時：?only=classroom,office 只顯示指定空間的分頁
{ const q = new URLSearchParams(location.search), only = (q.get('only') || '').split(',').filter(Boolean);
  if (q.has('embed')) document.documentElement.classList.add('embed');
  if (only.length) [...$('tabs').children].forEach((b, k) => { b.hidden = !only.includes(SCENES[k].id); });
  if (only.length < 2 && q.has('embed')) $('tabs').hidden = true; }
