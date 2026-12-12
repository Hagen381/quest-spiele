// Blockfall – ein Block-Stapelspiel für WebXR (Meta Quest 3S), Bildschirm als Rückfall.
import * as THREE from '../vendor/three.module.js';

// ---------------------------------------------------------------- Konstanten
const COLS = 10, ROWS = 20, HIDDEN = 4, S = 0.055;          // S = Kantenlänge eines Blocks in Metern
const BW = COLS * S, BH = ROWS * S;
const PANEL_W = 0.3, PANEL_H = 0.6, PANEL_GAP = 0.05;
const PANEL_X = BW / 2 + PANEL_GAP + PANEL_W / 2;
const PANEL_Y = BH / 2 - PANEL_H / 2;

const SHAPES = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};
const TYPES = Object.keys(SHAPES);
const COLORS = { I: 0xff5d8f, O: 0xffc145, T: 0x2ec4b6, S: 0x7bd389, Z: 0x5e8bff, J: 0xb388ff, L: 0xff8a5b };
const KICKS = [[0, 0], [-1, 0], [1, 0], [0, 1], [-2, 0], [2, 0], [-1, 1], [1, 1], [0, 2]];
const LINE_SCORE = [0, 100, 300, 500, 800];
const DAS = 0.17, ARR = 0.05, LOCK_DELAY = 0.5, MAX_LOCK_RESETS = 15, CLEAR_TIME = 0.3;

// ---------------------------------------------------------------- Szene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const BG = new THREE.Color(0x070b18);
scene.background = BG;
scene.fog = new THREE.Fog(0x070b18, 4, 14);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 50);
camera.position.set(0, 1.5, 1.6);

scene.add(new THREE.HemisphereLight(0xbfd0ff, 0x1a1030, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(1, 3, 2);
scene.add(sun);

// Umgebung (nur in VR und am Bildschirm, in Mixed Reality ausgeblendet)
const env = new THREE.Group();
scene.add(env);
{
  const floor = new THREE.Mesh(new THREE.CircleGeometry(8, 64), new THREE.MeshStandardMaterial({ color: 0x0e1430, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  env.add(floor);
  const grid = new THREE.GridHelper(16, 32, 0x2d3d78, 0x18224a);
  grid.position.y = 0.002;
  env.add(grid);
}
const FLOATERS = 36;
const floaters = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true, opacity: 0.55 }), FLOATERS);
const floaterData = [];
for (let i = 0; i < FLOATERS; i++) {
  const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 4;
  floaterData.push({
    p: new THREE.Vector3(Math.cos(a) * r, 0.6 + Math.random() * 4, Math.sin(a) * r),
    rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, 0),
    spin: (Math.random() - 0.5) * 0.6, bob: Math.random() * 6, s: 0.12 + Math.random() * 0.25,
  });
  floaters.setColorAt(i, new THREE.Color(COLORS[TYPES[i % TYPES.length]]));
}
env.add(floaters);

// Spielfeld-Gruppe: Ursprung = Mitte des Spielfelds
const board = new THREE.Group();
board.position.set(0, 1.5, 0);
scene.add(board);

{
  const back = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH),
    new THREE.MeshBasicMaterial({ color: 0x0b1128, transparent: true, opacity: 0.88 }));
  board.add(back);
  const pts = [];
  for (let x = 1; x < COLS; x++) pts.push(-BW / 2 + x * S, -BH / 2, 0.001, -BW / 2 + x * S, BH / 2, 0.001);
  for (let y = 1; y < ROWS; y++) pts.push(-BW / 2, -BH / 2 + y * S, 0.001, BW / 2, -BH / 2 + y * S, 0.001);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  board.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1e2a5a })));

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a4a8c, emissive: 0x18245a, roughness: 0.4, metalness: 0.3 });
  const t = 0.018;
  const bars = [
    [BW + 2 * t, t, -BH / 2 - t / 2, 0], [BW + 2 * t, t, BH / 2 + t / 2, 0],
    [t, BH, 0, -BW / 2 - t / 2], [t, BH, 0, BW / 2 + t / 2],
  ];
  for (const [w, h, y, x] of bars) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, S), frameMat);
    m.position.set(x, y, S / 2);
    board.add(m);
  }
}

// Blöcke
const blockGeo = new THREE.BoxGeometry(S * 0.92, S * 0.92, S * 0.92);
const MAX_SOLID = COLS * ROWS + 4 + 4 * 3 + 4;
const solid = new THREE.InstancedMesh(blockGeo, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }), MAX_SOLID);
solid.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
solid.setColorAt(0, new THREE.Color());
solid.frustumCulled = false;
board.add(solid);

const ghost = new THREE.InstancedMesh(blockGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }), 4);
ghost.setColorAt(0, new THREE.Color());
ghost.frustumCulled = false;
board.add(ghost);

const MAX_PARTICLES = 260;
const particles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), MAX_PARTICLES);
particles.setColorAt(0, new THREE.Color());
particles.frustumCulled = false;
particles.count = 0;
board.add(particles);
const parts = [];

// Text-Tafeln (Canvas-Texturen)
function makePanel(w, h, pxW, pxH) {
  const canvas = document.createElement('canvas');
  canvas.width = pxW; canvas.height = pxH;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return { canvas, ctx: canvas.getContext('2d'), tex, mesh };
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panelBg(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  roundRect(ctx, 4, 4, w - 8, h - 8, 28);
  ctx.fillStyle = 'rgba(11,17,40,0.88)'; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#3a4a8c'; ctx.stroke();
}
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const leftPanel = makePanel(PANEL_W, PANEL_H, 384, 768);
leftPanel.mesh.position.set(-PANEL_X, PANEL_Y, 0);
board.add(leftPanel.mesh);
const rightPanel = makePanel(PANEL_W, PANEL_H, 384, 768);
rightPanel.mesh.position.set(PANEL_X, PANEL_Y, 0);
board.add(rightPanel.mesh);
const msgPanel = makePanel(0.62, 0.31, 768, 384);
msgPanel.mesh.position.set(0, 0.05, 0.09);
msgPanel.mesh.renderOrder = 10;
board.add(msgPanel.mesh);
const helpPanel = makePanel(BW + 2 * (PANEL_W + PANEL_GAP), 0.21, 1536, 288);
helpPanel.mesh.position.set(0, -BH / 2 - 0.15, 0);
board.add(helpPanel.mesh);

// Canvas-y (Pixel) in lokale y-Koordinate des Spielfelds
const panelY = (px) => PANEL_Y + PANEL_H / 2 - (px / 768) * PANEL_H;
const HOLD_POS = new THREE.Vector3(-PANEL_X, panelY(165), S / 2);
const NEXT_POS = [165, 330, 495].map((px) => new THREE.Vector3(PANEL_X, panelY(px), S / 2));

// ---------------------------------------------------------------- Audio
let audio = null;
function ensureAudio() {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
  if (audio && audio.state === 'suspended') audio.resume();
}
function tone(freq, dur = 0.08, type = 'square', vol = 0.06, slideTo = null, delay = 0) {
  if (!audio) return;
  const t = audio.currentTime + delay;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  move: () => tone(420, 0.03, 'square', 0.025),
  rotate: () => tone(660, 0.05, 'triangle', 0.05, 880),
  lock: () => tone(140, 0.09, 'sine', 0.12, 70),
  drop: () => tone(300, 0.12, 'sawtooth', 0.05, 60),
  hold: () => tone(520, 0.08, 'triangle', 0.05, 390),
  clear: (n) => { [523, 659, 784, 1047].slice(0, n + (n === 4 ? 0 : 1)).forEach((f, i) => tone(f, 0.14, 'triangle', 0.08, null, i * 0.07)); },
  level: () => { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.1, 'square', 0.04, null, i * 0.06)); },
  over: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.05, null, i * 0.18)); },
};

// ---------------------------------------------------------------- Haptik
function pulse(intensity, ms) {
  const session = renderer.xr.getSession();
  if (!session) return;
  for (const src of session.inputSources) {
    const act = src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0];
    if (act && act.pulse) act.pulse(intensity, ms);
  }
}

// ---------------------------------------------------------------- Spiellogik
const G = {
  grid: [], piece: null, bag: [], next: [], hold: null, canHold: true,
  score: 0, lines: 0, level: 1, state: 'ready',
  fallT: 0, lockT: 0, lockResets: 0, clearRows: [], clearT: 0,
  best: Number(localStorage.getItem('blockfall-best') || 0),
};

function emptyGrid() { return Array.from({ length: ROWS + HIDDEN }, () => Array(COLS).fill(null)); }
function rotateMatrix(m, dir) {
  const n = m.length, r = m.map((row) => row.slice());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) r[y][x] = dir > 0 ? m[n - 1 - x][y] : m[x][n - 1 - y];
  return r;
}
function cells(m, px, py) {
  const out = [];
  for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) if (m[r][c]) out.push([px + c, py - r]);
  return out;
}
function collides(m, px, py) {
  for (const [x, y] of cells(m, px, py)) {
    if (x < 0 || x >= COLS || y < 0) return true;
    if (y < ROWS + HIDDEN && G.grid[y][x]) return true;
  }
  return false;
}
function refillNext() {
  while (G.next.length < 4) {
    if (!G.bag.length) {
      G.bag = TYPES.slice();
      for (let i = G.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [G.bag[i], G.bag[j]] = [G.bag[j], G.bag[i]]; }
    }
    G.next.push(G.bag.pop());
  }
}
function spawn(type) {
  const m = SHAPES[type].map((r) => r.slice());
  const firstRow = m.findIndex((row) => row.some(Boolean));
  const px = Math.floor((COLS - m.length) / 2);
  let py = ROWS - 1 + firstRow;
  if (collides(m, px, py)) py++;
  if (collides(m, px, py)) { gameOver(); return; }
  G.piece = { type, m, x: px, y: py };
  G.fallT = 0; G.lockT = 0; G.lockResets = 0;
}
function spawnNext() { refillNext(); spawn(G.next.shift()); refillNext(); }

function newGame() {
  G.grid = emptyGrid(); G.bag = []; G.next = []; G.hold = null; G.canHold = true;
  G.score = 0; G.lines = 0; G.level = 1; G.clearRows = [];
  G.state = 'play';
  spawnNext();
  drawHud(); drawMessage();
}
function gameOver() {
  G.state = 'over'; G.piece = null;
  if (G.score > G.best) { G.best = G.score; localStorage.setItem('blockfall-best', String(G.best)); }
  sfx.over(); pulse(0.8, 300);
  drawHud(); drawMessage();
}
function setPause(p) {
  if (p && G.state === 'play') G.state = 'pause';
  else if (!p && G.state === 'pause') G.state = 'play';
  drawMessage();
}

function onGround() { return collides(G.piece.m, G.piece.x, G.piece.y - 1); }
function resetLock() {
  if (G.lockT > 0 && G.lockResets < MAX_LOCK_RESETS) { G.lockT = 0; G.lockResets++; }
}
function tryMove(dx, dy) {
  const p = G.piece;
  if (!p || collides(p.m, p.x + dx, p.y + dy)) return false;
  p.x += dx; p.y += dy;
  if (dx) resetLock();
  return true;
}
function tryRotate(dir) {
  const p = G.piece;
  if (!p || p.type === 'O') return;
  const m = rotateMatrix(p.m, dir);
  for (const [kx, ky] of KICKS) {
    const k = dir > 0 ? kx : -kx;
    if (!collides(m, p.x + k, p.y + ky)) {
      p.m = m; p.x += k; p.y += ky; resetLock(); sfx.rotate(); pulse(0.15, 20);
      return;
    }
  }
}
function dropY() {
  const p = G.piece; let y = p.y;
  while (!collides(p.m, p.x, y - 1)) y--;
  return y;
}
function hardDrop() {
  const p = G.piece; if (!p) return;
  const y = dropY();
  G.score += 2 * (p.y - y);
  p.y = y;
  sfx.drop(); pulse(0.5, 60);
  lockPiece();
}
function holdPiece() {
  if (!G.piece || !G.canHold) return;
  const cur = G.piece.type;
  if (G.hold) { const h = G.hold; G.hold = cur; spawn(h); }
  else { G.hold = cur; spawnNext(); }
  G.canHold = false;
  sfx.hold();
  drawHud();
}
function lockPiece() {
  const p = G.piece;
  let above = true;
  for (const [x, y] of cells(p.m, p.x, p.y)) { G.grid[y][x] = p.type; if (y < ROWS) above = false; }
  G.piece = null; G.canHold = true;
  if (above) { gameOver(); return; }   // komplett oberhalb des sichtbaren Felds abgelegt
  sfx.lock(); pulse(0.25, 40);
  const full = [];
  for (let y = 0; y < ROWS + HIDDEN; y++) if (G.grid[y].every(Boolean)) full.push(y);
  if (full.length) {
    G.clearRows = full; G.clearT = CLEAR_TIME; G.state = 'clear';
    sfx.clear(full.length); pulse(0.4 + 0.15 * full.length, 120 + 40 * full.length);
    for (const y of full) for (let x = 0; x < COLS; x++) burst(x, y, G.grid[y][x]);
  } else {
    spawnNext();
  }
  drawHud();
}
function finishClear() {
  const n = G.clearRows.length;
  G.grid = G.grid.filter((_, y) => !G.clearRows.includes(y));
  while (G.grid.length < ROWS + HIDDEN) G.grid.push(Array(COLS).fill(null));
  const oldLevel = G.level;
  G.lines += n;
  G.score += LINE_SCORE[Math.min(n, 4)] * oldLevel;
  G.level = 1 + Math.floor(G.lines / 10);
  if (G.level > oldLevel) sfx.level();
  G.clearRows = []; G.state = 'play';
  spawnNext();
  drawHud();
}
const gravity = () => Math.max(0.05, 0.85 * Math.pow(0.85, G.level - 1));

// ---------------------------------------------------------------- Partikel
function cellPos(x, y) { return new THREE.Vector3((x - COLS / 2 + 0.5) * S, (y - ROWS / 2 + 0.5) * S, S / 2); }
function burst(x, y, type) {
  for (let i = 0; i < 2; i++) {
    if (parts.length >= MAX_PARTICLES) parts.shift();
    parts.push({
      p: cellPos(x, y), v: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.3 + Math.random() * 1.0, 0.3 + Math.random() * 0.9),
      life: 0.9, color: new THREE.Color(COLORS[type] || 0xffffff),
    });
  }
}
const _fp = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
function updateParticles(dt) {
  for (const pt of parts) { pt.v.y -= 2.5 * dt; pt.p.addScaledVector(pt.v, dt); pt.life -= dt; }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  parts.forEach((pt, i) => {
    const sc = Math.max(0.001, (pt.life / 0.9) * S * 0.45);
    _m.compose(pt.p, _q.identity(), _s.set(sc, sc, sc));
    particles.setMatrixAt(i, _m);
    particles.setColorAt(i, pt.color);
  });
  particles.count = parts.length;
  particles.instanceMatrix.needsUpdate = true;
  if (particles.instanceColor) particles.instanceColor.needsUpdate = true;
}

// ---------------------------------------------------------------- Darstellung
let nSolid = 0;
function putBlock(pos, color, scale = 1) {
  _m.compose(pos, _q.identity(), _s.set(scale, scale, scale));
  solid.setMatrixAt(nSolid, _m);
  solid.setColorAt(nSolid, color);
  nSolid++;
}
function putPreview(type, center, scale) {
  const m = SHAPES[type];
  let minX = 9, maxX = -9, minY = 9, maxY = -9;
  const cs = cells(m, 0, 0);
  for (const [x, y] of cs) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  _c.set(COLORS[type]);
  for (const [x, y] of cs) {
    putBlock(new THREE.Vector3(center.x + (x - cx) * S * scale, center.y + (y - cy) * S * scale, center.z), _c, scale);
  }
}
function renderBoard(time) {
  nSolid = 0;
  const flash = 0.5 + 0.5 * Math.sin(time * 40);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = G.grid[y] && G.grid[y][x];
    if (!t) continue;
    _c.set(COLORS[t]);
    if (G.state === 'clear' && G.clearRows.includes(y)) _c.lerp(new THREE.Color(0xffffff), flash);
    else if (G.state === 'over') _c.multiplyScalar(0.35);
    putBlock(cellPos(x, y), _c);
  }
  ghost.count = 0;
  if (G.piece && (G.state === 'play' || G.state === 'pause')) {
    const p = G.piece;
    _c.set(COLORS[p.type]);
    const gy = dropY();
    let gi = 0;
    for (const [x, y] of cells(p.m, p.x, gy)) {
      if (y < ROWS && gy !== p.y) { _m.compose(cellPos(x, y), _q.identity(), _s.set(1, 1, 1)); ghost.setMatrixAt(gi, _m); ghost.setColorAt(gi, _c); gi++; }
    }
    ghost.count = gi;
    for (const [x, y] of cells(p.m, p.x, p.y)) if (y < ROWS) putBlock(cellPos(x, y), _c);
  }
  if (G.state !== 'ready') {
    if (G.hold) putPreview(G.hold, HOLD_POS, G.canHold ? 0.75 : 0.6);
    G.next.slice(0, 3).forEach((t, i) => putPreview(t, NEXT_POS[i], i === 0 ? 0.75 : 0.6));
  }
  solid.count = nSolid;
  solid.instanceMatrix.needsUpdate = true;
  if (solid.instanceColor) solid.instanceColor.needsUpdate = true;
  ghost.instanceMatrix.needsUpdate = true;
  if (ghost.instanceColor) ghost.instanceColor.needsUpdate = true;
}

function drawHud() {
  {
    const { ctx, canvas, tex } = leftPanel;
    panelBg(ctx, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8fa0e0'; ctx.font = `700 40px ${FONT}`; ctx.fillText('HALTEN', 192, 64);
    roundRect(ctx, 52, 90, 280, 150, 18); ctx.strokeStyle = '#26326a'; ctx.lineWidth = 4; ctx.stroke();
    const stat = (label, value, y) => {
      ctx.fillStyle = '#8fa0e0'; ctx.font = `700 34px ${FONT}`; ctx.fillText(label, 192, y);
      ctx.fillStyle = '#ffffff'; ctx.font = `800 62px ${FONT}`; ctx.fillText(value, 192, y + 66);
    };
    stat('PUNKTE', G.score.toLocaleString('de-DE'), 330);
    stat('REIHEN', String(G.lines), 480);
    stat('LEVEL', String(G.level), 630);
    tex.needsUpdate = true;
  }
  {
    const { ctx, canvas, tex } = rightPanel;
    panelBg(ctx, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8fa0e0'; ctx.font = `700 40px ${FONT}`; ctx.fillText('NÄCHSTE', 192, 64);
    [90, 255, 420].forEach((y, i) => { roundRect(ctx, 52, y, 280, 150, 18); ctx.strokeStyle = i ? '#1d2756' : '#26326a'; ctx.lineWidth = 4; ctx.stroke(); });
    ctx.fillStyle = '#8fa0e0'; ctx.font = `700 34px ${FONT}`; ctx.fillText('REKORD', 192, 640);
    ctx.fillStyle = '#ffc145'; ctx.font = `800 54px ${FONT}`; ctx.fillText(G.best.toLocaleString('de-DE'), 192, 702);
    tex.needsUpdate = true;
  }
}
function drawMessage() {
  const { ctx, canvas, tex, mesh } = msgPanel;
  const xr = renderer.xr.isPresenting;
  let lines = null;
  if (G.state === 'ready') lines = ['BLOCKFALL', xr ? 'Trigger drücken zum Start' : 'Enter drücken zum Start'];
  else if (G.state === 'pause') lines = ['PAUSE', xr ? 'Linken Stick drücken zum Weiterspielen' : 'P drücken zum Weiterspielen'];
  else if (G.state === 'over') lines = ['SPIEL VORBEI', `${G.score.toLocaleString('de-DE')} Punkte`, xr ? 'Trigger = neues Spiel' : 'Enter = neues Spiel'];
  mesh.visible = !!lines;
  if (!lines) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  roundRect(ctx, 6, 6, canvas.width - 12, canvas.height - 12, 36);
  ctx.fillStyle = 'rgba(7,11,24,0.92)'; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = '#ffc145'; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffc145'; ctx.font = `900 92px ${FONT}`; ctx.fillText(lines[0], 384, lines.length > 2 ? 130 : 160);
  ctx.fillStyle = '#e8ecff'; ctx.font = `600 40px ${FONT}`;
  lines.slice(1).forEach((l, i) => ctx.fillText(l, 384, (lines.length > 2 ? 215 : 260) + i * 70));
  tex.needsUpdate = true;
}
function drawHelp() {
  const { ctx, canvas, tex } = helpPanel;
  panelBg(ctx, canvas.width, canvas.height);
  const xr = renderer.xr.isPresenting;
  const items = xr
    ? [['Stick', 'verschieben / ↓ schneller'], ['A · X', 'drehen'], ['B · Y', 'zurückdrehen'], ['Trigger', 'fallen lassen'], ['Griff', 'zur Seite legen'], ['R-Stick drücken', 'Feld holen']]
    : [['← →', 'verschieben'], ['↓', 'schneller'], ['↑ / X', 'drehen'], ['Z', 'zurückdrehen'], ['Leertaste', 'fallen lassen'], ['C', 'zur Seite legen']];
  ctx.textAlign = 'center';
  const colW = (canvas.width - 40) / 3;
  items.forEach(([k, v], i) => {
    const cx = 20 + colW * (i % 3) + colW / 2, cy = 95 + Math.floor(i / 3) * 115;
    ctx.fillStyle = '#ffc145'; ctx.font = `800 40px ${FONT}`; ctx.fillText(k, cx, cy - 4);
    ctx.fillStyle = '#b9c2e8'; ctx.font = `500 32px ${FONT}`; ctx.fillText(v, cx, cy + 34);
  });
  tex.needsUpdate = true;
}

// ---------------------------------------------------------------- Eingabe
const keysHeld = new Set();
const actions = [];
window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'].includes(e.code)) e.preventDefault();
  keysHeld.add(e.code);
  if (e.repeat) return;
  const map = { ArrowUp: 'rotCW', KeyX: 'rotCW', KeyZ: 'rotCCW', KeyY: 'rotCCW', Space: 'drop', KeyC: 'hold',
    ShiftLeft: 'hold', KeyP: 'pause', Escape: 'pause', Enter: 'start' };
  if (map[e.code]) actions.push(map[e.code]);
  ensureAudio();
});
window.addEventListener('keyup', (e) => keysHeld.delete(e.code));
window.addEventListener('blur', () => { keysHeld.clear(); setPause(true); });

const padPrev = new Map();     // handedness -> vorherige Tastenzustände
const stickState = new Map();  // handedness -> {h, down}
function pollGamepads() {
  let h = 0, down = false;
  const session = renderer.xr.getSession();
  if (!session) return { h, down };
  for (const src of session.inputSources) {
    const gp = src.gamepad;
    if (!gp) continue;
    const hand = src.handedness || 'none';
    const prev = padPrev.get(hand) || [];
    const pressed = (i) => gp.buttons[i] && gp.buttons[i].pressed;
    const edge = (i) => pressed(i) && !prev[i];
    const playing = G.state === 'play';
    if (edge(0)) actions.push(playing ? 'drop' : 'start');
    if (edge(1)) actions.push('hold');
    if (edge(3)) actions.push(hand === 'left' ? 'pause' : 'recenter');
    if (edge(4)) actions.push(playing ? 'rotCW' : 'start');
    if (edge(5)) actions.push('rotCCW');
    padPrev.set(hand, gp.buttons.map((b) => b.pressed));

    const ax = gp.axes.length >= 4 ? gp.axes[2] : (gp.axes[0] || 0);
    const ay = gp.axes.length >= 4 ? gp.axes[3] : (gp.axes[1] || 0);
    const st = stickState.get(hand) || { h: 0, down: false };
    // Hysterese, damit der Stick nicht flattert
    if (st.h === 0 && Math.abs(ax) > 0.55 && Math.abs(ax) > Math.abs(ay)) st.h = Math.sign(ax);
    else if (st.h !== 0 && Math.abs(ax) < 0.35) st.h = 0;
    if (!st.down && ay > 0.6 && ay > Math.abs(ax)) st.down = true;
    else if (st.down && ay < 0.4) st.down = false;
    stickState.set(hand, st);
    if (st.h) h = st.h;
    if (st.down) down = true;
  }
  return { h, down };
}

let hDir = 0, hTimer = 0;
function handleInput(dt) {
  const pad = pollGamepads();
  let h = pad.h;
  if (keysHeld.has('ArrowLeft')) h = -1;
  if (keysHeld.has('ArrowRight')) h = 1;
  const down = pad.down || keysHeld.has('ArrowDown');

  for (const a of actions.splice(0)) {
    if (a === 'recenter') { recenter(); continue; }
    if (a === 'start') { if (G.state === 'ready' || G.state === 'over') newGame(); else if (G.state === 'pause') setPause(false); continue; }
    if (a === 'pause') { setPause(G.state === 'play'); continue; }
    if (G.state !== 'play') continue;
    if (a === 'rotCW') tryRotate(1);
    else if (a === 'rotCCW') tryRotate(-1);
    else if (a === 'drop') hardDrop();
    else if (a === 'hold') holdPiece();
  }
  if (G.state !== 'play' || !G.piece) { hDir = h; return false; }

  if (h !== hDir) {
    hDir = h; hTimer = DAS;
    if (h && tryMove(h, 0)) sfx.move();
  } else if (h) {
    hTimer -= dt;
    while (hTimer <= 0) { if (tryMove(h, 0)) sfx.move(); hTimer += ARR; }
  }
  return down;
}

// ---------------------------------------------------------------- Spielfeld ausrichten
const _hp = new THREE.Vector3(), _hd = new THREE.Vector3();
let recenterIn = 0;
function recenter() {
  if (!renderer.xr.isPresenting) return;
  const xrCam = renderer.xr.getCamera();
  xrCam.getWorldPosition(_hp);
  xrCam.getWorldDirection(_hd);
  _hd.y = 0;
  if (_hd.lengthSq() < 1e-4) _hd.set(0, 0, -1);
  _hd.normalize();
  board.position.set(_hp.x + _hd.x * 1.15, Math.max(0.9, _hp.y - 0.12), _hp.z + _hd.z * 1.15);
  board.rotation.set(0, Math.atan2(-_hd.x, -_hd.z), 0);
}

// ---------------------------------------------------------------- XR-Sitzung
const overlay = document.getElementById('overlay');
const btnVR = document.getElementById('btn-vr');
const btnAR = document.getElementById('btn-ar');
const btnFlat = document.getElementById('btn-flat');
const hint = document.getElementById('hint');

async function checkSupport() {
  if (!('xr' in navigator)) {
    hint.textContent = window.isSecureContext
      ? 'Dieser Browser kann kein WebXR. Bitte im Browser der Quest öffnen.'
      : 'WebXR braucht HTTPS. Bitte über die https-Adresse öffnen.';
    return;
  }
  try { btnVR.disabled = !(await navigator.xr.isSessionSupported('immersive-vr')); } catch { btnVR.disabled = true; }
  try { btnAR.disabled = !(await navigator.xr.isSessionSupported('immersive-ar')); } catch { btnAR.disabled = true; }
  if (btnVR.disabled && btnAR.disabled) hint.textContent = 'Kein VR-Headset gefunden. Am Bildschirm spielen geht trotzdem.';
}
checkSupport();

let currentSession = null;
async function startXR(mode) {
  ensureAudio();
  if (currentSession) return;
  try {
    const session = await navigator.xr.requestSession(mode, { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    currentSession = session;
    const ar = mode === 'immersive-ar';
    scene.background = ar ? null : BG;
    scene.fog = ar ? null : new THREE.Fog(0x070b18, 4, 14);
    env.visible = !ar;
    session.addEventListener('end', onSessionEnd);
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') setPause(true); });
    await renderer.xr.setSession(session);
    overlay.classList.add('hidden');
    recenterIn = 12;           // nach ein paar Bildern, wenn die Kopfposition steht
    drawHelp(); drawMessage();
  } catch (err) {
    currentSession = null;
    hint.textContent = 'Start fehlgeschlagen: ' + (err && err.message ? err.message : err);
  }
}
function onSessionEnd() {
  currentSession = null;
  setPause(true);
  scene.background = BG; scene.fog = new THREE.Fog(0x070b18, 4, 14); env.visible = true;
  board.position.set(0, 1.5, 0); board.rotation.set(0, 0, 0);
  padPrev.clear(); stickState.clear();
  overlay.classList.remove('hidden');
  drawHelp(); drawMessage();
}
btnVR.addEventListener('click', () => startXR('immersive-vr'));
btnAR.addEventListener('click', () => startXR('immersive-ar'));
btnFlat.addEventListener('click', () => {
  ensureAudio();
  overlay.classList.add('hidden');
  if (G.state === 'pause') setPause(false);
  renderer.domElement.focus();
});
renderer.domElement.addEventListener('pointerdown', () => { if (G.state === 'ready' || G.state === 'over') actions.push('start'); });

function fitCamera() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.aspect = aspect;
  const needW = BW + 2 * (PANEL_W + PANEL_GAP) + 0.15, needH = BH + 0.5;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const dist = Math.max(needH / 2 / tanV, needW / 2 / (tanV * aspect));
  camera.position.set(0, 1.5 - 0.06, dist);
  camera.lookAt(0, 1.5 - 0.06, 0);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', fitCamera);
fitCamera();

// ---------------------------------------------------------------- Hauptschleife
G.grid = emptyGrid();
refillNext();
drawHud(); drawMessage(); drawHelp();

const timer = new THREE.Timer();
let elapsed = 0;
let drawHudSoon = false;
renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  elapsed += dt;

  if (recenterIn > 0 && --recenterIn === 0) recenter();

  const soft = handleInput(dt);
  if (G.state === 'play' && G.piece) {
    const interval = soft ? Math.min(gravity(), 0.035) : gravity();
    G.fallT += dt;
    while (G.fallT >= interval && G.piece) {
      G.fallT -= interval;
      if (tryMove(0, -1)) { if (soft) { G.score += 1; drawHudSoon = true; } }
      else break;
    }
    if (G.piece && onGround()) {
      G.lockT += dt;
      if (G.lockT >= LOCK_DELAY) lockPiece();
    } else if (G.piece) {
      G.lockT = 0;
    }
  } else if (G.state === 'clear') {
    G.clearT -= dt;
    if (G.clearT <= 0) finishClear();
  }
  if (drawHudSoon) { drawHudSoon = false; drawHud(); }

  // Umgebung
  floaterData.forEach((f, i) => {
    f.rot.y += f.spin * dt; f.rot.x += f.spin * 0.5 * dt;
    _fp.set(f.p.x, f.p.y + Math.sin(elapsed * 0.6 + f.bob) * 0.15, f.p.z);
    _m.compose(_fp, _q.setFromEuler(f.rot), _s.set(f.s, f.s, f.s));
    floaters.setMatrixAt(i, _m);
  });
  floaters.instanceMatrix.needsUpdate = true;

  updateParticles(dt);
  renderBoard(elapsed);
  renderer.render(scene, camera);
});

// Für automatische Tests
window.__blockfall = { G, newGame, setPause, board, renderer, camera };
