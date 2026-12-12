/* ==================================================================
   RUNENHALLE – ein Schießstand in der Ego-Perspektive
   ------------------------------------------------------------------
   Gebaut mit Three.js. Der Code ist in sieben Abschnitte geteilt.
   Wenn du etwas ausprobieren willst: fang bei STELLSCHRAUBEN an.
   ================================================================== */

/* ---------- STELLSCHRAUBEN ----------------------------------------
   Hier darfst du drehen. Kleine Änderungen, großer Unterschied.
------------------------------------------------------------------- */
const STELL = {
  laufTempo:     8.0,    // Meter pro Sekunde – man rennt von selbst
  sprintTempo:   9.8,    // mit Shift noch ein Stück schneller
  sprungKraft:   7.0,    // höher = du springst höher (reicht auf eine Kiste)
  schwerkraft:   19.0,   // höher = du fällst schneller
  augenhoehe:    1.68,
  hockhoehe:     1.12,

  magazin:       30,     // Schüsse, bis nachgeladen werden muss
  nachladeZeit:  2.1,    // Sekunden
  feuerPause:    0.095,  // Sekunden zwischen zwei Schüssen -> gut 10 Schuss/Sekunde
  streuungRuhe:  0.003,  // Streuung im Stehen
  streuungLauf:  0.026,  // zusätzliche Streuung beim Laufen
  streuungSerie: 0.0022, // jeder Schuss in Folge macht den nächsten ungenauer
  rueckstoss:    0.015,  // wie stark die Kamera pro Schuss nach oben ruckt
  rueckstossSeit:0.011,  // und wie weit zur Seite

  punkteStein:   100,
  punkteKern:    250,

  // --- Messerwurf (Taste E) ---
  messerTempo:      24.0,   // wie schnell das Messer fliegt
  messerSchwerkraft:11.0,   // wie stark es dabei absackt
  messerPause:       0.22,  // kurze Wurfbewegung, damit nicht 60 Messer pro Sekunde fliegen
  messerStein:     150,     // Messer geben mehr Punkte – sie sind schwerer zu treffen
  messerKern:      400
};

/* ---------- 1. GRUNDGERÜST: Szene, Kamera, Renderer --------------- */
const leinwand = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas: leinwand, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
// Schatten einschalten. "Soft" heißt: weiche Kanten statt harter Treppen.
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Tone Mapping rechnet helle Stellen so um, wie eine echte Kamera es täte.
// Ohne das wird jedes Licht einfach nur weiß und flach.
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.xr.enabled = true;   // VR: WebXR für die Quest – am Bildschirm ändert das nichts

const szene = new THREE.Scene();
szene.background = new THREE.Color(0x0a0d14);
szene.fog = new THREE.FogExp2(0x0a0d14, 0.021);

// Die Kamera ist dein Auge. 75 Grad Blickwinkel ist für Shooter üblich.
const kamera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 200);
kamera.rotation.order = 'YXZ';   // erst drehen (y), dann nicken (x) – sonst kippt das Bild
kamera.position.set(0, STELL.augenhoehe, 12);
szene.add(kamera);               // muss in der Szene sein, damit die Waffe mitgerendert wird

/* Bei einem schmalen Fenster wird das Blickfeld seitlich eng – dann öffnen
   wir es etwas, sonst sieht man fast nichts nach links und rechts. */
function kameraAnpassen() {
  kamera.aspect = innerWidth / innerHeight;
  kamera.fov = 75 + Math.min(0.40, Math.max(0, 0.85 - kamera.aspect)) * 34;
  kamera.updateProjectionMatrix();
}
addEventListener('resize', () => {
  kameraAnpassen();
  renderer.setSize(innerWidth, innerHeight);
});
kameraAnpassen();

/* ---------- 2. DIE WELT: Halle, Säulen, Fackeln -------------------
   Kein einziges Bild wird geladen. Die Steinmuster malen wir mit
   Code auf eine unsichtbare Zeichenfläche (Canvas) und legen sie
   dann als Textur über die Flächen.
------------------------------------------------------------------- */
const lader = new THREE.TextureLoader();

/* Eine Textur aus den eingebetteten Bilddaten bauen.
   kx / ky sagen, wie oft sich das Bild auf der Fläche wiederholt.
   Wichtig: Farbbilder müssen als sRGB markiert werden, Normal Maps NICHT –
   sonst rechnet die Grafikkarte die Helligkeiten zweimal um und alles
   sieht falsch aus. */
function karte(quelle, kx, ky, farbe) {
  const t = lader.load(quelle);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(kx, ky);
  if (farbe) t.encoding = THREE.sRGBEncoding;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

/* EIN KASTEN MIT RUNDEN KANTEN.
   Three.js kann von Haus aus nur scharfkantige Würfel, und genau daran
   erkennt man selbstgebaute 3D-Sachen sofort. Der Ausweg: Wir zeichnen
   ein Rechteck mit runden Ecken und ziehen es in die Tiefe – vorn und
   hinten mit einer Fase. In echt gibt es keine perfekt scharfe Kante,
   jede hat einen winzigen Radius, und genau der fängt das Licht als
   heller Streifen. Deshalb wirkt ein rundes Teil sofort wie Metall und
   ein scharfes wie ein Klotz.
   uvK sagt, wie oft die Textur auf dem Teil liegt. */
function rundKasten(b, h, t, r, uvK, seg) {
  r = Math.min(r === undefined ? 0.018 : r, b * 0.48, h * 0.48);
  const fase = Math.min(r * 0.85, t * 0.30);
  const x = b / 2, y = h / 2;
  const form = new THREE.Shape();
  form.moveTo(-x + r, -y);
  form.lineTo(x - r, -y);
  form.quadraticCurveTo(x, -y, x, -y + r);
  form.lineTo(x, y - r);
  form.quadraticCurveTo(x, y, x - r, y);
  form.lineTo(-x + r, y);
  form.quadraticCurveTo(-x, y, -x, y - r);
  form.lineTo(-x, -y + r);
  form.quadraticCurveTo(-x, -y, -x + r, -y);

  const tiefe = Math.max(0.002, t - fase * 2);
  const geo = new THREE.ExtrudeGeometry(form, {
    depth: tiefe, curveSegments: seg || 2,
    bevelEnabled: fase > 0.0006,
    bevelSize: fase, bevelThickness: fase, bevelSegments: 1
  });
  geo.translate(0, 0, -tiefe / 2);
  const uv = geo.attributes.uv, k = uvK || 4;
  for (let n = 0; n < uv.count; n++) uv.setXY(n, uv.getX(n) * k, uv.getY(n) * k);
  return geo;
}

/* Das leuchtende Runenband an der Rückwand malen wir weiter selbst:
   Jede Rune ist ein senkrechter Strich mit ein paar zufälligen Ästen. */
function runenTextur() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#52d6c4'; g.lineWidth = 4; g.lineCap = 'round';
  for (let i = 0; i < 13; i++) {
    const x = 24 + i * 37, y = 28;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 72); g.stroke();
    const aeste = 2 + Math.floor(Math.random() * 3);
    for (let a = 0; a < aeste; a++) {
      const ay = y + 10 + Math.random() * 56;
      const richtung = Math.random() < 0.5 ? -1 : 1;
      g.beginPath(); g.moveTo(x, ay);
      g.lineTo(x + richtung * (8 + Math.random() * 12), ay + (Math.random() * 20 - 10));
      g.stroke();
    }
  }
  return new THREE.CanvasTexture(c);
}

/* Eine winzige künstliche Umgebung für Spiegelungen (Environment Map).
   Metall sieht erst dann wie Metall aus, wenn sich etwas darin spiegelt.
   Wir malen dafür sechs Seiten eines Würfels: oben hell wie das Deckenloch,
   unten dunkel wie der Boden, an den Seiten ein warmer Fackelschimmer. */
function umgebungsSeite(oben, mitte, unten) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 0, 0, 64);
  v.addColorStop(0, oben); v.addColorStop(0.5, mitte); v.addColorStop(1, unten);
  g.fillStyle = v; g.fillRect(0, 0, 64, 64);
  return c;
}
const UMGEBUNG = new THREE.CubeTexture([
  umgebungsSeite('#4a5878', '#242c3e', '#0e1119'),   // +x
  umgebungsSeite('#4a5878', '#2c2a2a', '#0e1119'),   // -x
  umgebungsSeite('#9fb4e0', '#9fb4e0', '#6d7ea6'),   // oben
  umgebungsSeite('#141821', '#141821', '#141821'),   // unten
  umgebungsSeite('#3d4a66', '#2a3145', '#0e1119'),   // +z
  umgebungsSeite('#5a4a34', '#2a2b33', '#0e1119')    // -z (Fackelseite)
]);
UMGEBUNG.needsUpdate = true;
UMGEBUNG.encoding = THREE.sRGBEncoding;

/* Weicher Lichtfleck – als Sprite über jede Lichtquelle gelegt ergibt das
   den Schimmer, den man von echten Flammen kennt (fake bloom). */
function glutCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const v = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  v.addColorStop(0,   'rgba(255,255,255,1)');
  v.addColorStop(0.25,'rgba(255,255,255,0.55)');
  v.addColorStop(0.6, 'rgba(255,255,255,0.13)');
  v.addColorStop(1,   'rgba(255,255,255,0)');
  g.fillStyle = v; g.fillRect(0, 0, 128, 128);
  return c;
}
const GLUT = new THREE.CanvasTexture(glutCanvas());

function schimmer(farbe, groesse) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: GLUT, color: farbe, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  s.scale.setScalar(groesse);
  return s;
}

const HALLE = { halbX: 19, halbZ: 15, hoehe: 9 };
const saeulen = [];     // für die Kollisionsprüfung
const weltTeile = [];   // alles, woran ein Schuss abprallen kann

const bodenMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.boden, 13, 10, true),
  normalMap: karte(BILDER.bodenN, 13, 10, false),
  normalScale: new THREE.Vector2(1.0, 1.0),
  roughness: .94, metalness: 0
});
const wandMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.wand, 13, 3.2, true),
  normalMap: karte(BILDER.wandN, 13, 3.2, false),
  normalScale: new THREE.Vector2(1.1, 1.1),
  roughness: .93, metalness: 0
});
const saeuleMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.wand, 2, 2, true),
  normalMap: karte(BILDER.wandN, 2, 2, false),
  roughness: .92, metalness: 0
});
const steinMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.wand, 3, 1, true),
  normalMap: karte(BILDER.wandN, 3, 1, false),
  roughness: .93, metalness: 0
});

const boden = new THREE.Mesh(new THREE.PlaneGeometry(HALLE.halbX * 2, HALLE.halbZ * 2), bodenMat);
boden.rotation.x = -Math.PI / 2;
boden.receiveShadow = true;
szene.add(boden); weltTeile.push(boden);

// Decke mit einem Loch in der Mitte – dort fällt Licht herein
const deckeMat = new THREE.MeshStandardMaterial({ color: 0x0d1018, roughness: 1 });
function deckenStueck(breite, tiefe, x, z) {
  const d = new THREE.Mesh(new THREE.PlaneGeometry(breite, tiefe), deckeMat);
  d.rotation.x = Math.PI / 2;
  d.position.set(x, HALLE.hoehe, z);
  szene.add(d); weltTeile.push(d);
}
deckenStueck(38, 6,  0, -12);
deckenStueck(38, 18, 0,  6);
deckenStueck(16, 6, -11, -6);
deckenStueck(16, 6,  11, -6);

function wand(breite, x, z, drehung) {
  const w = new THREE.Mesh(new THREE.PlaneGeometry(breite, HALLE.hoehe), wandMat);
  w.position.set(x, HALLE.hoehe / 2, z);
  w.rotation.y = drehung;
  w.receiveShadow = true;
  szene.add(w); weltTeile.push(w);
  return w;
}
wand(HALLE.halbX * 2, 0, -HALLE.halbZ, 0);
wand(HALLE.halbX * 2, 0,  HALLE.halbZ, Math.PI);
wand(HALLE.halbZ * 2,  HALLE.halbX, 0, -Math.PI / 2);
wand(HALLE.halbZ * 2, -HALLE.halbX, 0,  Math.PI / 2);

// Runenband an der Rückwand – leuchtet von selbst (emissive)
const runenBand = new THREE.Mesh(
  new THREE.PlaneGeometry(17, 2.1),
  new THREE.MeshBasicMaterial({ map: runenTextur(), transparent: true, opacity: .38, blending: THREE.AdditiveBlending })
);
runenBand.position.set(0, 5.4, -HALLE.halbZ + 0.06);
szene.add(runenBand);
const bandLicht = new THREE.PointLight(0x52d6c4, 0.5, 14, 2);
bandLicht.position.set(0, 5.2, -HALLE.halbZ + 1.5);
szene.add(bandLicht);

// Banner an den Wänden. Das Bild hat einen durchsichtigen Rand –
// alphaTest wirft alle fast durchsichtigen Bildpunkte weg, dadurch
// sieht man die ausgefransten Kanten sauber.
const bannerMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.banner, 1, 1, true),
  transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: .95
});
function banner(x, y, z, drehung) {
  const b = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.4), bannerMat);
  b.position.set(x, y, z);
  b.rotation.y = drehung;
  szene.add(b);
}
banner(-11, 4.9, -HALLE.halbZ + 0.12, 0);
banner( 11, 4.9, -HALLE.halbZ + 0.12, 0);
banner(-HALLE.halbX + 0.12, 4.9,  2, Math.PI / 2);
banner(-HALLE.halbX + 0.12, 4.9, -9, Math.PI / 2);
banner( HALLE.halbX - 0.12, 4.9,  2, -Math.PI / 2);
banner( HALLE.halbX - 0.12, 4.9, -9, -Math.PI / 2);

// Das Ordenszeichen über dem Runenband
const wappen = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6),
  new THREE.MeshStandardMaterial({
    map: karte(BILDER.emblem, 1, 1, true),
    transparent: true, alphaTest: 0.3, roughness: .6, metalness: .35
  }));
wappen.position.set(0, 7.3, -HALLE.halbZ + 0.1);
szene.add(wappen);
const wappenLicht = new THREE.PointLight(0xffc978, 0.7, 9, 2);
wappenLicht.position.set(0, 7.0, -HALLE.halbZ + 2);
szene.add(wappenLicht);

// Säulen links und rechts
for (let i = 0; i < 4; i++) {
  for (const seite of [-1, 1]) {
    const x = seite * 13.5, z = 8 - i * 7.5;
    const schaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, HALLE.hoehe - 1, 12), saeuleMat);
    schaft.position.set(x, (HALLE.hoehe - 1) / 2, z);
    const kopf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 2.2), saeuleMat);
    kopf.position.set(x, HALLE.hoehe - 1.2, z);
    const fuss = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 2.2), saeuleMat);
    fuss.position.set(x, 0.25, z);
    [schaft, kopf, fuss].forEach(t => { t.castShadow = true; t.receiveShadow = true; });
    szene.add(schaft, kopf, fuss);
    weltTeile.push(schaft, kopf, fuss);
    saeulen.push({ x, z, r: 1.15 });
  }
}

// Podest, auf dem die Ziele stehen
const podest = new THREE.Mesh(new THREE.BoxGeometry(34, 0.5, 10), steinMat);
podest.position.set(0, 0.25, -10.5);
podest.castShadow = true; podest.receiveShadow = true;
szene.add(podest); weltTeile.push(podest);
const stufe = new THREE.Mesh(new THREE.BoxGeometry(34, 0.25, 0.8), steinMat);
stufe.position.set(0, 0.125, -5.3);
stufe.receiveShadow = true;
szene.add(stufe); weltTeile.push(stufe);

// Die Schießlinie: eine niedrige Mauer, hinter der du bleiben musst
const SCHIESSLINIE = -4.4;
const mauer = new THREE.Mesh(new THREE.BoxGeometry(30, 0.85, 0.45), steinMat);
mauer.position.set(0, 0.425, -5);
mauer.castShadow = true; mauer.receiveShadow = true;
szene.add(mauer); weltTeile.push(mauer);
for (let i = -3; i <= 3; i++) {
  const pfosten = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.05, 0.6), steinMat);
  pfosten.position.set(i * 5, 0.525, -5);
  pfosten.castShadow = true; pfosten.receiveShadow = true;
  szene.add(pfosten); weltTeile.push(pfosten);
}

// Entfernungsbänder auf dem Podest
const bandMat = new THREE.MeshBasicMaterial({ color: 0x52d6c4, transparent: true, opacity: .18 });
[-7.5, -10.5, -13.5].forEach(z => {
  const b = new THREE.Mesh(new THREE.PlaneGeometry(30, 0.1), bandMat);
  b.rotation.x = -Math.PI / 2; b.position.set(0, 0.51, z);
  szene.add(b);
});

// Schutt am Rand – bricht die geraden Linien auf
const schuttMat = steinMat;
for (let i = 0; i < 22; i++) {
  const g = 0.25 + Math.random() * 0.55;
  const b = new THREE.Mesh(new THREE.BoxGeometry(g, g * 0.7, g * 0.9), schuttMat);
  const seite = Math.random() < 0.5 ? -1 : 1;
  b.position.set(seite * (15.5 + Math.random() * 3), g * 0.35, -14 + Math.random() * 28);
  b.rotation.set(Math.random(), Math.random() * 6.28, Math.random() * 0.5);
  b.castShadow = true; b.receiveShadow = true;
  szene.add(b); weltTeile.push(b);
}

/* ---------- Licht ------------------------------------------------- */
szene.add(new THREE.AmbientLight(0x2a3048, 0.30));
szene.add(new THREE.HemisphereLight(0x6a5ab8, 0x0e1118, 0.28));

/* Das Hauptlicht fällt schräg durch das Loch in der Decke.
   Nur DIESES Licht wirft Schatten – Schatten kosten Rechenzeit, also
   gibt man sie in einem Spiel immer nur der wichtigsten Lichtquelle. */
const himmelslicht = new THREE.DirectionalLight(0xaebfee, 0.72);
himmelslicht.position.set(6, 17, 2);
himmelslicht.target.position.set(0, 0, -8);
himmelslicht.castShadow = true;
himmelslicht.shadow.mapSize.set(2048, 2048);
himmelslicht.shadow.camera.left = -24;
himmelslicht.shadow.camera.right = 24;
himmelslicht.shadow.camera.top = 24;
himmelslicht.shadow.camera.bottom = -24;
himmelslicht.shadow.camera.near = 1;
himmelslicht.shadow.camera.far = 55;
himmelslicht.shadow.bias = -0.0008;
himmelslicht.shadow.normalBias = 0.03;
himmelslicht.shadow.camera.layers.enable(2);
himmelslicht.shadow.camera.layers.enable(3);
szene.add(himmelslicht, himmelslicht.target);

// Der sichtbare Lichtstrahl: ein offener Trichter mit Verlauf, additiv gemischt
function strahlCanvas() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 128;
  const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0,   'rgba(200,220,255,0.42)');
  v.addColorStop(0.55,'rgba(190,210,255,0.14)');
  v.addColorStop(1,   'rgba(180,200,255,0)');
  g.fillStyle = v; g.fillRect(0, 0, 8, 128);
  return new THREE.CanvasTexture(c);
}
const lichtschacht = new THREE.Mesh(
  new THREE.CylinderGeometry(3.0, 4.9, HALLE.hoehe - 0.2, 12, 1, true),
  new THREE.MeshBasicMaterial({
    map: strahlCanvas(), transparent: true, opacity: .2,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  })
);
lichtschacht.position.set(0, (HALLE.hoehe - 0.2) / 2, -6);
lichtschacht.rotation.y = Math.PI / 4;
szene.add(lichtschacht);

// Der helle Fleck, wo der Strahl auf den Boden trifft
const lichtfleck = new THREE.Mesh(new THREE.PlaneGeometry(13, 13),
  new THREE.MeshBasicMaterial({ map: GLUT, color: 0xc3d4ff, transparent: true, opacity: .26,
    blending: THREE.AdditiveBlending, depthWrite: false }));
lichtfleck.rotation.x = -Math.PI / 2;
lichtfleck.position.set(0, 0.52, -6.5);
szene.add(lichtfleck);

const fackeln = [];
[[-13.5, 6], [13.5, 6], [-13.5, -8], [13.5, -8]].forEach(([x, z]) => {
  const schale = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a3020, roughness: .7, metalness: .5 }));
  schale.position.set(x, 2.6, z);
  const flamme = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.85, 7),
    new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  flamme.position.set(x, 3.25, z);
  const licht = new THREE.PointLight(0xf0a64b, 1.7, 20, 2);
  licht.position.set(x, 3.4, z);
  const glanz = schimmer(0xffb356, 2.4);
  glanz.position.set(x, 3.3, z);
  schale.castShadow = true;
  szene.add(schale, flamme, licht, glanz);
  weltTeile.push(schale);
  fackeln.push({ flamme, licht, glanz, phase: Math.random() * 10 });
});

/* ---------- Staub in der Luft --------------------------------------
   Tausend winzige Punkte, die langsam treiben. Kostet fast nichts und
   macht aus einem leeren Raum sofort einen Raum mit Luft darin.
------------------------------------------------------------------- */
const STAUB = 600;
const staubOrte = new Float32Array(STAUB * 3);
const staubDrift = new Float32Array(STAUB * 3);
for (let i = 0; i < STAUB; i++) {
  staubOrte[i * 3]     = (Math.random() - 0.5) * 34;
  staubOrte[i * 3 + 1] = Math.random() * 7 + 0.2;
  staubOrte[i * 3 + 2] = (Math.random() - 0.5) * 28;
  staubDrift[i * 3]     = (Math.random() - 0.5) * 0.22;
  staubDrift[i * 3 + 1] = (Math.random() - 0.3) * 0.16;
  staubDrift[i * 3 + 2] = (Math.random() - 0.5) * 0.22;
}
const staubGeo = new THREE.BufferGeometry();
staubGeo.setAttribute('position', new THREE.BufferAttribute(staubOrte, 3));
const staub = new THREE.Points(staubGeo, new THREE.PointsMaterial({
  size: 0.05, map: GLUT, color: 0xc8d6ff, transparent: true, opacity: .32,
  depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
}));
staub.frustumCulled = false;
szene.add(staub);

function staubAktualisieren(dt) {
  const p = staubGeo.attributes.position.array;
  for (let i = 0; i < STAUB; i++) {
    p[i * 3]     += staubDrift[i * 3] * dt;
    p[i * 3 + 1] += staubDrift[i * 3 + 1] * dt;
    p[i * 3 + 2] += staubDrift[i * 3 + 2] * dt;
    if (p[i * 3 + 1] < 0.1 || p[i * 3 + 1] > 7.5) staubDrift[i * 3 + 1] *= -1;
    if (Math.abs(p[i * 3]) > 17)     staubDrift[i * 3] *= -1;
    if (Math.abs(p[i * 3 + 2]) > 14) staubDrift[i * 3 + 2] *= -1;
  }
  staubGeo.attributes.position.needsUpdate = true;
}


/* ---------- 2b. ZWEITE KARTE: DIE LAGERHALLE ----------------------
   Ab hier wird eine zweite Welt gebaut. Beide stehen gleichzeitig in
   der Szene; beim Kartenwechsel wird die eine unsichtbar geschaltet und
   die Liste der Teile ausgetauscht, gegen die die Schüsse rechnen.
------------------------------------------------------------------- */
const halleHindernisse = [
  { x: 0, z: -10.5, hx: 17,  hz: 5,     oben: 0.50 },   // Podest
  { x: 0, z: -5.3,  hx: 17,  hz: 0.4,   oben: 0.25 },   // Stufe
  { x: 0, z: -5.0,  hx: 15,  hz: 0.225, oben: 0.85 }    // Schießmauer
];
const halleObjekte = szene.children.slice();   // alles, was bis hier gebaut wurde
const halleWelt = weltTeile.slice();
const halleSaeulen = saeulen.slice();

const lagerWelt = [];
const lagerSaeulen = [];
const lagerHindernisse = [];
const LAGER = { halbX: 38, halbZ: 28, hoehe: 14 };

const lagerBodenMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.beton, 10, 8, true),
  normalMap: karte(BILDER.betonN, 10, 8, false),
  roughness: .86, metalness: 0
});
const lagerWandMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.wellblech, 18, 4, true),
  normalMap: karte(BILDER.wellblechN, 18, 4, false),
  roughness: .7, metalness: .35, envMap: UMGEBUNG, envMapIntensity: .3
});
const kisteMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.kiste, 1, 1, true),
  normalMap: karte(BILDER.kisteN, 1, 1, false),
  roughness: .84, metalness: 0
});
const containerMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.container, 1, 1, true),
  normalMap: karte(BILDER.containerN, 1, 1, false),
  roughness: .66, metalness: .45,
  envMap: UMGEBUNG, envMapIntensity: .35
});
const regalMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.regal, 1, 1, true),
  normalMap: karte(BILDER.regalN, 1, 1, false),
  roughness: .6, metalness: .35, envMap: UMGEBUNG, envMapIntensity: .3
});
const binderMat = new THREE.MeshStandardMaterial({
  color: 0x6b7079, roughness: .55, metalness: .65, envMap: UMGEBUNG, envMapIntensity: .45
});

// --- Boden, Wände, Dach ---
const lagerBoden = new THREE.Mesh(new THREE.PlaneGeometry(LAGER.halbX * 2, LAGER.halbZ * 2), lagerBodenMat);
lagerBoden.rotation.x = -Math.PI / 2;
lagerBoden.receiveShadow = true;
szene.add(lagerBoden); lagerWelt.push(lagerBoden);

function lagerWand(breite, x, z, drehung) {
  const w = new THREE.Mesh(new THREE.PlaneGeometry(breite, LAGER.hoehe), lagerWandMat);
  w.position.set(x, LAGER.hoehe / 2, z);
  w.rotation.y = drehung;
  w.receiveShadow = true;
  szene.add(w); lagerWelt.push(w);
}
lagerWand(LAGER.halbX * 2, 0, -LAGER.halbZ, 0);
lagerWand(LAGER.halbX * 2, 0,  LAGER.halbZ, Math.PI);
lagerWand(LAGER.halbZ * 2,  LAGER.halbX, 0, -Math.PI / 2);
lagerWand(LAGER.halbZ * 2, -LAGER.halbX, 0,  Math.PI / 2);

const lagerDecke = new THREE.Mesh(new THREE.PlaneGeometry(LAGER.halbX * 2, LAGER.halbZ * 2),
  new THREE.MeshStandardMaterial({ color: 0x9aa0ab, roughness: .9 }));
lagerDecke.rotation.x = Math.PI / 2;
lagerDecke.position.y = LAGER.hoehe;
szene.add(lagerDecke); lagerWelt.push(lagerDecke);

for (let i = -5; i <= 5; i++) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(LAGER.halbX * 2, 0.5, 0.34), binderMat);
  b.position.set(0, LAGER.hoehe - 0.55, i * 5.2);
  szene.add(b); lagerWelt.push(b);
  const s = new THREE.Mesh(new THREE.BoxGeometry(LAGER.halbX * 2, 0.16, 0.16), binderMat);
  s.position.set(0, LAGER.hoehe - 1.7, i * 5.2);
  szene.add(s);
  for (let x = -3; x <= 3; x++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 0.2), binderMat);
    st.position.set(x * 11, LAGER.hoehe - 1.15, i * 5.2);
    szene.add(st);
  }
}

// Lichtbänder im Dach
const lichtbandMat = new THREE.MeshBasicMaterial({ color: 0xf2efe6 });
/* Die Leuchten sind schmale Bänder direkt in der Decke. Als große Platten
   sahen sie aus wie Papierbögen, die unter dem Dach schweben. */
for (let i = -2; i <= 2; i++) {
  for (let j = -2; j <= 2; j++) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 0.55), lichtbandMat);
    l.rotation.x = Math.PI / 2;
    l.position.set(i * 15, LAGER.hoehe - 0.04, j * 11);
    szene.add(l);
    if (Math.abs(i) < 2 && Math.abs(j) < 2) {
      const p = new THREE.PointLight(0xfff5e6, 0.45, 30, 2);
      p.position.set(i * 15, LAGER.hoehe - 2.5, j * 11);
      szene.add(p);
    }
  }
}

const lagerHimmel = new THREE.HemisphereLight(0xe2eaf8, 0x9a9488, 0.80);
szene.add(lagerHimmel);
const lagerUmgebung = new THREE.AmbientLight(0xc3cad8, 0.30);
szene.add(lagerUmgebung);
const lagerSonne = new THREE.DirectionalLight(0xfff3e0, 0.80);
lagerSonne.position.set(16, 34, 14);
lagerSonne.target.position.set(0, 0, -6);
lagerSonne.castShadow = true;
lagerSonne.shadow.mapSize.set(2048, 2048);
lagerSonne.shadow.camera.left = -44; lagerSonne.shadow.camera.right = 44;
lagerSonne.shadow.camera.top = 44;   lagerSonne.shadow.camera.bottom = -44;
lagerSonne.shadow.camera.near = 1;   lagerSonne.shadow.camera.far = 95;
lagerSonne.shadow.bias = -0.0009; lagerSonne.shadow.normalBias = 0.04;
lagerSonne.shadow.camera.layers.enable(2);
lagerSonne.shadow.camera.layers.enable(3);
szene.add(lagerSonne, lagerSonne.target);

/* ---- Kisten, Stapel und Regalgassen ---- */
const LAGER_SOCKEL = [];
const LAGER_DECKUNG = [];
/* Die Kistentextur ist ein ganzes Kistenbrett mit Rahmen – die darf man
   nicht kacheln, sonst sieht man das Muster doppelt. Deshalb rechnen wir
   den uv-Faktor so, dass auf jede Seitenfläche genau EIN Bild passt. */
const kistenGeo = [
  rundKasten(1.15, 1.00, 1.15, 0.045, 1 / 1.15, 2),
  rundKasten(1.45, 1.25, 1.45, 0.05,  1 / 1.45, 2),
  rundKasten(0.95, 0.80, 0.95, 0.04,  1 / 0.95, 2),
  rundKasten(2.20, 2.00, 2.20, 0.06,  1 / 2.20, 2)
];

function stapel(x, z, hoch, art, gr) {
  let y = 0;
  const geo = kistenGeo[gr];
  const b = [1.15, 1.45, 0.95, 2.20][gr];
  const h = [1.00, 1.25, 0.80, 2.00][gr];
  for (let i = 0; i < hoch; i++) {
    const m = new THREE.Mesh(geo, art ? containerMat : kisteMat);
    m.position.set(x + (Math.random() - 0.5) * 0.14, y + h / 2, z + (Math.random() - 0.5) * 0.14);
    m.rotation.y = (Math.random() - 0.5) * 0.22;
    m.castShadow = i < 2; m.receiveShadow = true;
    szene.add(m); lagerWelt.push(m);
    y += h;
  }
  lagerHindernisse.push({ x: x, z: z, hx: b * 0.55, hz: b * 0.55, oben: y });
  if (hoch >= 2) {          // eine niedrige Kiste als Trittstufe daneben
    const sx = x + b * 0.98, sz = z + b * 0.5;
    const st = new THREE.Mesh(kistenGeo[2], kisteMat);
    st.position.set(sx, 0.40, sz);
    st.rotation.y = Math.random() * 0.4;
    st.castShadow = true; st.receiveShadow = true;
    szene.add(st); lagerWelt.push(st);
    lagerHindernisse.push({ x: sx, z: sz, hx: 0.52, hz: 0.52, oben: 0.80 });
  }
  if (z < -3) {
    LAGER_DECKUNG.push({ x: x, z: z + b * 1.0 }, { x: x + b * 1.3, z: z }, { x: x - b * 1.3, z: z });
    if (y > 1.4 && y < 4.2) LAGER_SOCKEL.push({ x: x, y: y + 0.8, z: z });
  }
  return y;
}

// Vier lange Regalreihen bilden Gassen zum Durchlaufen
function regalreihe(x, zVon, zBis) {
  const laenge = zBis - zVon;
  const mitte = (zVon + zBis) / 2;
  for (let i = 0; i <= Math.round(laenge / 3); i++) {
    const z = zVon + i * 3;
    [-1, 1].forEach(seite => {
      const p = new THREE.Mesh(rundKasten(0.22, 7.2, 0.22, 0.045, 1.0, 2), regalMat);
      p.position.set(x + seite * 0.7, 3.6, z);
      p.castShadow = true;
      szene.add(p); lagerWelt.push(p);
    });
  }
  for (let h = 0; h < 3; h++) {
    const b = new THREE.Mesh(rundKasten(1.8, 0.2, laenge, 0.05, 0.9, 2), regalMat);
    b.position.set(x, 1.9 + h * 2.2, mitte);
    b.castShadow = true; b.receiveShadow = true;
    szene.add(b); lagerWelt.push(b);
    for (let i = 0; i < Math.round(laenge / 2.6); i++) {
      const k = new THREE.Mesh(kistenGeo[2], Math.random() < 0.45 ? containerMat : kisteMat);
      k.position.set(x + (Math.random() - 0.5) * 0.4, 1.9 + h * 2.2 + 0.49, zVon + 1.2 + i * 2.6);
      k.rotation.y = (Math.random() - 0.5) * 0.3;
      k.receiveShadow = true;
      szene.add(k); lagerWelt.push(k);
    }
  }
  lagerHindernisse.push({ x: x, z: mitte, hx: 1.0, hz: laenge / 2 + 0.2, oben: 99 });
  for (let z = zVon + 2; z < zBis; z += 5) {
    LAGER_DECKUNG.push({ x: x + 2.0, z: z }, { x: x - 2.0, z: z });
  }
  LAGER_SOCKEL.push({ x: x, y: 4.6, z: zVon + laenge * 0.3 }, { x: x, y: 2.4, z: zVon + laenge * 0.7 });
}
regalreihe(-27, -25, -5);
regalreihe(-13, -25, -5);
regalreihe( 13, -25, -5);
regalreihe( 27, -25, -5);

// Freistehende Stapel in den Gassen und im vorderen Bereich
[[-20, -22, 3, 0, 1], [-20, -10, 2, 1, 0], [-6, -20, 3, 1, 1], [-6, -8, 2, 0, 0],
 [6, -20, 3, 1, 1],   [6, -8, 2, 0, 0],    [20, -22, 3, 0, 1], [20, -10, 2, 1, 0],
 [-34, -18, 2, 1, 3], [34, -18, 2, 1, 3],  [-34, -6, 3, 0, 0], [34, -6, 3, 0, 0],
 [-20, 4, 2, 0, 1],   [20, 4, 2, 0, 1],    [-30, 14, 2, 1, 3], [30, 14, 2, 1, 3],
 [-8, 16, 1, 0, 1],   [8, 16, 1, 0, 1],    [0, 22, 2, 1, 3],
 [-24, 24, 2, 0, 0],  [24, 24, 2, 0, 0]
].forEach(([x, z, hoch, art, gr]) => stapel(x, z, hoch, art, gr));

// Gelbe Fahrspuren
const spurMat = new THREE.MeshBasicMaterial({ color: 0xdfbb3a, transparent: true, opacity: .5 });
[-20, 0, 20].forEach(x => {
  const l = new THREE.Mesh(new THREE.PlaneGeometry(0.16, LAGER.halbZ * 2 - 6), spurMat);
  l.rotation.x = -Math.PI / 2; l.position.set(x, 0.02, 0);
  szene.add(l);
});
[-15, 0].forEach(z => {
  const l = new THREE.Mesh(new THREE.PlaneGeometry(LAGER.halbX * 2 - 8, 0.16), spurMat);
  l.rotation.x = -Math.PI / 2; l.position.set(0, 0.02, z);
  szene.add(l);
});

// Niedrige Containerreihe als Schießlinie
for (let i = -7; i <= 7; i++) {
  const m = new THREE.Mesh(rundKasten(2.2, 1.0, 1.0, 0.05, 0.62, 2), containerMat);
  m.position.set(i * 5.0, 0.5, -2.0);
  m.castShadow = true; m.receiveShadow = true;
  szene.add(m); lagerWelt.push(m);
}
lagerHindernisse.push({ x: 0, z: -2.0, hx: 38, hz: 0.6, oben: 1.0 });

while (LAGER_SOCKEL.length > 14) LAGER_SOCKEL.splice(Math.floor(Math.random() * LAGER_SOCKEL.length), 1);

const lagerObjekte = szene.children.filter(o => halleObjekte.indexOf(o) === -1);

/* ---------- 3. SPIELER: Bewegung und Maussteuerung ---------------- */
const tasten = {};
addEventListener('keydown', e => {
  tasten[e.code] = true;
  if (modus === 'duell') {
    if (e.code.indexOf('Arrow') === 0 || e.code === 'Space' || e.code === 'Enter') e.preventDefault();
    if (e.code === 'Escape' && laeuft) { laeuft = false; menueSichtbar(true); startKnopf.textContent = 'Weiter kämpfen'; }
    if (laeuft && !e.repeat) {
      [duellant1, duellant2].forEach(d => {
        if (!d || d.tot) return;
        if (e.code === d.tasten.rauch && d.rauchSperre <= 0) {
          d.rauchSperre = 0.8; rauchbombeWerfen(d.kamera);
        }
        if (e.code === d.tasten.atom && d.atomSperre <= 0 && !ATOM.aktiv) {
          d.atomSperre = ATOM_SPERRE; atomWerfen(d, d.kamera);
        }
        if (e.code === d.tasten.messer && d.messer > 0 && d.messerSperre <= 0) {
          d.messer--; d.messerSperre = 0.35; messerWerfen(d.kamera);
        }
        if (e.code === d.tasten.laden && d.nachladen <= 0 && d.magazin < STELL.magazin) {
          d.nachladen = STELL.nachladeZeit; klangNachladen();
        }
      });
    }
    return;
  }
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyR') nachladenStarten();
  if (e.code === 'KeyE' && !e.repeat) messerWerfen();
  if (e.code === 'KeyQ' && !e.repeat) rauchbombeNutzen();
  if (e.code === 'KeyB' && !e.repeat) atomNutzen();
});
addEventListener('keyup', e => { tasten[e.code] = false; });

let gier = 0;        // Drehung nach links/rechts (yaw)
let nicken = 0;      // Blick nach oben/unten (pitch)
let empfindlichkeit = 1.0;
let rueckstossNicken = 0;

const spieler = {
  leben: 100,
  pos: new THREE.Vector3(0, 0, 14),
  yGeschw: 0,
  amBoden: true,
  hoehe: STELL.augenhoehe,
  tempo: 0
};

addEventListener('mousemove', e => {
  if (document.pointerLockElement !== leinwand) return;
  const faktor = 0.0022 * empfindlichkeit * (zielt ? 0.6 : 1);
  if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) tatMaus = true;
  gier   -= e.movementX * faktor;
  nicken -= e.movementY * faktor;
  // Nicht weiter als senkrecht nach oben oder unten schauen
  nicken = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, nicken));
});

function spielerBewegen(dt) {
  // Richtung aus den gedrückten Tasten
  let vor = 0, seit = 0;
  if (tasten['KeyW'] || tasten['ArrowUp'])    vor += 1;
  if (tasten['KeyS'] || tasten['ArrowDown'])  vor -= 1;
  if (tasten['KeyD'] || tasten['ArrowRight']) seit += 1;
  if (tasten['KeyA'] || tasten['ArrowLeft'])  seit -= 1;

  if (VR.aktiv) { vor += VR.stick.vor; seit += VR.stick.seit; }   // VR: linker Stick, stufenlos
  const laenge = Math.hypot(vor, seit);
  if (laenge > 1) { vor /= laenge; seit /= laenge; }   // schräg laufen ist sonst schneller

  const hockt = !VR.aktiv && (tasten['ControlLeft'] || tasten['ControlRight'] || tasten['KeyC']);   // VR: man duckt sich echt
  const sprintet = (tasten['ShiftLeft'] || tasten['ShiftRight']) && !hockt && !zielt && vor > 0;
  let tempo = sprintet ? STELL.sprintTempo : STELL.laufTempo;
  if (hockt) tempo *= 0.45;
  if (zielt) tempo *= 0.55;

  // Die Laufrichtung hängt davon ab, wohin du schaust
  const laufGier = VR.aktiv ? VR.blickGier() : gier;   // VR: man läuft dorthin, wohin der Kopf schaut
  const sin = Math.sin(laufGier), cos = Math.cos(laufGier);
  const dx = (seit * cos - vor * sin) * tempo;
  const dz = (seit * sin + vor * cos) * -1 * tempo;

  const neuX = spieler.pos.x + dx * dt + (VR.aktiv ? VR.koerperSchritt.x : 0);   // VR: echte Schritte im Zimmer
  const neuZ = spieler.pos.z + dz * dt + (VR.aktiv ? VR.koerperSchritt.z : 0);
  spieler.tempo = Math.hypot(dx, dz);

  // Kollision: erst an den Wänden abschneiden, dann die Säulen prüfen
  const rand = 0.4;
  let px = Math.max(-GRENZE.halbX + rand, Math.min(GRENZE.halbX - rand, neuX));
  let pz = Math.max(-GRENZE.halbZ + rand, Math.min(GRENZE.halbZ - rand, neuZ));
  for (const s of saeulen) {
    const ax = px - s.x, az = pz - s.z;
    const abstand = Math.hypot(ax, az);
    const mindest = s.r + 0.4;
    if (abstand < mindest && abstand > 0.0001) {
      px = s.x + (ax / abstand) * mindest;   // sanft aus der Säule herausschieben
      pz = s.z + (az / abstand) * mindest;
    }
  }
  const g = kastenAusweichen(px, pz, 0.45, spieler.pos.y, 1.05);
  spieler.pos.x = g.x; spieler.pos.z = g.z;

  // Springen und Fallen
  if (tasten['Space'] && spieler.amBoden) {
    spieler.yGeschw = STELL.sprungKraft;
    spieler.amBoden = false;
    tatSprung = true;
  }
  spieler.yGeschw -= STELL.schwerkraft * dt;
  spieler.pos.y += spieler.yGeschw * dt;
  const boden = bodenUnter(spieler.pos.x, spieler.pos.z, spieler.pos.y + 1.05);
  if (spieler.pos.y <= boden) { spieler.pos.y = boden; spieler.yGeschw = 0; spieler.amBoden = true; }

  // Augenhöhe weich zwischen Stehen und Hocken bewegen
  if (VR.aktiv) {
    spieler.hoehe = VR.kopfHoehe();   // VR: die echte Kopfhöhe
    VR.rigSetzen();
    return;
  }
  const ziel = hockt ? STELL.hockhoehe : STELL.augenhoehe;
  spieler.hoehe += (ziel - spieler.hoehe) * Math.min(1, dt * 12);

  // Schrittwackeln – nur am Boden und nur beim Laufen
  laufZeit += dt * spieler.tempo;
  const wackeln = spieler.amBoden ? Math.sin(laufZeit * 2.4) * 0.035 * Math.min(1, spieler.tempo / 5) : 0;

  kamera.position.set(spieler.pos.x, spieler.pos.y + spieler.hoehe + wackeln, spieler.pos.z);
  const w = ruettel * ruettel * 0.09;
  kamera.rotation.y = gier + rueckstossGier + (Math.random() - 0.5) * w;
  kamera.rotation.x = nicken + rueckstossNicken + (Math.random() - 0.5) * w;
  kamera.rotation.z = (Math.random() - 0.5) * w * 0.6;
}
let laufZeit = 0;
let offeneKarte = false;   // im Duell darf man den ganzen Raum betreten

/* Kisten und Regale sind keine Säulen, sondern Kästen. Wer in so einen
   Kasten hineinläuft, wird auf der Seite herausgeschoben, auf der er am
   wenigsten drinsteckt – so rutscht man an Kanten entlang statt zu kleben. */
const hindernisse = [];
const _schub = { x: 0, z: 0 };

/* Jeder Kasten weiß jetzt, wie hoch seine Oberkante liegt. Daraus folgen
   zwei Dinge: Man wird nur aufgehalten, wenn der Kasten HÖHER ist als die
   Stufe, die man von selbst hochsteigt – und man kann oben draufstehen. */
function kastenAusweichen(px, pz, radius, fuss, stufe) {
  fuss = fuss || 0;
  stufe = stufe === undefined ? 0.55 : stufe;
  for (const b of hindernisse) {
    if (b.oben !== undefined && b.oben <= fuss + stufe) continue;   // da steigt man rauf
    const dx = px - b.x, dz = pz - b.z;
    const ueberX = b.hx + radius - Math.abs(dx);
    const ueberZ = b.hz + radius - Math.abs(dz);
    if (ueberX > 0 && ueberZ > 0) {
      if (ueberX < ueberZ) px = b.x + (dx < 0 ? -1 : 1) * (b.hx + radius);
      else                 pz = b.z + (dz < 0 ? -1 : 1) * (b.hz + radius);
    }
  }
  _schub.x = px; _schub.z = pz;
  return _schub;
}

/* Wie hoch ist der Boden an dieser Stelle? Null, oder die Oberkante der
   höchsten Kiste, auf die man von seiner jetzigen Höhe aus kommt. */
function bodenUnter(x, z, maxY) {
  let h = 0;
  for (const b of hindernisse) {
    if (b.oben === undefined || b.oben > maxY) continue;
    if (Math.abs(x - b.x) < b.hx && Math.abs(z - b.z) < b.hz && b.oben > h) h = b.oben;
  }
  return h;
}

/* ---------- 4. DIE WAFFE ------------------------------------------
   Die Armbrust hängt an der Kamera. Was an der Kamera hängt, bewegt
   sich immer mit – deshalb bleibt sie beim Umsehen im Bild.
------------------------------------------------------------------- */
const waffe = new THREE.Group();

const holz = new THREE.MeshStandardMaterial({
  map: karte(BILDER.holz, 1, 1, true),
  normalMap: karte(BILDER.holzN, 1, 1, false),
  color: 0x9c8e86,          // dämpft das kräftige Orange der Textur etwas
  roughness: .58, metalness: 0
});
const metall = new THREE.MeshStandardMaterial({
  map: karte(BILDER.blech, 1, 1, true),
  normalMap: karte(BILDER.blechN, 1, 1, false),
  envMap: UMGEBUNG, envMapIntensity: .7,
  roughness: .44, metalness: .88
});
const stahl = new THREE.MeshStandardMaterial({
  color: 0x39404d, roughness: .30, metalness: .95,
  envMap: UMGEBUNG, envMapIntensity: .85
});
const bakelit = new THREE.MeshStandardMaterial({
  map: karte(BILDER.polymer, 1, 1, true),
  normalMap: karte(BILDER.polymerN, 1, 1, false),
  color: 0x8a6a58, roughness: .62, metalness: .05,
  envMap: UMGEBUNG, envMapIntensity: .25
});
const glut    = new THREE.MeshBasicMaterial({ color: 0x52d6c4 });

/* Das Sturmgewehr, Stück für Stück aus Kästen gebaut – die Maße sind von
   der Bauzeichnung abgenommen. z zeigt nach vorn (negativ = Richtung Lauf),
   y nach oben, x zur Seite. Die Mündung sitzt bei z = -0.72, das Ende des
   Schafts bei z = +0.40. */
function teil(geo, mat, x, y, z, drehX) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (drehX) m.rotation.x = drehX;
  waffe.add(m);
  return m;
}
// Alle Teile der Waffe bekommen runde Kanten
const RK = (b, h, t, r) => rundKasten(b, h, t, r === undefined ? 0.015 : r, 4.5, 2);
const LAUF_Y = 0.035;   // Höhe der Laufachse

// --- vorne: Mündung, Korn, Gasblock ---
teil(RK(0.044, 0.044, 0.075), stahl, 0, LAUF_Y, -0.690);        // Mündungsbremse
teil(RK(0.026, 0.026, 0.30),  stahl, 0, LAUF_Y, -0.500);        // Lauf
teil(RK(0.030, 0.088, 0.038), stahl, 0, 0.072,  -0.645);        // Kornträger
teil(RK(0.014, 0.030, 0.014), stahl, 0, 0.108,  -0.645);        // Korn
teil(RK(0.040, 0.082, 0.058), stahl, 0, 0.060,  -0.558);        // Gasblock

// --- Handschutz: unten Holz, oben Holz über dem Gasrohr ---
teil(RK(0.042, 0.042, 0.20),  stahl, 0, 0.076,  -0.435);        // Gasrohr
teil(RK(0.052, 0.048, 0.185), holz,  0, 0.082,  -0.435);        // oberer Handschutz
teil(RK(0.074, 0.072, 0.195), holz,  0, 0.004,  -0.432);        // unterer Handschutz

// --- Gehäuse ---
teil(RK(0.084, 0.108, 0.315), metall, 0, 0,      -0.183);       // Gehäuse
teil(RK(0.080, 0.040, 0.275), metall, 0, 0.072,  -0.196);       // Staubdeckel
teil(RK(0.034, 0.032, 0.055), stahl,  0, 0.080,  -0.330);       // Kimme
teil(RK(0.030, 0.024, 0.060), stahl,  0.050, 0.046, -0.070);    // Ladehebel
teil(RK(0.014, 0.085, 0.032), stahl,  0.048, 0.020, -0.120);    // Sicherungshebel

// --- Magazin: drei Kästen, jeder stärker geneigt, ergibt die Krümmung ---
teil(RK(0.052, 0.095, 0.098), metall, 0, -0.082, -0.198, 0.16);
teil(RK(0.050, 0.095, 0.092), metall, 0, -0.168, -0.228, 0.42);
teil(RK(0.048, 0.080, 0.086), metall, 0, -0.245, -0.283, 0.70);

// --- Abzug und Griff ---
teil(RK(0.030, 0.014, 0.090), metall,  0, -0.078, -0.055);      // Abzugsbügel
teil(RK(0.014, 0.032, 0.016), stahl,   0, -0.062, -0.060);      // Abzug
teil(RK(0.054, 0.155, 0.072), bakelit, 0, -0.118,  0.010, -0.34);// Pistolengriff

// --- Schaft ---
teil(RK(0.058, 0.098, 0.30),  holz,   0, -0.022, 0.200, 0.06);  // Schaft
teil(RK(0.064, 0.124, 0.030), metall, 0, -0.044, 0.392, 0.06);  // Schaftkappe

// --- Kleinteile. Sie fallen einzeln kaum auf, aber zusammen sind sie der
// --- Unterschied zwischen "Kasten" und "Gerät". ---
for (let i = 0; i < 5; i++) {                                       // Nieten
  const z = -0.30 + i * 0.055;
  teil(RK(0.088, 0.012, 0.012), stahl, 0, -0.030, z);
}
teil(RK(0.086, 0.010, 0.010), stahl, 0, 0.040, -0.300);
teil(RK(0.086, 0.010, 0.010), stahl, 0, 0.040, -0.070);
for (let i = 0; i < 3; i++)                                         // Rippen im Staubdeckel
  teil(RK(0.070, 0.010, 0.010), stahl, 0, 0.092, -0.28 + i * 0.09);
for (let i = 0; i < 4; i++)                                         // Rippen im Magazin
  teil(RK(0.054, 0.010, 0.010), stahl, 0, -0.075 - i * 0.045, -0.196 - i * 0.020, 0.30);
teil(RK(0.046, 0.012, 0.012), stahl, 0, 0.055, -0.690);          // Schlitze der Mündungsbremse
teil(RK(0.046, 0.012, 0.012), stahl, 0, 0.015, -0.690);
teil(RK(0.012, 0.055, 0.030), stahl, -0.020, 0.090, -0.645);     // Schutzbacken am Korn
teil(RK(0.012, 0.055, 0.030), stahl,  0.020, 0.090, -0.645);
teil(RK(0.014, 0.014, 0.19), stahl, 0, -0.010, -0.500);          // Putzstock unter dem Lauf
teil(RK(0.010, 0.040, 0.030), stahl, 0, -0.088, -0.098);         // Riemenöse
teil(RK(0.030, 0.014, 0.014), metall, 0, -0.108, -0.010);        // Abzugsbügel hinten

// Eine eingelassene Rune – das Gewehr stammt schließlich aus dieser Halle.
// Sie wechselt die Farbe, während nachgeladen wird.
const kern = teil(RK(0.088, 0.026, 0.026), glut, 0, 0.004, -0.100);

/* Mündungsfeuer: ein Lichtfleck plus eine echte Lampe, beide nur vier
   Hundertstelsekunden lang an. Genau das macht den Unterschied zwischen
   "es knallt" und "es knallt und die Wand wird kurz hell". */
const muendungsfeuer = schimmer(0xffcc7a, 0.42);
muendungsfeuer.name = 'feuer';
muendungsfeuer.position.set(0, LAUF_Y, -0.76);
muendungsfeuer.material.opacity = 0;
waffe.add(muendungsfeuer);
const blitzLicht = new THREE.PointLight(0xffb460, 0, 11, 2);
blitzLicht.name = 'blitz';
blitzLicht.position.set(0, LAUF_Y, -0.84);
waffe.add(blitzLicht);

waffe.scale.setScalar(1.0);
const WAFFE_HUEFTE = new THREE.Vector3(0.19, -0.205, -0.55);

/* Wie weit darf die Waffe nach rechts, ohne aus dem Bild zu rutschen?
   Das hängt davon ab, wie breit das Blickfeld dieses Fensters wirklich ist.
   Bei einem breiten Bildschirm bleibt sie an ihrem gewohnten Platz, bei
   einem schmalen rückt sie nach innen. Genau das hat vorher gefehlt. */
function waffeSeitlich(kam) {
  const halbeBreite = Math.tan(kam.fov * Math.PI / 360) * kam.aspect;
  return Math.min(WAFFE_HUEFTE.x, 0.44 * halbeBreite * Math.abs(WAFFE_HUEFTE.z));
}
const WAFFE_ZIEL   = new THREE.Vector3(0.0, -0.080, -0.44);
waffe.position.copy(WAFFE_HUEFTE);
kamera.add(waffe);

let zielt = false;
let maustasteUnten = false;
let zielGrad = 0;        // 0 = Hüfte, 1 = über Kimme und Korn
let schussIndex = 0;          // der wievielte Schuss in dieser Serie
let seitLetztemSchuss = 9;
let rueckstossGier = 0;
let magazin = STELL.magazin;
let nachladen = 0;          // Restzeit in Sekunden, 0 = fertig
let feuerSperre = 0;
let waffenRuck = 0;         // schiebt die Waffe kurz nach hinten

leinwand.addEventListener('mousedown', e => {
  if (document.pointerLockElement !== leinwand) return;
  if (e.button === 0) { maustasteUnten = true; schiessen(); }
  if (e.button === 2) zielt = true;
});
addEventListener('mouseup', e => {
  if (e.button === 0) maustasteUnten = false;
  if (e.button === 2) zielt = false;
});
addEventListener('contextmenu', e => e.preventDefault());

function nachladenStarten() {
  if (nachladen > 0 || magazin === STELL.magazin || !laeuft) return;
  nachladen = STELL.nachladeZeit;
  tatLaden = true;
  klangNachladen();
}

const strahl = new THREE.Raycaster();
/* Die Strahlen sehen Ebene 0 (die Welt) sowie 2 und 3 (die Körper der
   beiden Duellanten) – aber nicht Ebene 1, auf der versteckte Sachen
   liegen, und nicht 4 und 5, auf denen die Waffen im Bild hängen. */
function strahlEbenen(r) { r.layers.set(0); r.layers.enable(2); r.layers.enable(3); }
strahlEbenen(strahl);
const blickRichtung = new THREE.Vector3();
const schussStart = new THREE.Vector3();

/* Das Sprühmuster. Jeder Schuss in Folge zieht die Waffe ein Stück nach oben
   und zur Seite – aber immer nach demselben Bauplan. Wer das Muster kennt,
   kann dagegenhalten. Genau darum üben gute Spieler an der Wand. */
const SPRUEHMUSTER = [
  [ 0.00, 1.00], [ 0.10, 1.20], [-0.05, 1.30], [ 0.15, 1.15],
  [ 0.35, 0.90], [ 0.55, 0.72], [ 0.45, 0.58], [-0.10, 0.52],
  [-0.50, 0.48], [-0.80, 0.44], [-0.55, 0.40], [ 0.20, 0.38]
];

function aktuelleStreuung() {
  let s = STELL.streuungRuhe + (spieler.tempo / STELL.sprintTempo) * STELL.streuungLauf
        + Math.min(schussIndex, 14) * STELL.streuungSerie;
  if (!spieler.amBoden) s += 0.035;     // in der Luft trifft man kaum etwas
  if (zielt) s *= 0.25;
  return s;
}

function schiessen() {
  if (!laeuft || feuerSperre > 0 || nachladen > 0) return;
  if (magazin <= 0) { klangLeer(); nachladenStarten(); return; }

  magazin--;
  feuerSperre = STELL.feuerPause;
  stat.schuesse++;
  tatSchuss = true;
  klangSchuss();
  VR.ruetteln('rechts', 0.35, 30);

  // Rückstoß nach Sprühmuster: Kamera nach oben und zur Seite, Waffe nach hinten
  const muster = SPRUEHMUSTER[Math.min(schussIndex, SPRUEHMUSTER.length - 1)];
  rueckstossNicken += STELL.rueckstoss * muster[1] * (0.85 + Math.random() * 0.3);
  rueckstossGier  += STELL.rueckstossSeit * muster[0] * (0.8 + Math.random() * 0.4);
  schussIndex++;
  seitLetztemSchuss = 0;
  waffenRuck = 1;

  // Mündungsfeuer an
  muendungsfeuer.material.opacity = 1;
  muendungsfeuer.scale.setScalar(0.34 + Math.random() * 0.16);
  blitzLicht.intensity = 3.2;
  huelseAuswerfen();

  // --- Der eigentliche Schuss: ein Strahl geradeaus, mit Streuung ---
  // VR: der Schuss kommt aus der rechten Hand, nicht aus dem Auge
  if (VR.aktiv) VR.zielStrahl(schussStart, blickRichtung);
  else { kamera.getWorldDirection(blickRichtung); kamera.getWorldPosition(schussStart); }
  const s = aktuelleStreuung() * VR.streuung();
  blickRichtung.x += (Math.random() - 0.5) * s;
  blickRichtung.y += (Math.random() - 0.5) * s;
  blickRichtung.z += (Math.random() - 0.5) * s;
  blickRichtung.normalize();

  strahl.set(schussStart, blickRichtung);

  const kandidaten = zielFlaechen.concat(waechterFlaechen, weltTeile);
  const treffer = strahl.intersectObjects(kandidaten, false);

  const muendung = new THREE.Vector3(0, 0.035, -0.76).applyMatrix4(waffe.matrixWorld);
  if (treffer.length > 0) {
    const t = treffer[0];
    leuchtspur(muendung, t.point);
    const ziel = t.object.userData.ziel;
    const wache = t.object.userData.waechter;
    if (ziel && ziel.aktiv) {
      zielGetroffen(ziel, t.object.userData.zone, t.point);
    } else if (wache && !wache.tot) {
      waechterTreffer(wache, t.object.userData.zone, t.point, 'gewehr');
    } else {
      funken(t.point, t.face ? t.face.normal : new THREE.Vector3(0, 1, 0), 0xbfc6d8);
    }
  } else {
    const weit = schussStart.clone().add(blickRichtung.clone().multiplyScalar(60));
    leuchtspur(muendung, weit);
  }
  hudMunition();
}

/* ---------- 5. DIE ZIELE ------------------------------------------ */
const SOCKEL = [];   // mögliche Standorte, gemischte Entfernungen und Höhen
[
  [-10, -12.5, 1.9], [-5.5, -13.5, 1.5], [0, -14, 2.3], [5.5, -13.5, 1.5], [10, -12.5, 1.9],
  [-8.5, -7.5, 1.7], [-3, -8.5, 2.4], [3, -8.5, 2.4], [8.5, -7.5, 1.7],
  [-12.5, -8, 1.5], [12.5, -8, 1.5], [0, -10, 2.9]
].forEach(([x, z, y]) => SOCKEL.push({ x, y, z }));

const zielFlaechen = [];   // alle Meshes, die ein Schuss treffen kann
const ziele = [];

// Alle Ziele teilen sich dieselben Materialien – das spart Rechenzeit
const zielSteinMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.rune, 1, 1, true),
  normalMap: karte(BILDER.runeN, 1, 1, false),
  emissiveMap: karte(BILDER.runeE, 1, 1, false),
  emissive: 0x4ff0da, emissiveIntensity: 2.1,
  roughness: .82, metalness: .04
});
const zielKernMat = new THREE.MeshBasicMaterial({ color: 0x8dfff0 });
const zielSockelMat = new THREE.MeshStandardMaterial({ color: 0x2e3346, roughness: .9 });

class Ziel {
  constructor(stelle, groesse) {
    this.stelle = stelle;
    this.gruppe = new THREE.Group();
    this.gruppe.position.set(stelle.x, stelle.y, stelle.z);

    // Sockel unter dem schwebenden Stein
    const saeule = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, stelle.y - 0.2, 8), zielSockelMat);
    saeule.position.y = -(stelle.y - 0.2) / 2 - 0.1;
    saeule.castShadow = true;
    this.gruppe.add(saeule);

    // Der große Stein = Trefferzone "Stein"
    const b = 0.74 * groesse, h = 0.74 * groesse;
    this.stein = new THREE.Mesh(new THREE.BoxGeometry(b, h, 0.18), zielSteinMat);
    this.stein.castShadow = true;
    this.stein.receiveShadow = true;
    this.gruppe.add(this.stein);

    // Der kleine Kern oben = Trefferzone "Kern", zählt doppelt
    this.kern = new THREE.Mesh(
      new THREE.BoxGeometry(0.2 * groesse, 0.2 * groesse, 0.2 * groesse), zielKernMat);
    this.kern.position.y = h / 2 + 0.16 * groesse;
    this.gruppe.add(this.kern);

    this.glanz = schimmer(0x6ff0e0, 1.25);
    this.glanz.position.y = h / 2 + 0.16 * groesse;
    this.gruppe.add(this.glanz);

    this.leuchten = new THREE.PointLight(0x52d6c4, 1.0, 6.0, 2);
    this.leuchten.position.y = h / 2;
    this.gruppe.add(this.leuchten);

    this.stein.userData = { ziel: this, zone: 'stein' };
    this.kern.userData  = { ziel: this, zone: 'kern' };
    zielFlaechen.push(this.stein, this.kern);

    this.aktiv = false;
    this.skala = 0;
    this.wartet = 0;
    this.phase = Math.random() * 6.28;
    this.gruppe.visible = false;
    szene.add(this.gruppe);
  }

  einblenden(stelle) {
    if (stelle) {
      this.stelle = stelle;
      this.gruppe.position.set(stelle.x, stelle.y, stelle.z);
      this.gruppe.children[0].position.y = -(stelle.y - 0.2) / 2 - 0.1;
    }
    this.aktiv = true;
    this.wartet = 0;
    this.gruppe.visible = true;
  }

  ausblenden(verzoegerung) {
    this.aktiv = false;
    this.wartet = verzoegerung;
  }

  aktualisieren(dt, zeit) {
    // Ziel wächst beim Erscheinen und schrumpft beim Verschwinden
    const zielSkala = this.aktiv ? 1 : 0;
    this.skala += (zielSkala - this.skala) * Math.min(1, dt * 14);
    this.gruppe.scale.setScalar(Math.max(0.001, this.skala));
    if (!this.aktiv && this.skala < 0.02) this.gruppe.visible = false;

    // Sanftes Schweben und Drehen
    this.gruppe.rotation.y = Math.sin(zeit * 0.6 + this.phase) * 0.35;
    this.gruppe.position.y = this.stelle.y + Math.sin(zeit * 1.3 + this.phase) * 0.09;
  }
}

// Ein Vorrat an Zielen, den wir immer wiederverwenden (Objekt-Pool)
for (let i = 0; i < 12; i++) ziele.push(new Ziel(SOCKEL[i], 1));

/* ---------- Effekte: Leuchtspur und Funken ------------------------ */
const spuren = [];
for (let i = 0; i < 8; i++) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const linie = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color: 0x9fe8dd, transparent: true, opacity: 0, blending: THREE.AdditiveBlending
  }));
  linie.frustumCulled = false;
  szene.add(linie);
  spuren.push({ linie, leben: 0 });
}
let spurZeiger = 0;
function leuchtspur(von, bis) {
  const s = spuren[spurZeiger = (spurZeiger + 1) % spuren.length];
  const p = s.linie.geometry.attributes.position;
  p.setXYZ(0, von.x, von.y, von.z);
  p.setXYZ(1, bis.x, bis.y, bis.z);
  p.needsUpdate = true;
  s.leben = 0.09;
}

const funkenTeile = [];
for (let i = 0; i < 60; i++) {
  const f = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
  f.visible = false;
  szene.add(f);
  funkenTeile.push({ mesh: f, geschw: new THREE.Vector3(), leben: 0 });
}
let funkenZeiger = 0;
function funken(punkt, normale, farbe) {
  for (let i = 0; i < 7; i++) {
    const f = funkenTeile[funkenZeiger = (funkenZeiger + 1) % funkenTeile.length];
    f.mesh.position.copy(punkt);
    f.mesh.material.color.setHex(farbe);
    f.mesh.material.opacity = 1;
    f.mesh.visible = true;
    f.geschw.set(
      normale.x * 2 + (Math.random() - 0.5) * 3,
      normale.y * 2 + Math.random() * 2.5,
      normale.z * 2 + (Math.random() - 0.5) * 3
    );
    f.leben = 0.35 + Math.random() * 0.3;
  }
}

/* ---------- Patronenhülsen ----------------------------------------
   Wieder ein Objekt-Pool: 24 Messinghülsen, die reihum benutzt werden.
   Sie fliegen nach rechts weg, fallen, hüpfen einmal und verschwinden.
------------------------------------------------------------------- */
const huelsen = [];
const huelseMat = new THREE.MeshStandardMaterial({ color: 0xb98b3a, roughness: .35, metalness: .9 });
for (let i = 0; i < 24; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.032), huelseMat);
  m.visible = false;
  szene.add(m);
  huelsen.push({ mesh: m, v: new THREE.Vector3(), dreh: new THREE.Vector3(), leben: 0 });
}
let huelsenZeiger = 0;
const hRechts = new THREE.Vector3();
const hZurueck = new THREE.Vector3();
const hQuat = new THREE.Quaternion();

function huelseAuswerfen() {
  const h = huelsen[huelsenZeiger = (huelsenZeiger + 1) % huelsen.length];
  h.mesh.position.set(0.07, 0.05, -0.10).applyMatrix4(waffe.matrixWorld);
  const hDreh = VR.aktiv ? waffe.getWorldQuaternion(hQuat) : kamera.quaternion;   // VR: Richtung der Waffe
  hRechts.set(1, 0, 0).applyQuaternion(hDreh);
  hZurueck.set(0, 0, 1).applyQuaternion(hDreh);
  h.v.copy(hRechts).multiplyScalar(2.0 + Math.random() * 0.9);
  h.v.y += 1.7 + Math.random() * 0.6;
  h.v.addScaledVector(hZurueck, 0.5);
  h.dreh.set(Math.random() * 16 - 8, Math.random() * 16 - 8, Math.random() * 16 - 8);
  h.leben = 2.4;
  h.mesh.visible = true;
}

function huelsenAktualisieren(dt) {
  for (const h of huelsen) {
    if (!h.mesh.visible) continue;
    h.leben -= dt;
    if (h.leben <= 0) { h.mesh.visible = false; continue; }
    h.v.y -= 17 * dt;
    h.mesh.position.addScaledVector(h.v, dt);
    h.mesh.rotation.x += h.dreh.x * dt;
    h.mesh.rotation.y += h.dreh.y * dt;
    h.mesh.rotation.z += h.dreh.z * dt;
    if (h.mesh.position.y < 0.02) {         // aufkommen und einmal hüpfen
      h.mesh.position.y = 0.02;
      h.v.y *= -0.34;
      h.v.x *= 0.6; h.v.z *= 0.6;
      h.dreh.multiplyScalar(0.5);
      if (Math.abs(h.v.y) < 0.3) { h.v.set(0, 0, 0); h.dreh.set(0, 0, 0); }
    }
  }
}

/* ---------- 5b. MESSERWURF (Taste E) ------------------------------
   Der große Unterschied zur Armbrust: Ein Raycast trifft sofort,
   das Messer ist ein echtes Objekt. Es fliegt wirklich durch die
   Halle, fällt dabei und überschlägt sich. Auf weite Ziele musst du
   deshalb ein Stück über das Ziel halten.
------------------------------------------------------------------- */
const klingeMat = new THREE.MeshStandardMaterial({ color: 0xc9d2e4, roughness: .25, metalness: .9 });
const griffMat  = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: .85 });

function messerBauen() {
  const g = new THREE.Group();
  const klinge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.014, 0.34), klingeMat);
  klinge.position.z = -0.17;
  const spitze = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.12, 4), klingeMat);
  spitze.position.z = -0.40; spitze.rotation.x = -Math.PI / 2;
  const parier = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.032), klingeMat);
  const griff  = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.17), griffMat);
  griff.position.z = 0.09;
  const knauf  = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.03), klingeMat);
  knauf.position.z = 0.18;
  [klinge, spitze, parier, griff, knauf].forEach(t => { t.castShadow = true; });
  g.add(klinge, spitze, parier, griff, knauf);
  g.visible = false;
  szene.add(g);
  return { gruppe: g, v: new THREE.Vector3(), leben: 0, dreh: 0, steckt: false };
}

// Auch hier ein Objekt-Pool: 14 Messer, die immer wiederverwendet werden
const messer = [];
for (let i = 0; i < 14; i++) messer.push(messerBauen());
let messerZeiger = 0;
let wurfPause = 0;
let wurfSchwung = 0;

const messerStrahl = new THREE.Raycaster();
strahlEbenen(messerStrahl);
const vorherigerOrt = new THREE.Vector3();
const wurfRichtung = new THREE.Vector3();
const wurfStart = new THREE.Vector3();

function messerWerfen(kam) {
  kam = kam || (VR.aktiv ? VR.linkeHand : kamera);   // VR: das Messer fliegt aus der linken Hand
  if (!laeuft || wurfPause > 0) return;
  wurfPause = STELL.messerPause;
  wurfSchwung = 1;
  stat.wuerfe++;
  tatMesser = true;
  klangWurf();

  const m = messer[messerZeiger = (messerZeiger + 1) % messer.length];
  kam.getWorldDirection(wurfRichtung);
  kam.getWorldPosition(wurfStart);
  wurfStart.addScaledVector(wurfRichtung, 0.55);
  wurfStart.y -= 0.08;

  m.gruppe.position.copy(wurfStart);
  m.v.copy(wurfRichtung).multiplyScalar(STELL.messerTempo);
  m.v.y += 1.6;              // leicht nach oben, das macht den schönen Bogen
  m.leben = 6;
  m.dreh = 0;
  m.steckt = false;
  m.gruppe.visible = true;
  hudStatistik();
}

/* Rauchbomben sind begrenzt – sonst wäre die ganze Halle voll Nebel. */
/* Rauchbomben sind unbegrenzt. Nur eine kurze Wurfpause, sonst flögen
   sechzig Bomben pro Sekunde und die Halle wäre sofort weiß. */
function rauchbombeNutzen() {
  if (!laeuft || rauchSperre > 0) return;
  rauchSperre = 0.8;
  tatRauch = true;
  rauchbombeWerfen(VR.aktiv ? VR.linkeHand : kamera);   // VR: linke Hand
}

/* Unbegrenzt viele – aber nach jedem Abwurf muss der nächste Sprengkopf
   erst wieder scharf gemacht werden. Ohne diese Pause wäre jede Runde
   nach zwei Sekunden vorbei. */
function atomNutzen() {
  if (!laeuft || atomSperre > 0 || ATOM.aktiv) return;
  atomSperre = ATOM_SPERRE;
  tatAtom = true;
  atomWerfen('spieler', VR.aktiv ? VR.rechteHand : kamera);   // VR: dorthin, wohin die Waffe zeigt
  hudAtom();
}

function messerFestsetzen(m) {
  m.steckt = true;
  m.leben = 3.0;             // bleibt drei Sekunden stecken, dann verschwindet es
}

function messerAktualisieren(dt) {
  for (const m of messer) {
    if (!m.gruppe.visible) continue;

    m.leben -= dt;
    if (m.leben <= 0) { m.gruppe.visible = false; continue; }
    if (m.steckt) continue;

    vorherigerOrt.copy(m.gruppe.position);
    m.v.y -= STELL.messerSchwerkraft * dt;           // Schwerkraft zieht es nach unten
    m.gruppe.position.addScaledVector(m.v, dt);      // Ort = Ort + Geschwindigkeit × dt

    // Die Strecke seit dem letzten Bild auf Treffer prüfen.
    // Ohne das würde ein schnelles Messer durch dünne Ziele hindurchspringen.
    const strecke = m.gruppe.position.clone().sub(vorherigerOrt);
    const weite = strecke.length();
    if (weite > 0.0001) {
      messerStrahl.set(vorherigerOrt, strecke.normalize());
      messerStrahl.far = weite + 0.25;
      const t = messerStrahl.intersectObjects(zielFlaechen.concat(waechterFlaechen, weltTeile), false)[0];
      if (t) {
        m.gruppe.position.copy(t.point);
        messerFestsetzen(m);
        const z = t.object.userData.ziel;
        const wache = t.object.userData.waechter;
        if (z && z.aktiv) {
          zielGetroffen(z, t.object.userData.zone, t.point, 'messer');
        } else if (wache && !wache.tot) {
          waechterTreffer(wache, t.object.userData.zone, t.point, 'messer');
        } else {
          funken(t.point, t.face ? t.face.normal : new THREE.Vector3(0, 1, 0), 0xbfc6d8);
          klangEinschlag();
        }
        continue;
      }
    }

    // Auf dem Boden bleibt es stecken
    if (m.gruppe.position.y <= 0.05) {
      m.gruppe.position.y = 0.05;
      messerFestsetzen(m);
      klangEinschlag();
      continue;
    }

    // Ausrichtung: Spitze zeigt in Flugrichtung, dazu ein Überschlag
    m.dreh += dt * 14;
    m.gruppe.lookAt(m.gruppe.position.x + m.v.x, m.gruppe.position.y + m.v.y, m.gruppe.position.z + m.v.z);
    m.gruppe.rotateX(m.dreh);
  }
}


/* ---------- 5c. DIE RAUCHBOMBE ------------------------------------
   Rauch ist in einem Shooter kein Effekt, sondern eine Waffe: Er nimmt
   dem Gegner die SICHTLINIE. Deshalb reicht es nicht, ein paar graue
   Wolken zu malen – die Wächter müssen den Rauch auch "sehen".
   Dafür ist jede Wolke im Code eine Kugel mit Mittelpunkt und Radius,
   und vor jeder Sichtprüfung rechnen wir aus, ob der Blickstrahl durch
   eine dieser Kugeln läuft.
------------------------------------------------------------------- */
function rauchCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  // Viele überlagerte Kreise ergeben eine zerfranste, dichte Schwade
  for (let i = 0; i < 22; i++) {
    const x = 128 + (Math.random() - 0.5) * 95;
    const y = 128 + (Math.random() - 0.5) * 95;
    const r = 42 + Math.random() * 58;
    const v = g.createRadialGradient(x, y, 0, x, y, r);
    v.addColorStop(0,   'rgba(255,255,255,0.60)');
    v.addColorStop(0.45,'rgba(255,255,255,0.26)');
    v.addColorStop(1,   'rgba(255,255,255,0)');
    g.fillStyle = v;
    g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
  }
  // Rand weich auslaufen lassen, sonst sieht man die Kante des Bildes
  const rand = g.createRadialGradient(128, 128, 60, 128, 128, 128);
  rand.addColorStop(0, 'rgba(0,0,0,0)');
  rand.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = rand; g.fillRect(0, 0, 256, 256);
  return c;
}
const RAUCH = new THREE.CanvasTexture(rauchCanvas());

const RAUCH_RADIUS = 3.6;
const RAUCH_DAUER  = 9.0;

class Rauchwolke {
  constructor() {
    this.gruppe = new THREE.Group();
    this.puffs = [];
    for (let i = 0; i < 34; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: RAUCH, transparent: true, opacity: 0, depthWrite: false
      }));
      // Jede Schwade bekommt eine eigene Richtung, Größe und Drehung.
      // Ohne diese Zufallswerte sieht die Wolke aus wie ein Ball.
      const r = Math.cbrt(Math.random());
      const winkel = Math.random() * 6.283;
      const hoehe = (Math.random() - 0.35);
      const flach = Math.sqrt(Math.max(0, 1 - hoehe * hoehe));
      s.userData.richtung = new THREE.Vector3(
        Math.cos(winkel) * flach, hoehe * 0.55, Math.sin(winkel) * flach
      ).multiplyScalar(0.2 + r * 0.85);
      s.userData.groesse = 0.75 + Math.random() * 0.75;
      s.userData.dreh = (Math.random() - 0.5) * 0.7;
      s.userData.steigt = 0.10 + Math.random() * 0.22;
      s.material.rotation = Math.random() * 6.283;
      const grau = 0.48 + Math.random() * 0.20;   // mittelgrau: sichtbar in heller UND dunkler Halle
      s.material.color.setRGB(grau * 0.95, grau * 0.97, grau);
      this.gruppe.add(s);
      this.puffs.push(s);
    }
    this.gruppe.visible = false;
    szene.add(this.gruppe);
    this.aktiv = false;
    this.radius = 0;
    this.zeit = 0;
  }

  zuenden(ort) {
    this.gruppe.position.set(ort.x, Math.max(0.5, ort.y), ort.z);
    this.aktiv = true;
    this.zeit = 0;
    this.gruppe.visible = true;
    klangZischen();
  }

  aktualisieren(dt) {
    if (!this.aktiv) return;
    this.zeit += dt;

    // Schnell aufbauen, lange halten, langsam verwehen
    let anteil;
    if (this.zeit < 0.45)                    anteil = this.zeit / 0.45;
    else if (this.zeit < RAUCH_DAUER - 2.8)  anteil = 1;
    else                                     anteil = Math.max(0, (RAUCH_DAUER - this.zeit) / 2.8);

    const wachsen = Math.min(1, this.zeit / 1.0);
    this.radius = RAUCH_RADIUS * (0.45 + 0.55 * wachsen);

    for (const s of this.puffs) {
      const d = s.userData.richtung;
      s.position.set(
        d.x * this.radius,
        d.y * this.radius + this.zeit * s.userData.steigt,
        d.z * this.radius
      );
      s.scale.setScalar(this.radius * s.userData.groesse * (0.85 + 0.25 * wachsen));
      s.material.opacity = 0.62 * anteil;
      s.material.rotation += s.userData.dreh * dt;
    }

    if (this.zeit > RAUCH_DAUER) {
      this.aktiv = false;
      this.gruppe.visible = false;
    }
  }
}

const wolken = [];
for (let i = 0; i < 6; i++) wolken.push(new Rauchwolke());

/* Abstand eines Punktes zu einer Strecke. Reine Mathematik, aber genau
   die Formel entscheidet, ob der Wächter dich durch den Rauch sieht.
   Idee: Wir suchen den Punkt auf der Strecke, der dem Wolkenmittelpunkt
   am nächsten liegt, und messen von dort. */
const _ab = new THREE.Vector3(), _ap = new THREE.Vector3(), _nah = new THREE.Vector3();
function abstandZurStrecke(punkt, a, b) {
  _ab.copy(b).sub(a);
  _ap.copy(punkt).sub(a);
  const laenge2 = _ab.lengthSq();
  const t = laenge2 < 1e-6 ? 0 : Math.max(0, Math.min(1, _ap.dot(_ab) / laenge2));
  _nah.copy(a).addScaledVector(_ab, t);
  return _nah.distanceTo(punkt);
}

function rauchImWeg(von, nach) {
  for (const w of wolken) {
    if (!w.aktiv || w.zeit < 0.25) continue;
    if (abstandZurStrecke(w.gruppe.position, von, nach) < w.radius * 0.78) return true;
  }
  return false;
}

/* ---- Die geworfene Bombe selbst ---- */
const bomben = [];
const bombenMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.blech, 1, 1, true), color: 0x9ea6b4,
  roughness: .5, metalness: .7, envMap: UMGEBUNG, envMapIntensity: .6
});
for (let i = 0; i < 10; i++) {
  const m = new THREE.Mesh(rundKasten(0.10, 0.17, 0.10, 0.035, 4, 3), bombenMat);
  m.castShadow = true;
  m.visible = false;
  szene.add(m);
  bomben.push({ mesh: m, v: new THREE.Vector3(), leben: 0 });
}
let bombenZeiger = 0;
const bRichtung = new THREE.Vector3(), bStart = new THREE.Vector3();

function rauchbombeWerfen(kam) {
  const b = bomben[bombenZeiger = (bombenZeiger + 1) % bomben.length];
  kam.getWorldDirection(bRichtung);
  kam.getWorldPosition(bStart);
  bStart.addScaledVector(bRichtung, 0.6);
  b.mesh.position.copy(bStart);
  b.v.copy(bRichtung).multiplyScalar(15);
  b.v.y += 2.6;
  b.leben = 1.1;              // nach gut einer Sekunde zündet sie
  b.mesh.visible = true;
  klangBombe();
}

function bombenAktualisieren(dt) {
  for (const b of bomben) {
    if (!b.mesh.visible) continue;
    b.leben -= dt;
    b.v.y -= 15 * dt;
    b.mesh.position.addScaledVector(b.v, dt);
    b.mesh.rotation.x += dt * 7; b.mesh.rotation.z += dt * 5;
    if (b.mesh.position.y < 0.1) {          // aufkommen und hüpfen
      b.mesh.position.y = 0.1;
      b.v.y *= -0.35; b.v.x *= 0.55; b.v.z *= 0.55;
    }
    if (b.leben <= 0) {
      b.mesh.visible = false;
      let frei = wolken.find(w => !w.aktiv);
      if (!frei) {          // alle belegt: die älteste wird ersetzt
        frei = wolken[0];
        for (const w of wolken) if (w.zeit > frei.zeit) frei = w;
      }
      frei.zuenden(b.mesh.position);
    }
  }
}

function wolkenAktualisieren(dt) {
  for (const w of wolken) w.aktualisieren(dt);
}


/* ---------- 5d. DIE ATOMBOMBE --------------------------------------
   Sie fällt vom Himmel, schlägt dort ein, wohin du schaust, und löscht
   alles aus – außer dem, der sie geworfen hat. Unbegrenzt oft, aber mit
   einer Abklingzeit: ohne die wäre jede Runde nach zwei Sekunden vorbei.
------------------------------------------------------------------- */
const ATOM = {
  aktiv: false, zeit: 0, besitzer: null,
  ziel: new THREE.Vector3(), start: new THREE.Vector3()
};
const ATOM_FALLZEIT = 2.6;
const ATOM_SPERRE = 14;      // Sekunden, bis die nächste bereit ist

const atomKopf = new THREE.Group();
(function () {
  const huelle = new THREE.MeshStandardMaterial({
    color: 0x3a3f4a, roughness: .45, metalness: .85,
    envMap: UMGEBUNG, envMapIntensity: .7
  });
  const warn = new THREE.MeshBasicMaterial({ color: 0xffd24a });
  const k = new THREE.Mesh(rundKasten(0.55, 1.7, 0.55, 0.22, 2, 4), huelle);
  atomKopf.add(k);
  const spitze = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 10), huelle);
  spitze.position.y = -1.05; spitze.rotation.x = Math.PI;
  atomKopf.add(spitze);
  for (let i = 0; i < 4; i++) {                       // Leitwerk
    const f = new THREE.Mesh(rundKasten(0.06, 0.55, 0.42, 0.02, 2, 2), huelle);
    f.position.set(Math.cos(i * 1.571) * 0.32, 0.8, Math.sin(i * 1.571) * 0.32);
    f.rotation.y = i * 1.571;
    atomKopf.add(f);
  }
  const band = new THREE.Mesh(rundKasten(0.58, 0.22, 0.58, 0.1, 2, 4), warn);
  band.position.y = 0.2;
  atomKopf.add(band);
})();
atomKopf.visible = false;
szene.add(atomKopf);

const atomLicht = new THREE.PointLight(0xfff0c0, 0, 55, 2);
szene.add(atomLicht);

/* Der Zielkreis. Er erscheint sofort beim Abwurf und zeigt, wo sie
   einschlägt – so weiß man, wohin man schauen muss und wo man wegrennt. */
const atomZielRing = new THREE.Mesh(
  new THREE.RingGeometry(2.6, 3.2, 48),
  new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
);
atomZielRing.rotation.x = -Math.PI / 2;
atomZielRing.visible = false;
szene.add(atomZielRing);

// Die Druckwelle: ein Ring, der über den Boden rast
const atomRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.0, 64),
  new THREE.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
);
atomRing.rotation.x = -Math.PI / 2;
atomRing.visible = false;
szene.add(atomRing);

// Der Feuerball
const atomBall = schimmer(0xfff0b0, 1);
atomBall.material.opacity = 0;
szene.add(atomBall);

let ruettel = 0;              // Kamerawackeln nach dem Einschlag
const atomStrahl = new THREE.Raycaster();
const atomRichtung = new THREE.Vector3();

/* Wohin schaut der Spieler? Genau dort schlägt sie ein. */
function atomZielSuchen(kam) {
  kam.getWorldDirection(atomRichtung);
  const von = new THREE.Vector3();
  kam.getWorldPosition(von);
  atomStrahl.layers.set(0);
  atomStrahl.set(von, atomRichtung);
  atomStrahl.far = 140;
  const t = atomStrahl.intersectObjects(weltTeile, false)[0];
  if (t) return t.point.clone();
  return von.clone().addScaledVector(atomRichtung, 28).setY(0);
}

function atomWerfen(besitzer, kam) {
  if (ATOM.aktiv) return;
  ATOM.ziel.copy(atomZielSuchen(kam));
  ATOM.ziel.y = Math.max(0, ATOM.ziel.y);
  /* Wichtig: Sie muss UNTER der Decke starten, sonst fällt sie die ganze
     Zeit über dem Dach und man sieht nur den letzten Meter. */
  ATOM.start.set(ATOM.ziel.x, KARTEN[karteName].decke - 0.7, ATOM.ziel.z);
  ATOM.besitzer = besitzer;
  ATOM.aktiv = true;
  ATOM.zeit = 0;
  atomKopf.position.copy(ATOM.start);
  atomKopf.scale.setScalar(1.7);
  atomKopf.visible = true;
  atomZielRing.position.set(ATOM.ziel.x, ATOM.ziel.y + 0.07, ATOM.ziel.z);
  atomZielRing.visible = true;
  atomZielRing.material.opacity = 0.9;
  klangSirene();
}

function atomAktualisieren(dt) {
  if (ruettel > 0) ruettel = Math.max(0, ruettel - dt * 1.6);
  if (atomRing.visible) {
    atomRing.scale.multiplyScalar(1 + dt * 2.4);
    atomRing.material.opacity = Math.max(0, atomRing.material.opacity - dt * 0.75);
    if (atomRing.material.opacity <= 0) atomRing.visible = false;
  }
  if (atomBall.material.opacity > 0) {
    atomBall.material.opacity = Math.max(0, atomBall.material.opacity - dt * 0.55);
    atomBall.scale.multiplyScalar(Math.min(1.008, 1 + dt * 0.5));
  }
  if (atomLicht.intensity > 0) atomLicht.intensity = Math.max(0, atomLicht.intensity - dt * 110);
  if (!ATOM.aktiv) return;

  ATOM.zeit += dt;
  const t = Math.min(1, ATOM.zeit / ATOM_FALLZEIT);
  const s = t * t;                       // fällt immer schneller
  atomKopf.position.lerpVectors(ATOM.start, ATOM.ziel, s);
  atomKopf.rotation.y += dt * 3;

  // Der Zielkreis pulst schneller, je näher sie kommt
  atomZielRing.material.opacity = 0.45 + 0.45 * Math.abs(Math.sin(ATOM.zeit * (5 + t * 22)));
  atomZielRing.scale.setScalar(1 + (1 - t) * 0.25);

  // Rauchfahne hinter dem Sprengkopf
  for (let i = 0; i < 3; i++) {
    funken(atomKopf.position, new THREE.Vector3(0, 1, 0), i === 0 ? 0xffd9a0 : 0xdfe4ee);
  }
  if (t >= 1) atomEinschlag();
}

function atomEinschlag() {
  ATOM.aktiv = false;
  atomKopf.visible = false;
  atomZielRing.visible = false;

  atomRing.position.set(ATOM.ziel.x, ATOM.ziel.y + 0.06, ATOM.ziel.z);
  atomRing.scale.setScalar(1);
  atomRing.material.opacity = 0.95;
  atomRing.visible = true;

  atomBall.position.set(ATOM.ziel.x, ATOM.ziel.y + 4, ATOM.ziel.z);
  atomBall.scale.setScalar(14);
  atomBall.material.opacity = 1;

  atomLicht.position.set(ATOM.ziel.x, ATOM.ziel.y + 6, ATOM.ziel.z);
  atomLicht.intensity = 85;

  ruettel = 1;
  blitzAn();
  klangDetonation();

  // Der Pilz: drei Wolken übereinander
  for (let i = 0; i < 3; i++) {
    const w = wolken[i % wolken.length];
    w.zuenden(new THREE.Vector3(ATOM.ziel.x, ATOM.ziel.y + 1 + i * 3.2, ATOM.ziel.z));
  }

  // Und jetzt sterben alle – außer dem, der geworfen hat
  for (const w of waechter) {
    if (w.gruppe.visible && !w.tot) w.sterben('koerper');
  }
  if (duellant1 && modus === 'duell') {
    [duellant1, duellant2].forEach(d => {
      if (d !== ATOM.besitzer && !d.tot) d.schaden(9999, ATOM.besitzer);
    });
  } else if (ATOM.besitzer !== 'spieler' && laeuft) {
    spielerSchaden(9999);
  }
}

function blitzAn() {
  const b = document.getElementById('atomblitz');
  b.classList.remove('an');
  void b.offsetWidth;
  b.classList.add('an');
  VR.blitz();
}

/* ---------- 6. PUNKTE, HUD UND KLANG ------------------------------ */
const MODI = {
  frei: {
    name: 'Freies Üben', kurz: 'Sechs Steine stehen immer bereit. Kein Zeitdruck, keine Wertung.',
    aktive: 6, groesse: 1.3, zeit: 0, nachwachsen: 0.7
  },
  jagd: {
    name: 'Runenjagd', kurz: '45 Sekunden. Drei Steine gleichzeitig, jeder Treffer erhöht deine Serie.',
    aktive: 3, groesse: 1.3, zeit: 45, nachwachsen: 0.15
  },
  waechter: {
    name: 'Wächterkammer', kurz: 'Zehn Automaten erwachen. Sie suchen dich, gehen in Deckung und schießen zurück.',
    aktive: 0, groesse: 1, zeit: 0, nachwachsen: 0, gegner: 10, gleichzeitig: 3
  },
  bombe: {
    name: 'Bombe legen', kurz: 'Trag die Bombe zu Platz A oder B, leg sie mit F und halte sie 45 Sekunden gegen die Wächter.',
    aktive: 0, groesse: 1, zeit: 0, nachwachsen: 0, gegner: 99, gleichzeitig: 3
  },
  duell: {
    name: '1 gegen 1', kurz: 'Zwei Spieler an einer Tastatur, geteilter Bildschirm. Sieben Ausschaltungen gewinnen.',
    aktive: 0, groesse: 1, zeit: 0, nachwachsen: 0
  },
  praezision: {
    name: 'Feinschuss', kurz: '20 kleine Steine, einer nach dem anderen. Hier zählt nur die Trefferquote.',
    aktive: 1, groesse: 0.8, zeit: 0, nachwachsen: 0.25, anzahl: 20
  }
};

let modus = 'frei';
let laeuft = false;
let restzeit = 0;
let punkte = 0;
let serie = 0;
let uebrig = 0;
let letzterTreffer = -99;
let rauchVorrat = 3;
let rauchSperre = 0;
let atomSperre = 0;
let seitSchaden = 99;
let besiegt = false;
const stat = { schuesse: 0, treffer: 0, kerne: 0, wuerfe: 0, messerTreffer: 0 };

const el = {
  punkte: document.getElementById('punkte'),
  uhr: document.getElementById('uhr'),
  modusName: document.getElementById('modus-name'),
  mag: document.getElementById('mag'),
  vorrat: document.getElementById('vorrat'),
  nachlade: document.getElementById('nachlade-hinweis'),
  treffer: document.getElementById('s-treffer'),
  quote: document.getElementById('s-quote'),
  kerne: document.getElementById('s-kern'),
  messer: document.getElementById('s-messer'),
  marke: document.getElementById('treffermarke'),
  serie: document.getElementById('serie'),
  hud: document.getElementById('hud'),
  kreuz: document.getElementById('kreuz'),
  blende: document.getElementById('schaden-blende'),
  lebenBalken: document.getElementById('leben-balken'),
  lebenZahl: document.getElementById('leben-zahl'),
  rauchZahl: document.getElementById('rauch-zahl'),
  atomZahl: document.getElementById('atom-zahl')
};

function hudAtom() {
  if (!el.atomZahl) return;
  const bereit = atomSperre <= 0;
  el.atomZahl.textContent = bereit ? 'bereit' : Math.ceil(atomSperre) + 's';
  el.atomZahl.classList.toggle('leer', !bereit);
}

/* ---------- Die Anleitung: eine Anweisung nach der anderen -----------
   Statt einem Zettel mit allen Tasten bekommt man immer nur EINE Aufgabe.
   Sobald man sie gemacht hat, wird sie grün, verschwindet, und die nächste
   kommt. So lernt man die Tastatur durchs Machen statt durchs Lesen. */
class Anleitung {
  constructor(wurzel, schritte) {
    this.wurzel = wurzel;
    this.schritte = schritte;
    this.felderTasten = wurzel.querySelector('.anl-tasten');
    this.feldText = wurzel.querySelector('.anl-text');
    this.feldZaehler = wurzel.querySelector('.anl-zaehler');
    this.index = -1;
    this.pause = 0;
  }
  starten() {
    this.index = 0; this.pause = 0;
    this.wurzel.hidden = false;
    this.wurzel.classList.remove('weg');
    this.zeigen();
  }
  abbrechen() {
    this.index = -1;
    this.wurzel.classList.add('weg');
    setTimeout(() => { this.wurzel.hidden = true; }, 450);
  }
  zeigen() {
    const s = this.schritte[this.index];
    this.felderTasten.innerHTML = '';
    s.tasten.forEach(t => {
      const k = document.createElement('kbd');
      k.textContent = t;
      this.felderTasten.appendChild(k);
    });
    this.feldText.textContent = s.text;
    this.feldZaehler.textContent = (this.index + 1) + ' / ' + this.schritte.length;
    this.wurzel.classList.remove('geschafft');
  }
  pruefen(dt) {
    if (this.index < 0) return;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) {
        this.index++;
        if (this.index >= this.schritte.length) { this.abschluss(); return; }
        this.zeigen();
      }
      return;
    }
    if (this.schritte[this.index].pruef()) {
      this.pause = 0.6;
      this.wurzel.classList.add('geschafft');
      klangSchritt();
    }
  }
  abschluss() {
    this.index = -1;
    this.felderTasten.innerHTML = '';
    this.feldZaehler.textContent = '';
    this.feldText.textContent = 'Alles geschafft. Viel Spaß.';
    this.wurzel.classList.add('geschafft');
    setTimeout(() => this.abbrechen(), 1900);
  }
}

// Merker: Wurde die Sache schon einmal gemacht?
let tatMaus = false, tatSchuss = false, tatLaden = false;
let tatMesser = false, tatRauch = false, tatSprung = false, tatAtom = false;

const anleitung = new Anleitung(document.getElementById('tut0'), [
  { tasten: ['W'],           text: 'Lauf nach vorn',              pruef: () => tasten['KeyW'] },
  { tasten: ['A', 'D'],      text: 'Geh zur Seite',               pruef: () => tasten['KeyA'] || tasten['KeyD'] },
  { tasten: ['Maus'],        text: 'Schau dich um',               pruef: () => tatMaus },
  { tasten: ['Linksklick'],  text: 'Schieß einmal',               pruef: () => tatSchuss },
  { tasten: ['Rechtsklick'], text: 'Ziel über Kimme und Korn',    pruef: () => zielt },
  { tasten: ['R'],           text: 'Lade nach',                   pruef: () => tatLaden },
  { tasten: ['E'],           text: 'Wirf ein Messer',             pruef: () => tatMesser },
  { tasten: ['Q'],           text: 'Wirf eine Rauchbombe',        pruef: () => tatRauch },
  { tasten: ['B'],           text: 'Wirf die Atombombe',          pruef: () => tatAtom },
  { tasten: ['Leertaste'],   text: 'Spring auf eine Kiste',       pruef: () => tatSprung },
  { tasten: ['Shift'],       text: 'Renn los',                    pruef: () => tasten['ShiftLeft'] || tasten['ShiftRight'] }
]);

function anleitungAn() {
  tatMaus = tatSchuss = tatLaden = tatMesser = tatRauch = tatSprung = tatAtom = false;
  anleitung.starten();
}

function hudRauch() {
  el.rauchZahl.textContent = '∞';
}

function hudMunition() {
  el.mag.textContent = String(magazin).padStart(2, '0');
  el.mag.classList.toggle('leer', magazin === 0);
  el.vorrat.textContent = '/ ' + STELL.magazin;
  el.nachlade.classList.toggle('an', magazin === 0 && nachladen <= 0);
}

function hudStatistik() {
  el.punkte.textContent = punkte;
  el.treffer.textContent = stat.treffer;
  el.kerne.textContent = stat.kerne;
  el.messer.textContent = stat.messerTreffer;
  const versuche = stat.schuesse + stat.wuerfe;
  el.quote.textContent = versuche ? Math.round(stat.treffer / versuche * 100) + '%' : '–';
}

function zielGetroffen(ziel, zone, punkt, quelle) {
  const istKern = zone === 'kern';
  const istMesser = quelle === 'messer';
  stat.treffer++;
  if (istKern) stat.kerne++;
  if (istMesser) stat.messerTreffer++;
  serie++;
  letzterTreffer = weltZeit;

  const multi = modus === 'jagd' ? Math.min(5, 1 + Math.floor(serie / 4)) : 1;
  const basis = istMesser
    ? (istKern ? STELL.messerKern : STELL.messerStein)
    : (istKern ? STELL.punkteKern : STELL.punkteStein);
  const gewinn = basis * multi;
  punkte += gewinn;

  funken(punkt, new THREE.Vector3(0, 0.5, 1), istKern ? 0xf0a64b : 0x52d6c4);
  trefferMarke(istKern);
  flugzahl('+' + gewinn, istKern);
  VR.treffer(punkt, '+' + gewinn, istKern);
  istKern ? klangKern() : klangTreffer();

  if (multi > 1) {
    el.serie.textContent = 'Serie ×' + multi;
    el.serie.classList.add('an');
  }

  ziel.ausblenden(MODI[modus].nachwachsen);
  if (modus === 'praezision') {
    uebrig--;
    if (uebrig <= 0) { rundeBeenden(); return; }
  }
  hudStatistik();
}

/* Wie viel Schaden ein Treffer macht, hängt davon ab, WO und WOMIT.
   Das ist alles, was hinter "Kopfschuss zählt mehr" steckt. */
function waechterTreffer(w, zone, punkt, quelle) {
  const messer = quelle === 'messer';
  const schaden =
    zone === 'schild' ? (messer ? 14 : 5) :         // das Schild schluckt fast alles
    zone === 'kopf'   ? (messer ? 130 : 62) :
    zone === 'glied'  ? (messer ?  48 : 16) :
                        (messer ?  85 : 27);
  stat.treffer++;
  if (zone === 'kopf') stat.kerne++;
  if (messer) stat.messerTreffer++;
  letzterTreffer = weltZeit;
  funken(punkt, new THREE.Vector3(0, 0.5, 1), zone === 'kopf' ? 0xf0a64b : (zone === 'schild' ? 0xffe08a : 0xcfd6e6));
  trefferMarke(zone === 'kopf');
  VR.treffer(punkt, null, zone === 'kopf');
  zone === 'kopf' ? klangKern() : klangTreffer();
  w.treffer(schaden, zone);
  hudStatistik();
}

function trefferMarke(kopf) {
  el.marke.classList.toggle('kopf', kopf);
  el.marke.animate(
    [{ opacity: 1, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.25)' }],
    { duration: 320, easing: 'ease-out' }
  );
}

function flugzahl(text, kopf) {
  const d = document.createElement('div');
  d.className = 'flugzahl' + (kopf ? ' kopf' : '');
  d.textContent = text;
  const seit = (Math.random() * 60 - 30);
  d.style.transform = 'translate(' + seit + 'px, -30px)';
  el.hud.appendChild(d);
  d.animate(
    [{ opacity: 0, transform: 'translate(' + seit + 'px,-24px)' },
     { opacity: 1, transform: 'translate(' + seit + 'px,-48px)', offset: .2 },
     { opacity: 0, transform: 'translate(' + seit + 'px,-86px)' }],
    { duration: 780, easing: 'ease-out' }
  ).onfinish = () => d.remove();
}

// Fadenkreuz zeigt die Streuung an: je ungenauer, desto weiter offen
function kreuzAktualisieren() {
  const oeffnung = 4 + aktuelleStreuung() * 420;
  el.kreuz.querySelector('.oben').style.top    = (-oeffnung - 8) + 'px';
  el.kreuz.querySelector('.unten').style.top   = oeffnung + 'px';
  el.kreuz.querySelector('.links').style.left  = (-oeffnung - 8) + 'px';
  el.kreuz.querySelector('.rechts').style.left = oeffnung + 'px';
}

/* ---------- Klang: alles selbst erzeugt, keine Sounddateien ------- */
let ac = null;
function audioStarten() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
  if (ac && ac.state === 'suspended') ac.resume();
}
function ton(frequenz, dauer, art, lautstaerke, gleitZiel) {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = art || 'sine';
  o.frequency.setValueAtTime(frequenz, ac.currentTime);
  if (gleitZiel) o.frequency.exponentialRampToValueAtTime(gleitZiel, ac.currentTime + dauer);
  g.gain.setValueAtTime(lautstaerke, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dauer);
  o.connect(g); g.connect(ac.destination);
  o.start(); o.stop(ac.currentTime + dauer + 0.02);
}
function rauschen(dauer, lautstaerke, filterHz) {
  if (!ac) return;
  const n = Math.floor(ac.sampleRate * dauer);
  const puffer = ac.createBuffer(1, n, ac.sampleRate);
  const daten = puffer.getChannelData(0);
  for (let i = 0; i < n; i++) daten[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const q = ac.createBufferSource(); q.buffer = puffer;
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterHz;
  const g = ac.createGain(); g.gain.value = lautstaerke;
  q.connect(f); f.connect(g); g.connect(ac.destination);
  q.start();
}
function klangSchuss()   { rauschen(0.085, 0.30, 3400); ton(135, 0.11, 'square', 0.13, 42); ton(430, 0.045, 'sawtooth', 0.05, 130); }
function klangTreffer()  { ton(880, 0.09, 'sine', 0.16); }
function klangKern()     { ton(1180, 0.07, 'sine', 0.16); setTimeout(() => ton(1760, 0.11, 'sine', 0.14), 55); }
function klangLeer()     { ton(140, 0.05, 'square', 0.08); }
function klangPistole(abstand) {
  const leise = Math.max(0.04, 0.22 - abstand * 0.006);
  rauschen(0.06, leise, 2600); ton(210, 0.07, 'square', leise * 0.4, 70);
}
function klangGetroffen(){ ton(90, 0.22, 'sawtooth', 0.12, 45); rauschen(0.12, 0.1, 700); }
function klangAus()      { ton(520, 0.10, 'square', 0.10, 90); setTimeout(() => ton(180, 0.3, 'sine', 0.09, 40), 90); }
function klangGelegt()   { ton(440, 0.10, 'square', 0.12); setTimeout(() => ton(660, 0.14, 'square', 0.12), 120); setTimeout(() => ton(880, 0.22, 'square', 0.12), 260); }
function klangSirene()   { ton(300, 1.6, 'sawtooth', 0.06, 1400); }
function klangDetonation(){
  rauschen(2.2, 0.42, 900);
  ton(46, 1.8, 'sine', 0.30, 20);
  ton(120, 0.7, 'square', 0.14, 30);
}
function klangSchritt()  { ton(880, 0.07, 'sine', 0.09); setTimeout(() => ton(1320, 0.10, 'sine', 0.08), 70); }
function klangZischen()  { rauschen(1.4, 0.10, 1400); }
function klangBombe()    { ton(300, 0.07, 'square', 0.07, 160); }
function klangWurf()     { rauschen(0.16, 0.09, 900); ton(520, 0.09, 'sine', 0.05, 240); }
function klangEinschlag(){ ton(110, 0.10, 'square', 0.09, 60); rauschen(0.05, 0.07, 2400); }
function klangNachladen(){ ton(260, 0.05, 'square', 0.08); setTimeout(() => ton(180, 0.07, 'square', 0.08), 620); setTimeout(() => ton(340, 0.05, 'square', 0.07), 1320); setTimeout(() => ton(480, 0.08, 'square', 0.09), 1780); }

/* ---------- Rundenverwaltung -------------------------------------- */
function freiePlaetze(anzahl) {
  const frei = SOCKEL.slice();
  for (let i = frei.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [frei[i], frei[j]] = [frei[j], frei[i]];
  }
  return frei.slice(0, anzahl);
}

function rundeStarten() {
  const m = MODI[modus];
  punkte = 0; serie = 0;
  stat.schuesse = 0; stat.treffer = 0; stat.kerne = 0; stat.wuerfe = 0; stat.messerTreffer = 0;
  messer.forEach(m => { m.gruppe.visible = false; m.steckt = false; m.leben = 0; });
  wurfPause = 0;
  magazin = STELL.magazin; nachladen = 0;
  restzeit = m.zeit;
  uebrig = m.anzahl || 0;

  // Alle Ziele zurücksetzen und in der gewünschten Größe neu aufstellen
  ziele.forEach(z => { z.aktiv = false; z.skala = 0; z.gruppe.visible = false; z.wartet = 0; });
  const plaetze = freiePlaetze(m.aktive);
  for (let i = 0; i < m.aktive; i++) {
    const z = ziele[i];
    z.gruppe.scale.setScalar(0.001);
    z.stein.scale.setScalar(m.groesse);
    z.kern.scale.setScalar(m.groesse);
    z.kern.position.y = (0.74 * m.groesse) / 2 + 0.16 * m.groesse;
    z.einblenden(plaetze[i]);
  }

  karteWaehlen(karteName);
  offeneKarte = false;
  spieler.pos.set(KARTEN[karteName].start.x, 0, KARTEN[karteName].start.z);
  spieler.leben = 100;
  seitSchaden = 99;
  besiegt = false;
  gier = 0; nicken = 0; rueckstossNicken = 0; rueckstossGier = 0;
  schussIndex = 0;

  rauchSperre = 0; atomSperre = 0;
  ATOM.aktiv = false; atomKopf.visible = false; atomZielRing.visible = false; ruettel = 0;
  hudAtom();
  wolken.forEach(w => { w.aktiv = false; w.gruppe.visible = false; });
  bomben.forEach(b => { b.mesh.visible = false; });
  hudRauch();
  waechterZuruecksetzen();
  spikeZuruecksetzen();
  nochZuSchicken = (modus === 'waechter') ? m.gegner : (modus === 'bombe' ? 3 : 0);
  deckungenZeigen(modus === 'waechter' && karteName === 'halle');
  if (modus === 'duell') {
    offeneKarte = true;
    duellVorbereiten();
    duellHudEbene.hidden = false;
    document.body.classList.add('duell');
  } else {
    duellBeenden();
    duellHudEbene.hidden = true;
    document.body.classList.remove('duell');
    anleitungAn();
  }
  naechsteWelle = 1.0;
  hudLeben();

  el.modusName.textContent = m.name;
  laeuft = true;
  hudMunition(); hudStatistik();
}

function rundeBeenden() {
  laeuft = false;
  if (document.pointerLockElement) document.exitPointerLock();
  auswertungZeigen();
  VR.rundeVorbei();
}

/* ---------- Bestwerte merken (im Browser gespeichert) ------------- */
const SPEICHER = 'runenhalle.bestwerte.v1';
let bestwerte = {};
try { bestwerte = JSON.parse(localStorage.getItem(SPEICHER) || '{}'); } catch (e) { bestwerte = {}; }
function bestwerteSichern() {
  try { localStorage.setItem(SPEICHER, JSON.stringify(bestwerte)); } catch (e) { /* egal */ }
}


/* ---------- 6b. DIE WÄCHTER ---------------------------------------
   Hier steckt das, was man in Spielen "KI" nennt. Kein Zauber: ein
   ZUSTANDSAUTOMAT (englisch state machine). Jeder Wächter ist immer in
   genau EINEM Zustand – er patrouilliert, verfolgt, zielt, feuert, geht
   in Deckung oder lädt nach. Und es gibt Regeln, wann er von welchem
   Zustand in welchen wechselt. Mehr ist es nicht. Aus diesen wenigen
   Regeln entsteht Verhalten, das aussieht, als würde er nachdenken.
------------------------------------------------------------------- */
const WZ = {
  PATROUILLE: 'Patrouille',
  VERFOLGEN:  'Verfolgen',
  ZIELEN:     'Zielen',
  FEUERN:     'Feuern',
  DECKUNG:    'Deckung',
  NACHLADEN:  'Nachladen',
  ZURBOMBE:   'Zur Bombe',
  ENTSCHAERFEN: 'Entschärfen',
  TOT:        'Ausgeschaltet'
};

const panzerMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.panzer, 1, 1, true),
  normalMap: karte(BILDER.panzerN, 1, 1, false),
  color: 0x9a968c, roughness: .72, metalness: .25,
  envMap: UMGEBUNG, envMapIntensity: .35
});
const gelenkMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.gelenk, 1, 1, true),
  normalMap: karte(BILDER.gelenkN, 1, 1, false),
  roughness: .40, metalness: .9,
  envMap: UMGEBUNG, envMapIntensity: .8
});
const polymerMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.polymer, 1, 1, true),
  normalMap: karte(BILDER.polymerN, 1, 1, false),
  roughness: .70, metalness: .05,
  envMap: UMGEBUNG, envMapIntensity: .2
});
// Die aufgemalte Kennnummer auf der Brustplatte
const nummerMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.nummer, 1, 1, true),
  transparent: true, alphaTest: 0.35, roughness: .8, metalness: .1
});

// Die Arena, in der sich die Wächter bewegen: hinter der Schießlinie.
const ARENA = { xMin: -15.5, xMax: 15.5, zMin: -14.2, zMax: -6.0 };

/* Drei Sorten Wächter. Sie benutzen denselben Zustandsautomaten – nur die
   Zahlen sind andere. Genau so macht man in Spielen aus einem Gegner drei:
   nicht neu programmieren, sondern andere Werte einsetzen. */
const WTYPEN = {
  spaeher: {
    name: 'Späher', leben: 70, tempo: 1.55, reaktion: 0.32, streuung: 0.30,
    salve: 3, farbe: 0x6ff0e0, groesse: 0.94, wunsch: 6, schild: false
  },
  schwerer: {
    name: 'Schwerer', leben: 230, tempo: 0.62, reaktion: 0.75, streuung: 0.34,
    salve: 5, farbe: 0xffa24a, groesse: 1.14, wunsch: 8, schild: true
  },
  schuetze: {
    name: 'Schütze', leben: 95, tempo: 0.85, reaktion: 1.05, streuung: 0.62,
    salve: 2, farbe: 0xff6a6a, groesse: 1.0, wunsch: 18, schild: false
  }
};
function zufallsTyp() {
  const r = Math.random();
  return r < 0.45 ? 'spaeher' : (r < 0.78 ? 'schuetze' : 'schwerer');
}

// Deckungsblöcke. Sie stehen nur im Wächter-Modus da. Der Trick dafür sind
// LAYERS: was auf Ebene 1 liegt, wird weder gezeichnet noch von einem
// Strahl getroffen – das Objekt ist für das Spiel schlicht nicht vorhanden.
const deckungen = [];
const DECKUNGSORTE = [];
const DECKUNGSBLOECKE = [];
const streifenMat = new THREE.MeshStandardMaterial({
  map: karte(BILDER.streifen, 1, 1, true),
  transparent: true, alphaTest: 0.35, roughness: .85
});
[[-10, -7.8], [-4, -9.4], [4, -9.4], [10, -7.8], [-7, -12.6], [7, -12.6]].forEach(([x, z]) => {
  const d = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 0.75), steinMat);
  d.position.set(x, 1.075, z);
  d.castShadow = true; d.receiveShadow = true;
  szene.add(d); weltTeile.push(d); halleWelt.push(d); deckungen.push(d);
  const streifen = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.26), streifenMat);
  streifen.position.set(x, 1.32, z + 0.39);
  szene.add(streifen); deckungen.push(streifen); halleObjekte.push(streifen, d);
  DECKUNGSBLOECKE.push({ x: x, z: z, hx: 1.15, hz: 0.375, oben: 1.65, block: true });
  DECKUNGSORTE.push({ x: x, z: z - 0.85 });          // Standplatz dahinter
  DECKUNGSORTE.push({ x: x - 1.5, z: z + 0.2 });     // seitlich herauslehnen
  DECKUNGSORTE.push({ x: x + 1.5, z: z + 0.2 });
});
function deckungenZeigen(an) {
  deckungen.forEach(d => d.layers.set(an ? 0 : 1));
  // Nur wenn die Blöcke wirklich dastehen, halten sie auch auf
  for (let i = hindernisse.length - 1; i >= 0; i--)
    if (hindernisse[i].block) hindernisse.splice(i, 1);
  if (an) DECKUNGSBLOECKE.forEach(b => hindernisse.push(b));
}
deckungenZeigen(false);

const waechterFlaechen = [];
const wStrahl = new THREE.Raycaster();
const wVon = new THREE.Vector3(), wNach = new THREE.Vector3(), wRichtung = new THREE.Vector3();
const wMuendung = new THREE.Vector3();

function spielerAuge(v) { return v.set(spieler.pos.x, spieler.pos.y + spieler.hoehe, spieler.pos.z); }

class Waechter {
  constructor() {
    this.gruppe = new THREE.Group();
    this.leuchtMat = new THREE.MeshBasicMaterial({ color: 0x6ff0e0 });
    // Auch die Wächter bekommen runde Kanten – sonst sehen sie aus wie Lego
    const G = (b, h, t, r) => rundKasten(b, h, t, r === undefined ? 0.03 : r, 2.2, 2);
    const zonen = [];

    const t = (geo, mat, x, y, z, eltern, zone) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      (eltern || this.gruppe).add(m);
      if (zone) { m.userData = { waechter: this, zone: zone }; zonen.push(m); }
      return m;
    };

    // --- Rumpf ---
    t(G(0.32, 0.18, 0.22), gelenkMat, 0, 0.92, 0, null, 'koerper');
    t(G(0.38, 0.46, 0.26), panzerMat, 0, 1.24, 0, null, 'koerper');
    t(G(0.31, 0.29, 0.05), panzerMat, 0, 1.28, -0.155, null, 'koerper');
    this.brustrune = t(G(0.085, 0.085, 0.035, 0.02), this.leuchtMat, -0.085, 1.205, -0.188);
    const nummer = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.115), nummerMat);
    nummer.position.set(0.07, 1.325, -0.184);
    this.gruppe.add(nummer);
    t(G(0.13, 0.10, 0.13), gelenkMat, 0, 1.48, 0, null, 'koerper');   // Hals
    t(G(0.16, 0.17, 0.20), panzerMat, -0.26, 1.44, 0, null, 'koerper');// Schulterplatten
    t(G(0.16, 0.17, 0.20), panzerMat,  0.26, 1.44, 0, null, 'koerper');

    // --- Kopf ---
    t(G(0.26, 0.25, 0.26), panzerMat, 0, 1.61, 0, null, 'kopf');
    t(G(0.26, 0.06, 0.05), gelenkMat, 0, 1.695, -0.125, null, 'kopf');   // Brauenplatte
    t(G(0.26, 0.07, 0.05), gelenkMat, 0, 1.565, -0.125, null, 'kopf');   // Kinnplatte
    t(G(0.05, 0.10, 0.05), gelenkMat, -0.105, 1.63, -0.125, null, 'kopf');
    t(G(0.05, 0.10, 0.05), gelenkMat,  0.105, 1.63, -0.125, null, 'kopf');
    this.visier = t(G(0.17, 0.048, 0.02), this.leuchtMat, 0, 1.63, -0.142);
    t(G(0.06, 0.12, 0.07), gelenkMat, -0.16, 1.62, 0.02, null, 'kopf');
    t(G(0.06, 0.12, 0.07), gelenkMat,  0.16, 1.62, 0.02, null, 'kopf');

    // --- Arme. Jedes Gelenk ist eine eigene Gruppe, damit man es drehen kann. ---
    const arm = (seite) => {
      const schulter = new THREE.Group();
      schulter.position.set(seite * 0.26, 1.40, 0);
      this.gruppe.add(schulter);
      t(G(0.10, 0.28, 0.10), gelenkMat, 0, -0.14, 0, schulter, 'glied');
      const ellbogen = new THREE.Group();
      ellbogen.position.set(0, -0.28, 0);
      schulter.add(ellbogen);
      t(G(0.09, 0.26, 0.09), panzerMat, 0, -0.13, 0, ellbogen, 'glied');
      const hand = new THREE.Group();
      hand.position.set(0, -0.27, 0);
      ellbogen.add(hand);
      return { schulter, ellbogen, hand };
    };
    this.armL = arm(-1);
    this.armR = arm(1);

    // Das Schild des Schweren. Es hängt immer da, wird aber für die anderen
    // Typen auf Ebene 1 geschoben – dann ist es weder zu sehen noch zu treffen.
    this.schild = t(G(0.62, 0.78, 0.09, 0.05), panzerMat, 0, -0.30, -0.16, this.armL.hand, 'schild');
    this.schild.layers.set(1);

    // --- Die Pistole in der rechten Hand ---
    t(G(0.05, 0.105, 0.21, 0.014), polymerMat, 0, 0.02, -0.07, this.armR.hand);
    t(G(0.046, 0.135, 0.065, 0.012), polymerMat, 0, -0.06, 0.02, this.armR.hand);
    t(G(0.026, 0.026, 0.07, 0.010), gelenkMat, 0, 0.02, -0.18, this.armR.hand);
    t(G(0.036, 0.018, 0.05, 0.006), gelenkMat, 0, 0.072, -0.05, this.armR.hand);
    this.pistolenfeuer = schimmer(0xffd28a, 0.28);
    this.pistolenfeuer.position.set(0, 0.02, -0.24);
    this.pistolenfeuer.material.opacity = 0;
    this.armR.hand.add(this.pistolenfeuer);

    // --- Beine ---
    const bein = (seite) => {
      const huefte = new THREE.Group();
      huefte.position.set(seite * 0.11, 0.88, 0);
      this.gruppe.add(huefte);
      t(G(0.13, 0.34, 0.14), panzerMat, 0, -0.17, 0, huefte, 'glied');
      const knie = new THREE.Group();
      knie.position.set(0, -0.34, 0);
      huefte.add(knie);
      t(G(0.11, 0.32, 0.12), gelenkMat, 0, -0.16, 0, knie, 'glied');
      t(G(0.13, 0.07, 0.24), panzerMat, 0, -0.34, -0.04, knie, 'glied');
      return { huefte, knie };
    };
    this.beinL = bein(-1);
    this.beinR = bein(1);

    zonen.forEach(m => waechterFlaechen.push(m));
    this.gruppe.visible = false;
    szene.add(this.gruppe);

    this.tot = true;
    this.schritt = 0;
    this.geht = 0;
    this.umwegZeit = 0;
    this.armHeben = 0;
    this.blinkt = 0;
  }

  /* ---- Hilfsmittel ---- */
  neuerOrt() {
    return {
      x: ARENA.xMin + Math.random() * (ARENA.xMax - ARENA.xMin),
      z: ARENA.zMin + Math.random() * (ARENA.zMax - ARENA.zMin)
    };
  }
  besteDeckung(mitSicht) {
    // Sucht einen Standplatz, von dem aus der Spieler zu sehen ist (oder eben nicht)
    let beste = null, besteGuete = -1e9;
    for (const d of DECKUNGSORTE) {
      const sichtbar = this.sichtVon(d.x, d.z);
      if (sichtbar !== mitSicht) continue;
      const weg = Math.hypot(d.x - this.gruppe.position.x, d.z - this.gruppe.position.z);
      const abstandSpieler = Math.hypot(d.x - spieler.pos.x, d.z - spieler.pos.z);
      const passt = -Math.abs(abstandSpieler - (this.typ ? this.typ.wunsch : 8)) * 0.8;
      const guete = -weg * 0.5 + passt + Math.random() * 5;
      if (guete > besteGuete) { besteGuete = guete; beste = d; }
    }
    return beste || this.neuerOrt();
  }
  sichtVon(x, z) {
    wVon.set(x, this.gruppe.position.y + 1.5, z);
    spielerAuge(wNach);
    wRichtung.copy(wNach).sub(wVon);
    const weite = wRichtung.length();
    if (weite < 0.1) return true;
    wRichtung.normalize();
    if (rauchImWeg(wVon, wNach)) return false;      // Rauch nimmt die Sicht
    wStrahl.set(wVon, wRichtung);
    wStrahl.far = weite - 0.3;
    return wStrahl.intersectObjects(weltTeile, false).length === 0;
  }
  /* Die Sichtprüfung ist teuer, weil dafür ein Strahl gegen die ganze Halle
     gerechnet wird. Achtmal pro Sekunde reicht völlig – der Spieler merkt
     den Unterschied nicht, der Rechner schon. */
  sichtLinie() {
    this.sichtAlter = (this.sichtAlter || 0) - this.letzteDt;
    if (this.sichtAlter <= 0) {
      this.sichtAlter = 0.12;
      this.sichtGemerkt = this.sichtVon(this.gruppe.position.x, this.gruppe.position.z);
    }
    return this.sichtGemerkt;
  }

  wechsel(neu) {
    this.zustand = neu;
    this.zeit = 0;
    if (neu === WZ.VERFOLGEN)  this.ziel = this.besteDeckung(true);
    if (neu === WZ.DECKUNG)    this.ziel = this.besteDeckung(false);
    if (neu === WZ.PATROUILLE) this.ziel = this.neuerOrt();
    if (neu === WZ.ZURBOMBE)   this.ziel = { x: spikeKoerper.position.x, z: spikeKoerper.position.z };
    if (neu === WZ.ZIELEN)     this.reaktion = this.typ.reaktion + Math.random() * 0.4;
    if (neu === WZ.FEUERN) {
      this.salve = Math.max(1, this.typ.salve + Math.floor(Math.random() * 3) - 1);
      this.naechsterSchuss = 0;
    }
  }

  einsetzen(x, z, typName) {
    this.typName = typName || 'spaeher';
    this.typ = WTYPEN[this.typName];
    this.gruppe.traverse(o => o.layers.set(0));
    this.schild.layers.set(this.typ.schild ? 0 : 1);
    this.gruppe.scale.setScalar(this.typ.groesse);
    this.gruppe.position.set(x, 0, z);
    this.gruppe.rotation.set(0, 0, 0);
    this.gruppe.visible = true;
    this.leben = this.typ.leben;
    this.vollLeben = this.typ.leben;
    this.tot = false;
    this.magazin = 12;
    this.blinkt = 0;
    this.leuchtMat.color.setHex(this.typ.farbe);
    this.wechsel(WZ.PATROUILLE);
  }

  gehenNach(ziel, dt, tempo) {
    // Läuft gerade ein Umweg? Dann erst den zu Ende gehen.
    if (this.umwegZeit > 0) { this.umwegZeit -= dt; ziel = this.umweg; }
    const p = this.gruppe.position;
    let dx = ziel.x - p.x, dz = ziel.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) { this.geht = 0; return true; }
    p.x += (dx / d) * tempo * dt;
    p.z += (dz / d) * tempo * dt;
    for (const s of saeulen) {          // nicht durch Säulen laufen
      const ax = p.x - s.x, az = p.z - s.z;
      const ab = Math.hypot(ax, az), mind = s.r + 0.5;
      if (ab < mind && ab > 0.001) { p.x = s.x + ax / ab * mind; p.z = s.z + az / ab * mind; }
    }
    const g = kastenAusweichen(p.x, p.z, 0.55, p.y, 0.6);
    p.x = Math.max(ARENA.xMin, Math.min(ARENA.xMax, g.x));
    p.z = Math.max(ARENA.zMin, Math.min(ARENA.zMax, g.z));
    p.y = bodenUnter(p.x, p.z, p.y + 0.6);
    this.geht = tempo;
    return false;
  }
  drehenNach(dx, dz, dt, tempo) {
    const soll = Math.atan2(-dx, -dz);
    let diff = soll - this.gruppe.rotation.y;
    while (diff >  Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.gruppe.rotation.y += diff * Math.min(1, dt * tempo);
  }

  schiessen() {
    this.magazin--; this.salve--;
    this.naechsterSchuss = this.zeit + 0.17 + Math.random() * 0.1;
    this.pistolenfeuer.material.opacity = 1;

    this.armR.hand.updateMatrixWorld();
    wMuendung.set(0, 0.02, -0.22).applyMatrix4(this.armR.hand.matrixWorld);
    spielerAuge(wNach);
    const abstand = wMuendung.distanceTo(wNach);

    // Trefferchance: weiter weg, in Bewegung oder geduckt -> schwerer zu treffen
    let chance = this.typ.streuung + 0.18 - abstand * 0.012;
    if (spieler.tempo > 1.5) chance -= 0.14;
    if (spieler.hoehe < STELL.augenhoehe - 0.2) chance -= 0.12;
    chance = Math.max(0.07, Math.min(0.7, chance));

    if (Math.random() < chance) {
      leuchtspur(wMuendung, wNach);
      spielerSchaden(5 + Math.random() * 6);
    } else {
      wNach.x += (Math.random() - 0.5) * 2.2;
      wNach.y += (Math.random() - 0.5) * 1.6;
      wNach.z += (Math.random() - 0.5) * 1.2;
      leuchtspur(wMuendung, wNach);
    }
    klangPistole(abstand);
  }

  treffer(schaden, zone) {
    if (this.tot) return;
    this.leben -= schaden;
    this.blinkt = 0.14;
    if (this.zustand === WZ.PATROUILLE) this.wechsel(WZ.VERFOLGEN);
    if (this.zustand === WZ.ENTSCHAERFEN) this.wechsel(WZ.DECKUNG);   // Arbeit unterbrochen
    if (this.leben <= 0) this.sterben(zone);
  }

  sterben(zone) {
    this.tot = true;
    this.zustand = WZ.TOT;
    this.zeit = 0;
    this.fallRichtung = Math.random() < 0.5 ? 1 : -1;
    this.leuchtMat.color.setHex(0x2b3038);
    ausgeschaltet++;
    const bonus = zone === 'kopf' ? 250 : 0;
    const wert = Math.round(this.typ.leben * 3) + bonus;
    punkte += wert;
    flugzahl('+' + wert, zone === 'kopf');
    klangAus();
    hudStatistik();
  }

  /* ---- Der Zustandsautomat ---- */
  aktualisieren(dt) {
    if (!this.gruppe.visible) return;
    this.zeit += dt;
    this.letzteDt = dt;

    if (this.blinkt > 0) {
      this.blinkt -= dt;
      this.leuchtMat.color.setHex(this.blinkt > 0 ? 0xffffff : (this.tot ? 0x2b3038 : this.typ.farbe));
    }
    if (this.pistolenfeuer.material.opacity > 0)
      this.pistolenfeuer.material.opacity = Math.max(0, this.pistolenfeuer.material.opacity - dt * 20);

    if (this.tot) {                      // umfallen und später verschwinden
      this.gruppe.rotation.x = Math.min(1.55, this.gruppe.rotation.x + dt * 5) * this.fallRichtung;
      this.gruppe.position.y = Math.max(-0.15, this.gruppe.position.y - dt * 0.4);
      if (this.zeit > 7) this.gruppe.visible = false;
      return;
    }

    const p = this.gruppe.position;
    const dx = spieler.pos.x - p.x, dz = spieler.pos.z - p.z;
    const abstand = Math.hypot(dx, dz);
    const sicht = this.sichtLinie();

    /* Feststecken erkennen. Die Wächter suchen sich keinen Weg um Hindernisse
       herum – sie laufen einfach geradeaus. Bleibt einer an einer Kiste
       hängen, merken wir das daran, dass er sich trotz Laufens kaum bewegt,
       und schicken ihn kurz quer. Das ist das einfachste, was gegen
       Hängenbleiben hilft, und in vielen Spielen steckt genau so etwas drin. */
    this.merkZeit = (this.merkZeit || 0) + dt;
    if (this.merkZeit > 0.7) {
      const bewegt = Math.hypot(p.x - (this.merkX === undefined ? p.x : this.merkX),
                                p.z - (this.merkZ === undefined ? p.z : this.merkZ));
      if (this.geht > 0 && bewegt < 0.4 && this.umwegZeit <= 0) {
        const quer = this.gruppe.rotation.y + (Math.random() < 0.5 ? 1.5 : -1.5);
        this.umweg = { x: p.x - Math.sin(quer) * 6, z: p.z - Math.cos(quer) * 6 };
        this.umwegZeit = 1.4;
      }
      this.merkX = p.x; this.merkZ = p.z; this.merkZeit = 0;
    }

    this.geht = 0;

    switch (this.zustand) {
      case WZ.ZURBOMBE: {
        this.ziel.x = spikeKoerper.position.x; this.ziel.z = spikeKoerper.position.z;
        this.gehenNach(this.ziel, dt, 3.4 * this.typ.tempo);
        this.drehenNach(this.ziel.x - p.x, this.ziel.z - p.z, dt, 5);
        const zurBombe = Math.hypot(p.x - this.ziel.x, p.z - this.ziel.z);
        if (zurBombe < 1.8) this.wechsel(WZ.ENTSCHAERFEN);
        else if (sicht && abstand < 9) this.wechsel(WZ.ZIELEN);
        break;
      }

      case WZ.ENTSCHAERFEN: {
        // Er kniet an der Bombe und arbeitet – hier ist er wehrlos
        this.drehenNach(spikeKoerper.position.x - p.x, spikeKoerper.position.z - p.z, dt, 6);
        const weg = Math.hypot(p.x - spikeKoerper.position.x, p.z - spikeKoerper.position.z);
        if (!SPIKE.gelegt || weg > 2.6) this.wechsel(WZ.VERFOLGEN);
        break;
      }

      case WZ.PATROUILLE:
        if (SPIKE.gelegt && !sicht) { this.wechsel(WZ.ZURBOMBE); break; }
        if (this.gehenNach(this.ziel, dt, 1.8 * this.typ.tempo)) this.ziel = this.neuerOrt();
        this.drehenNach(this.ziel.x - p.x, this.ziel.z - p.z, dt, 3);
        if (sicht && abstand < 30) this.wechsel(WZ.VERFOLGEN);
        break;

      case WZ.VERFOLGEN:
        this.gehenNach(this.ziel, dt, 3.3 * this.typ.tempo);
        this.drehenNach(dx, dz, dt, 4);
        if (sicht && (this.gehenNach(this.ziel, 0, 0) || this.zeit > 1.6)) this.wechsel(WZ.ZIELEN);
        else if (this.zeit > 5) this.wechsel(WZ.VERFOLGEN);
        break;

      case WZ.ZIELEN:
        this.drehenNach(dx, dz, dt, 7);
        if (!sicht) this.wechsel(WZ.VERFOLGEN);
        else if (this.zeit > this.reaktion) this.wechsel(WZ.FEUERN);
        break;

      case WZ.FEUERN:
        this.drehenNach(dx, dz, dt, 6);
        if (!sicht) { this.wechsel(WZ.VERFOLGEN); break; }
        if (this.zeit >= this.naechsterSchuss) this.schiessen();
        if (this.magazin <= 0) this.wechsel(WZ.NACHLADEN);
        else if (this.salve <= 0) this.wechsel(WZ.DECKUNG);
        break;

      case WZ.DECKUNG:
        if (SPIKE.gelegt && !sicht && this.zeit > 0.8) { this.wechsel(WZ.ZURBOMBE); break; }
        this.gehenNach(this.ziel, dt, 3.6 * this.typ.tempo);
        this.drehenNach(this.ziel.x - p.x, this.ziel.z - p.z, dt, 5);
        if (this.zeit > 1.4 + Math.random() * 1.2) this.wechsel(WZ.ZIELEN);
        break;

      case WZ.NACHLADEN:
        this.drehenNach(dx, dz, dt, 2);
        if (this.zeit > 1.9) { this.magazin = 12; this.wechsel(WZ.VERFOLGEN); }
        break;
    }

    this.gliederBewegen(dt);
  }

  /* ---- Laufbewegung: ein Sinus steuert alle vier Gliedmaßen ---- */
  gliederBewegen(dt) {
    this.schritt += dt * (2.2 + this.geht * 1.5) * (this.geht > 0 ? 1 : 0.25);
    const s = Math.sin(this.schritt * 2.2);
    const kraft = this.geht > 0 ? 0.55 : 0.06;

    this.beinL.huefte.rotation.x =  s * kraft;
    this.beinR.huefte.rotation.x = -s * kraft;
    this.beinL.knie.rotation.x = Math.max(0, -s) * kraft * 1.4;
    this.beinR.knie.rotation.x = Math.max(0,  s) * kraft * 1.4;

    // Linker Arm schwingt mit, rechter Arm hebt die Pistole, sobald gezielt wird
    this.armL.schulter.rotation.x = -s * kraft * 0.7;
    this.armL.ellbogen.rotation.x = -0.25 - Math.abs(s) * 0.2;

    const zielt = (this.zustand === WZ.ZIELEN || this.zustand === WZ.FEUERN);
    this.armHeben += ((zielt ? 1 : 0) - this.armHeben) * Math.min(1, dt * 6);
    this.armR.schulter.rotation.x = this.armHeben * (Math.PI / 2) + (1 - this.armHeben) * (s * kraft * 0.7);
    this.armR.ellbogen.rotation.x = -this.armHeben * 0.18;
  }
}

// Auch die Wächter kommen aus einem Pool: acht Stück, immer wiederverwendet
const waechter = [];
for (let i = 0; i < 8; i++) waechter.push(new Waechter());
let ausgeschaltet = 0;
let nochZuSchicken = 0;
let naechsteWelle = 0;

function waechterZuruecksetzen() {
  waechter.forEach(w => {
    w.gruppe.visible = false; w.tot = true;
    w.gruppe.traverse(o => o.layers.set(1));   // unsichtbar UND nicht treffbar
  });
  ausgeschaltet = 0;
}

function waechterNachschieben(dt) {
  if ((modus !== 'waechter' && modus !== 'bombe') || !laeuft) return;
  naechsteWelle -= dt;
  const lebende = waechter.filter(w => w.gruppe.visible && !w.tot).length;
  const m = MODI[modus];
  if (nochZuSchicken > 0 && lebende < m.gleichzeitig && naechsteWelle <= 0) {
    const frei = waechter.find(w => !w.gruppe.visible || (w.tot && w.zeit > 7));
    if (frei) {
      const x = (Math.random() - 0.5) * 26;
      frei.einsetzen(x, ARENA.zMin + Math.random() * 2, zufallsTyp());
      nochZuSchicken--;
      naechsteWelle = 1.2;
    }
  }
  if (modus === 'waechter' && nochZuSchicken <= 0 && lebende === 0) rundeBeenden();
}

/* ---- Der Spieler kann jetzt auch etwas abbekommen ---- */
function spielerSchaden(menge) {
  if (!laeuft || spieler.leben <= 0) return;
  spieler.leben -= menge;
  seitSchaden = 0;
  el.blende.style.opacity = Math.min(0.9, 0.35 + (100 - spieler.leben) / 160);
  setTimeout(() => { el.blende.style.opacity = 0; }, 120);
  klangGetroffen();
  VR.schaden();
  hudLeben();
  if (spieler.leben <= 0) {
    spieler.leben = 0;
    hudLeben();
    besiegt = true;
    rundeBeenden();
  }
}
function hudLeben() {
  const anteil = Math.max(0, spieler.leben) / 100;
  el.lebenBalken.style.transform = 'scaleX(' + anteil + ')';
  el.lebenZahl.textContent = Math.ceil(Math.max(0, spieler.leben));
  el.lebenBalken.style.background = anteil > 0.5 ? 'var(--rune)' : (anteil > 0.25 ? 'var(--fackel)' : 'var(--blut)');
}

/* ---------- 6c. DER KARTENWECHSEL ---------------------------------
   Beide Welten stehen gleichzeitig in der Szene. Beim Wechsel wird die
   eine unsichtbar geschaltet und alle Listen werden ausgetauscht: die
   Teile, gegen die Schüsse rechnen, die Hindernisse, die Zielplätze,
   die Deckungen, die Raumgrenzen, das Licht und der Nebel.
------------------------------------------------------------------- */
const HALLEN_SOCKEL = SOCKEL.slice();
const HALLEN_DECKUNG = DECKUNGSORTE.slice();

const KARTEN = {
  halle: {
    name: 'Runenhalle', objekte: halleObjekte, welt: halleWelt, saeulen: halleSaeulen,
    sockel: HALLEN_SOCKEL, deckung: HALLEN_DECKUNG, hindernisse: halleHindernisse,
    halbX: 19, halbZ: 15, schiesslinie: -4.4,
    arena: { xMin: -18, xMax: 18, zMin: -14.2, zMax: 13 },
    start: { x: 0, z: 10 }, belichtung: 0.98, decke: 9,
    duellStarts: [{x:-15,z:11},{x:15,z:11},{x:-15,z:-11},{x:15,z:-11},{x:0,z:-13},{x:0,z:12}],
    spikePlaetze: [{x:-10,z:-10},{x:10,z:-10}],
    nebel: { farbe: 0x0a0d14, dichte: 0.021 }
  },
  lager: {
    name: 'Lagerhalle', objekte: lagerObjekte, welt: lagerWelt, saeulen: lagerSaeulen,
    sockel: LAGER_SOCKEL, deckung: LAGER_DECKUNG, hindernisse: lagerHindernisse,
    halbX: 38, halbZ: 28, schiesslinie: -1.2,
    arena: { xMin: -36, xMax: 36, zMin: -26, zMax: 26 },
    start: { x: 0, z: 14 }, belichtung: 0.80, decke: 14,
    duellStarts: [{x:-32,z:22},{x:32,z:22},{x:-32,z:-22},{x:32,z:-22},{x:0,z:24},
                  {x:0,z:-24},{x:-20,z:0},{x:20,z:0},{x:34,z:8},{x:-34,z:8}],
    spikePlaetze: [{x:-20,z:-18},{x:20,z:-18}],
    nebel: { farbe: 0xc6ccd8, dichte: 0.0042 }
  }
};

let karteName = 'halle';
const GRENZE = { halbX: 19, halbZ: 15, schiesslinie: -4.4 };

function karteWaehlen(name) {
  karteName = name;
  const k = KARTEN[name];
  for (const andere in KARTEN) {
    const an = (andere === name);
    KARTEN[andere].objekte.forEach(o => { o.visible = an; });
  }
  weltTeile.length = 0; k.welt.forEach(o => weltTeile.push(o));
  saeulen.length = 0;   k.saeulen.forEach(o => saeulen.push(o));
  SOCKEL.length = 0;    k.sockel.forEach(o => SOCKEL.push(o));
  GRENZE.halbX = k.halbX; GRENZE.halbZ = k.halbZ; GRENZE.schiesslinie = k.schiesslinie;
  ARENA.xMin = k.arena.xMin; ARENA.xMax = k.arena.xMax;
  ARENA.zMin = k.arena.zMin; ARENA.zMax = k.arena.zMax;
  hindernisse.length = 0;
  (k.hindernisse || []).forEach(h => hindernisse.push(h));
  DECKUNGSORTE.length = 0;
  (k.deckung || HALLEN_DECKUNG).forEach(d => DECKUNGSORTE.push(d));
  renderer.toneMappingExposure = k.belichtung;
  szene.fog.color.setHex(k.nebel.farbe);
  szene.fog.density = k.nebel.dichte;
  szene.background.setHex(k.nebel.farbe);
  staub.visible = (name === 'halle');
}



/* ---------- 6d. DAS DUELL: zwei Spieler, ein Bildschirm -----------
   Der Trick beim geteilten Bildschirm: Es gibt nur EINE Welt, aber ZWEI
   Kameras. Wir zeichnen die Szene einfach zweimal – einmal in die linke
   Bildhälfte, einmal in die rechte. Damit jeder nur sieht, was er sehen
   soll, liegt jedes Objekt auf einer EBENE (layer):
     Ebene 0  die Welt – beide sehen sie
     Ebene 2  der Körper von Spieler 1 – nur Kamera 2 sieht ihn
     Ebene 3  der Körper von Spieler 2 – nur Kamera 1 sieht ihn
     Ebene 4  das Gewehr von Spieler 1 – nur Kamera 1
     Ebene 5  das Gewehr von Spieler 2 – nur Kamera 2
   So sieht keiner seinen eigenen Hinterkopf und keiner die Waffe des
   anderen im eigenen Bild schweben.
------------------------------------------------------------------- */
const TASTEN1 = {
  vor: 'KeyW', zurueck: 'KeyS', drehL: 'KeyA', drehR: 'KeyD',
  seitL: 'KeyQ', seitR: 'KeyE', hoch: 'KeyR', runter: 'KeyF',
  feuer: 'Space', rauch: 'KeyG', messer: 'KeyC', laden: 'KeyX', atom: 'KeyV'
};
const TASTEN2 = {
  vor: 'ArrowUp', zurueck: 'ArrowDown', drehL: 'ArrowLeft', drehR: 'ArrowRight',
  seitL: 'Comma', seitR: 'Period', hoch: 'KeyP', runter: 'Semicolon',
  feuer: 'Enter', rauch: 'Quote', messer: 'KeyM', laden: 'KeyN', atom: 'KeyL'
};

const DUELL_ZIEL = 7;        // so viele Ausschaltungen gewinnen

function waffeKlonen(ebene) {
  const k = waffe.clone(true);
  k.traverse(o => {
    o.layers.set(ebene);
    if (o.isSprite) o.material = o.material.clone();   // eigenes Mündungsfeuer
  });
  const feuer = k.getObjectByName('feuer');
  const blitz = k.getObjectByName('blitz');
  if (feuer) feuer.material.opacity = 0;
  return { gruppe: k, feuer: feuer, blitz: blitz };
}

class Duellant {
  constructor(nummer, tasten_, koerperEbene, waffenEbene, gegnerKoerperEbene, farbe) {
    this.nummer = nummer;
    this.tasten = tasten_;
    this.koerperEbene = koerperEbene;
    this.waffenEbene = waffenEbene;
    this.farbe = farbe;

    this.kamera = new THREE.PerspectiveCamera(80, 1, 0.1, 220);
    this.kamera.rotation.order = 'YXZ';
    this.kamera.layers.enable(gegnerKoerperEbene);
    this.kamera.layers.enable(waffenEbene);
    szene.add(this.kamera);

    const w = waffeKlonen(waffenEbene);
    this.waffe = w.gruppe;
    this.feuer = w.feuer;
    this.blitz = w.blitz;
    this.waffe.position.copy(WAFFE_HUEFTE);
    this.waffe.scale.setScalar(0.9);
    this.kamera.add(this.waffe);

    // Der sichtbare Körper ist ein Wächter ohne KI
    this.koerper = new Waechter();
    this.koerper.istSpieler = this;
    this.koerper.gruppe.traverse(o => o.layers.set(koerperEbene));
    this.koerper.leuchtMat.color.setHex(farbe);
    this.koerper.typ = WTYPEN.spaeher;
    this.koerper.schild.layers.set(1);

    const pf = (nummer === 2);
    const t = tasten_;
    this.anleitung = new Anleitung(document.getElementById('tut' + nummer), [
      { tasten: pf ? ['↑'] : ['W'],        text: 'Lauf nach vorn',           pruef: () => tasten[t.vor] },
      { tasten: pf ? ['←','→'] : ['A','D'],text: 'Dreh dich',                pruef: () => tasten[t.drehL] || tasten[t.drehR] },
      { tasten: pf ? [',','.'] : ['Q','E'],text: 'Geh seitwärts',            pruef: () => tasten[t.seitL] || tasten[t.seitR] },
      { tasten: pf ? ['P','Ö'] : ['R','F'],text: 'Ziel hoch und runter',     pruef: () => tasten[t.hoch] || tasten[t.runter] },
      { tasten: pf ? ['Enter'] : ['Leertaste'], text: 'Schieß',              pruef: () => tasten[t.feuer] },
      { tasten: pf ? ['N'] : ['X'],        text: 'Lade nach',                pruef: () => tasten[t.laden] },
      { tasten: pf ? ['Ä'] : ['G'],        text: 'Wirf eine Rauchbombe',     pruef: () => tasten[t.rauch] },
      { tasten: pf ? ['M'] : ['C'],        text: 'Wirf ein Messer',          pruef: () => tasten[t.messer] },
      { tasten: pf ? ['L'] : ['V'],        text: 'Wirf die Atombombe',       pruef: () => tasten[t.atom] }
    ]);
    this.pos = new THREE.Vector3();
    this.zuruecksetzen();
    this.punkte = 0;
    this.schuesse = 0;
    this.treffer = 0;
  }

  koerperSichtbar(an) {
    this.koerper.gruppe.traverse(o => o.layers.set(an ? this.koerperEbene : 1));
    this.koerper.schild.layers.set(1);          // Spieler tragen kein Schild
    this.koerper.gruppe.visible = an;
  }

  zuruecksetzen() {
    this.leben = 100;
    this.magazin = STELL.magazin;
    this.nachladen = 0;
    this.feuerSperre = 0;
    this.rauchSperre = 0;
    this.atomSperre = 0;
    this.messer = 4;
    this.messerSperre = 0;
    this.nicken = 0;
    this.rueckstossNicken = 0;
    this.rueckstossGier = 0;
    this.schussIndex = 0;
    this.seitSchuss = 9;
    this.tot = false;
    this.wiederbelebung = 0;
    this.schritt = 0;
    this.hoehe = STELL.augenhoehe;
  }

  einsetzen(ort, blickAuf) {
    this.pos.set(ort.x, 0, ort.z);
    this.gier = Math.atan2(-(blickAuf.x - ort.x), -(blickAuf.z - ort.z));
    this.zuruecksetzen();
    this.koerper.gruppe.rotation.set(0, this.gier, 0);
    this.koerperSichtbar(true);
  }

  /* ---- Bewegung mit Panzer-Steuerung ---- */
  bewegen(dt) {
    const t = this.tasten;
    const dreh = (tasten[t.drehR] ? 1 : 0) - (tasten[t.drehL] ? 1 : 0);
    const hoch = (tasten[t.hoch] ? 1 : 0) - (tasten[t.runter] ? 1 : 0);
    this.gier   -= dreh * 2.3 * dt;
    this.nicken += hoch * 1.5 * dt;
    this.nicken = Math.max(-0.9, Math.min(0.9, this.nicken));

    let vor  = (tasten[t.vor] ? 1 : 0) - (tasten[t.zurueck] ? 1 : 0);
    let seit = (tasten[t.seitR] ? 1 : 0) - (tasten[t.seitL] ? 1 : 0);
    const laenge = Math.hypot(vor, seit);
    if (laenge > 0) { vor /= laenge; seit /= laenge; }
    const tempo = 7.2;

    const sin = Math.sin(this.gier), cos = Math.cos(this.gier);
    const dx = (seit * cos - vor * sin) * tempo;
    const dz = (seit * sin + vor * cos) * -1 * tempo;

    let px = this.pos.x + dx * dt;
    let pz = this.pos.z + dz * dt;
    const rand = 0.5;
    px = Math.max(-GRENZE.halbX + rand, Math.min(GRENZE.halbX - rand, px));
    pz = Math.max(-GRENZE.halbZ + rand, Math.min(GRENZE.halbZ - rand, pz));
    for (const s of saeulen) {
      const ax = px - s.x, az = pz - s.z;
      const ab = Math.hypot(ax, az), mind = s.r + 0.45;
      if (ab < mind && ab > 0.001) { px = s.x + ax / ab * mind; pz = s.z + az / ab * mind; }
    }
    // Im Duell gibt es keine Sprungtaste – dafür steigt man Stufen bis 1,1 m
    // von selbst hoch. Damit kommt man auf jede Kiste und jeden Container.
    const g = kastenAusweichen(px, pz, 0.45, this.pos.y, 1.35);
    this.pos.x = g.x; this.pos.z = g.z;
    this.tempo = Math.hypot(dx, dz);

    const zielBoden = bodenUnter(this.pos.x, this.pos.z, this.pos.y + 1.35);
    this.pos.y += (zielBoden - this.pos.y) * Math.min(1, dt * 12);   // weich hoch und runter

    this.kamera.position.set(this.pos.x, this.pos.y + this.hoehe, this.pos.z);
    const w = ruettel * ruettel * 0.09;
    this.kamera.rotation.y = this.gier + this.rueckstossGier + (Math.random() - 0.5) * w;
    this.kamera.rotation.x = this.nicken + this.rueckstossNicken + (Math.random() - 0.5) * w;
    this.kamera.rotation.z = (Math.random() - 0.5) * w * 0.6;

    // Körper mitführen und die Beine bewegen
    this.koerper.gruppe.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.koerper.gruppe.rotation.y = this.gier;
    this.koerper.geht = this.tempo;
    this.koerper.armHeben = 1;
    this.koerper.zustand = WZ.ZIELEN;
    this.koerper.gliederBewegen(dt);
    this.koerper.armR.schulter.rotation.x = Math.PI / 2 - this.nicken;
  }

  schiessen() {
    if (this.tot || this.feuerSperre > 0 || this.nachladen > 0) return;
    if (this.magazin <= 0) { klangLeer(); this.nachladen = STELL.nachladeZeit; return; }
    this.magazin--;
    this.feuerSperre = STELL.feuerPause;
    this.schuesse++;
    this.seitSchuss = 0;
    klangSchuss();

    const muster = SPRUEHMUSTER[Math.min(this.schussIndex, SPRUEHMUSTER.length - 1)];
    this.rueckstossNicken += STELL.rueckstoss * muster[1] * 0.8;
    this.rueckstossGier   += STELL.rueckstossSeit * muster[0] * 0.8;
    this.schussIndex++;
    if (this.feuer) { this.feuer.material.opacity = 1; this.feuer.scale.setScalar(0.36); }
    if (this.blitz) this.blitz.intensity = 3.0;

    const streuung = 0.004 + Math.min(this.schussIndex, 14) * 0.0022
                   + (this.tempo > 1 ? 0.012 : 0);
    this.kamera.getWorldDirection(blickRichtung);
    blickRichtung.x += (Math.random() - 0.5) * streuung;
    blickRichtung.y += (Math.random() - 0.5) * streuung;
    blickRichtung.z += (Math.random() - 0.5) * streuung;
    blickRichtung.normalize();
    this.kamera.getWorldPosition(schussStart);
    strahl.set(schussStart, blickRichtung);
    strahl.far = 200;

    /* Wichtig: Der eigene Körper steht genau dort, wo die Kamera sitzt.
       Ohne diese Schleife würde jeder Spieler sich selbst in den Hinterkopf
       schießen, und der Schuss käme nie beim Gegner an. */
    const alle = strahl.intersectObjects(waechterFlaechen.concat(weltTeile), false);
    let t = null;
    for (const h of alle) {
      const w = h.object.userData.waechter;
      if (w && w.istSpieler === this) continue;
      t = h; break;
    }
    const muendung = new THREE.Vector3(0, 0.035, -0.76).applyMatrix4(this.waffe.matrixWorld);
    if (t) {
      leuchtspur(muendung, t.point);
      const getroffener = t.object.userData.waechter;
      if (getroffener && getroffener.istSpieler && getroffener.istSpieler !== this
          && !getroffener.istSpieler.tot) {
        const zone = t.object.userData.zone;
        const schaden = zone === 'kopf' ? 62 : zone === 'glied' ? 16 : 27;
        this.treffer++;
        funken(t.point, new THREE.Vector3(0, 0.5, 1), zone === 'kopf' ? 0xf0a64b : 0xcfd6e6);
        zone === 'kopf' ? klangKern() : klangTreffer();
        getroffener.istSpieler.schaden(schaden, this);
      } else {
        funken(t.point, t.face ? t.face.normal : new THREE.Vector3(0, 1, 0), 0xbfc6d8);
      }
    } else {
      leuchtspur(muendung, schussStart.clone().addScaledVector(blickRichtung, 80));
    }
    huelseAuswerfenAn(this.waffe);
  }

  schaden(menge, von) {
    if (this.tot) return;
    this.leben -= menge;
    if (this.leben <= 0) {
      this.leben = 0;
      this.tot = true;
      this.wiederbelebung = 2.5;
      this.koerperSichtbar(false);
      von.punkte++;
      klangAus();
      duellHud();
      if (von.punkte >= DUELL_ZIEL) { duellSieger = von; rundeBeenden(); }
    }
    duellHud();
  }

  aktualisieren(dt) {
    this.anleitung.pruefen(dt);
    this.rueckstossNicken += (0 - this.rueckstossNicken) * Math.min(1, dt * 8);
    this.rueckstossGier   += (0 - this.rueckstossGier)   * Math.min(1, dt * 8);
    this.seitSchuss += dt;
    if (this.seitSchuss > 0.4) this.schussIndex = 0;
    if (this.feuerSperre > 0) this.feuerSperre -= dt;
    if (this.rauchSperre > 0) this.rauchSperre -= dt;
    if (this.atomSperre > 0) this.atomSperre -= dt;
    if (this.messerSperre > 0) this.messerSperre -= dt;
    if (this.feuer && this.feuer.material.opacity > 0) {
      this.feuer.material.opacity = Math.max(0, this.feuer.material.opacity - dt * 22);
      if (this.blitz) this.blitz.intensity = Math.max(0, this.blitz.intensity - dt * 70);
    }
    if (this.nachladen > 0) {
      this.nachladen -= dt;
      if (this.nachladen <= 0) { this.magazin = STELL.magazin; duellHud(); }
    }

    if (this.tot) {
      this.wiederbelebung -= dt;
      if (this.wiederbelebung <= 0) {
        const gegner = (this === duellant1) ? duellant2 : duellant1;
        this.einsetzen(besterStartplatz(gegner.pos), gegner.pos);
        duellHud();
      }
      return;
    }

    this.bewegen(dt);
    if (tasten[this.tasten.feuer]) this.schiessen();
  }
}

/* Der Startplatz, der am weitesten vom Gegner entfernt ist */
function besterStartplatz(weitWegVon) {
  const plaetze = KARTEN[karteName].duellStarts;
  let beste = plaetze[0], besteWeite = -1;
  for (const p of plaetze) {
    const w = Math.hypot(p.x - weitWegVon.x, p.z - weitWegVon.z) + Math.random() * 6;
    if (w > besteWeite) { besteWeite = w; beste = p; }
  }
  return beste;
}

/* Hülsen fliegen jetzt aus der jeweiligen Waffe */
function huelseAuswerfenAn(w) {
  const h = huelsen[huelsenZeiger = (huelsenZeiger + 1) % huelsen.length];
  h.mesh.position.set(0.07, 0.05, -0.10).applyMatrix4(w.matrixWorld);
  hRechts.set(1, 0, 0).applyQuaternion(w.parent.quaternion);
  h.v.copy(hRechts).multiplyScalar(2.0 + Math.random() * 0.9);
  h.v.y += 1.7 + Math.random() * 0.6;
  h.dreh.set(Math.random() * 16 - 8, Math.random() * 16 - 8, Math.random() * 16 - 8);
  h.leben = 2.4;
  h.mesh.visible = true;
}

let duellant1 = null, duellant2 = null, duellSieger = null;

function duellVorbereiten() {
  if (!duellant1) {
    duellant1 = new Duellant(1, TASTEN1, 2, 4, 3, 0x6fd0ff);
    duellant2 = new Duellant(2, TASTEN2, 3, 5, 2, 0xffa24a);
  }
  const plaetze = KARTEN[karteName].duellStarts;
  duellant1.punkte = 0; duellant2.punkte = 0;
  duellant1.schuesse = 0; duellant2.schuesse = 0;
  duellant1.treffer = 0; duellant2.treffer = 0;
  duellSieger = null;
  duellant1.einsetzen(plaetze[0], plaetze[1]);
  duellant2.einsetzen(plaetze[1], plaetze[0]);
  duellant1.anleitung.starten();
  duellant2.anleitung.starten();
  duellHud();
}

function duellBeenden() {
  if (duellant1) {
    duellant1.koerperSichtbar(false); duellant2.koerperSichtbar(false);
    duellant1.anleitung.abbrechen(); duellant2.anleitung.abbrechen();
  }
}

let hudTakt = 0;
function duellAktualisieren(dt) {
  duellant1.aktualisieren(dt);
  duellant2.aktualisieren(dt);
  hudTakt -= dt;                     // die Anzeige muss nicht 60-mal pro Sekunde neu
  if (hudTakt <= 0) { hudTakt = 0.08; duellHud(); }
}

/* ---- Zweimal zeichnen: linke Hälfte, rechte Hälfte ---- */
/* Eine geteilte Bildhälfte ist schmal und hoch. Wenn die Waffe dann an
   derselben Stelle hängt wie im Vollbild, rutscht sie aus dem Bild heraus.
   Deshalb rechnen wir hier aus, wie breit das Blickfeld dieser Hälfte
   wirklich ist, und setzen die Waffe genau dorthin, wo sie hingehört. */
function duellKamera(d, aspekt) {
  d.kamera.aspect = aspekt;
  d.kamera.fov = 80 + Math.min(0.42, Math.max(0, 0.82 - aspekt)) * 34;
  d.kamera.updateProjectionMatrix();
  const halbeBreite = Math.tan(d.kamera.fov * Math.PI / 360) * aspekt;
  d.waffe.position.x = 0.44 * halbeBreite * Math.abs(WAFFE_HUEFTE.z);
  d.waffe.position.y = WAFFE_HUEFTE.y;
  d.waffe.position.z = WAFFE_HUEFTE.z;
}

function duellZeichnen() {
  const b = innerWidth, h = innerHeight;
  const halb = Math.floor(b / 2) - 2;
  renderer.setScissorTest(true);

  renderer.setViewport(0, 0, halb, h);
  renderer.setScissor(0, 0, halb, h);
  duellKamera(duellant1, halb / h);
  renderer.render(szene, duellant1.kamera);

  renderer.setViewport(b - halb, 0, halb, h);
  renderer.setScissor(b - halb, 0, halb, h);
  duellKamera(duellant2, halb / h);
  renderer.render(szene, duellant2.kamera);

  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, b, h);
}

/* ---- Anzeige für beide Hälften ---- */
function duellHud() {
  if (!duellant1) return;
  [duellant1, duellant2].forEach((d, i) => {
    const w = dEl[i];
    if (!w) return;
    w.leben.style.transform = 'scaleX(' + Math.max(0, d.leben) / 100 + ')';
    w.lebenZahl.textContent = d.tot ? '—' : Math.ceil(d.leben);
    w.muni.textContent = d.nachladen > 0 ? '· ·' : String(d.magazin).padStart(2, '0');
    w.rauch.textContent = '∞';
    w.punkte.textContent = d.punkte;
    w.tafel.classList.toggle('tot', d.tot);
    const a = document.getElementById('da' + (i + 1));
    const taste = i === 0 ? 'V' : 'L';
    a.textContent = d.atomSperre > 0 ? 'Atom ' + Math.ceil(d.atomSperre) + 's' : 'Atom ' + taste;
    a.classList.toggle('kalt', d.atomSperre > 0);
  });
}
const dEl = [
  { leben: document.getElementById('dl1'), lebenZahl: document.getElementById('dlz1'),
    muni: document.getElementById('dm1'), rauch: document.getElementById('dr1'),
    punkte: document.getElementById('dp1'), tafel: document.getElementById('dt1') },
  { leben: document.getElementById('dl2'), lebenZahl: document.getElementById('dlz2'),
    muni: document.getElementById('dm2'), rauch: document.getElementById('dr2'),
    punkte: document.getElementById('dp2'), tafel: document.getElementById('dt2') }
];
const duellHudEbene = document.getElementById('duell-hud');


/* ---------- 6f. BOMBENMODUS ---------------------------------------
   Du trägst eine Bombe zu einem der beiden Plätze, legst sie und musst
   sie danach verteidigen. Ab dem Moment haben die Wächter ein ZIEL statt
   nur eines Gegners – und genau das ist der Unterschied zwischen einem
   Gegner, der auf dich schießt, und einem, der etwas erreichen will.
------------------------------------------------------------------- */
const SPIKE = {
  gelegt: false, zeit: 0, legen: 0, entschaerfen: 0,
  platz: null, naheDran: null, gewonnen: false
};
const SPIKE_LEGEN = 3.0;        // Sekunden zum Legen
const SPIKE_ENTSCHAERFEN = 6.0; // so lange brauchen die Wächter
const SPIKE_UHR = 45;           // so lange musst du sie halten

function buchstabeSprite(text, farbe) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = farbe;
  g.font = 'bold 96px Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  s.scale.setScalar(1.8);
  return s;
}

const spikePlaetze = [];
['A', 'B'].forEach(name => {
  const gruppe = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.75, 44),
    new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .55,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  gruppe.add(ring);
  const b = buchstabeSprite(name, '#ffcf7a');
  b.position.y = 1.9;
  gruppe.add(b);
  gruppe.visible = false;
  szene.add(gruppe);
  spikePlaetze.push({ name: name, gruppe: gruppe, ring: ring, x: 0, z: 0 });
});

const spikeMat = new THREE.MeshStandardMaterial({
  color: 0x2a2f38, roughness: .5, metalness: .7, envMap: UMGEBUNG, envMapIntensity: .6
});
const spikeLampeMat = new THREE.MeshBasicMaterial({ color: 0xff4a3a });
const spikeKoerper = new THREE.Group();
(function () {
  const k = new THREE.Mesh(rundKasten(0.52, 0.30, 0.34, 0.05, 2, 3), spikeMat);
  k.position.y = 0.15; k.castShadow = true;
  const lampe = new THREE.Mesh(rundKasten(0.10, 0.06, 0.06, 0.02, 4, 2), spikeLampeMat);
  lampe.position.set(0, 0.33, 0);
  const griff = new THREE.Mesh(rundKasten(0.26, 0.05, 0.05, 0.02, 3, 2), spikeMat);
  griff.position.y = 0.34;
  spikeKoerper.add(k, lampe, griff);
  spikeKoerper.lampe = lampe;
})();
spikeKoerper.visible = false;
szene.add(spikeKoerper);
const spikeLicht = new THREE.PointLight(0xff4a3a, 0, 9, 2);
szene.add(spikeLicht);

function spikePlaetzeSetzen() {
  const orte = KARTEN[karteName].spikePlaetze;
  spikePlaetze.forEach((p, i) => {
    p.x = orte[i].x; p.z = orte[i].z;
    p.gruppe.position.set(p.x, 0, p.z);
  });
}

function spikeZuruecksetzen() {
  SPIKE.gelegt = false; SPIKE.zeit = 0; SPIKE.legen = 0;
  SPIKE.entschaerfen = 0; SPIKE.platz = null; SPIKE.gewonnen = false;
  spikeKoerper.visible = false;
  spikeLicht.intensity = 0;
  const an = (modus === 'bombe');
  spikePlaetze.forEach(p => { p.gruppe.visible = an; });
  if (an) spikePlaetzeSetzen();
  spikeBalkenAus();
}

function spikeLegen(platz) {
  SPIKE.gelegt = true;
  SPIKE.platz = platz;
  SPIKE.zeit = SPIKE_UHR;
  SPIKE.legen = 0;
  spikeKoerper.position.set(platz.x, 0, platz.z);
  spikeKoerper.visible = true;
  spikePlaetze.forEach(p => { p.gruppe.visible = (p === platz); });
  klangGelegt();
  // Ab jetzt wird es ernst: mehr Wächter
  nochZuSchicken = 99;
}

function spikeAktualisieren(dt) {
  if (modus !== 'bombe' || !laeuft) return;

  if (!SPIKE.gelegt) {
    // In welchem Kreis stehe ich?
    SPIKE.naheDran = null;
    for (const p of spikePlaetze) {
      if (Math.hypot(spieler.pos.x - p.x, spieler.pos.z - p.z) < 2.6) { SPIKE.naheDran = p; break; }
    }
    if (SPIKE.naheDran && tasten['KeyF'] && spieler.amBoden) {
      SPIKE.legen += dt;
      if (SPIKE.legen >= SPIKE_LEGEN) spikeLegen(SPIKE.naheDran);
      else spikeBalken('Bombe wird gelegt', SPIKE.legen / SPIKE_LEGEN, false);
    } else {
      SPIKE.legen = Math.max(0, SPIKE.legen - dt * 2);
      if (SPIKE.naheDran) spikeBalken('Halte F, um die Bombe zu legen', 0, false);
      else spikeBalkenAus();
    }
    el.uhr.textContent = 'Bombe legen';
    return;
  }

  // Gelegt: Uhr läuft, Lampe blinkt schneller je knapper die Zeit
  SPIKE.zeit -= dt;
  const eile = 1 - Math.max(0, SPIKE.zeit) / SPIKE_UHR;
  const takt = Math.sin(weltZeit * (6 + eile * 22));
  spikeKoerper.lampe.material.color.setHex(takt > 0 ? 0xff6a4a : 0x3a1a16);
  spikeLicht.position.set(spikeKoerper.position.x, 0.5, spikeKoerper.position.z);
  spikeLicht.intensity = takt > 0 ? 2.2 : 0.2;
  el.uhr.textContent = Math.max(0, SPIKE.zeit).toFixed(1);

  // Entschärfen die Wächter gerade?
  let arbeitet = 0;
  for (const w of waechter) if (w.gruppe.visible && !w.tot && w.zustand === WZ.ENTSCHAERFEN) arbeitet++;
  if (arbeitet > 0) {
    SPIKE.entschaerfen += dt;
    spikeBalken('Ein Wächter entschärft die Bombe', SPIKE.entschaerfen / SPIKE_ENTSCHAERFEN, true);
    if (SPIKE.entschaerfen >= SPIKE_ENTSCHAERFEN) { SPIKE.gewonnen = false; besiegt = true; rundeBeenden(); return; }
  } else if (SPIKE.entschaerfen > 0) {
    SPIKE.entschaerfen = Math.max(0, SPIKE.entschaerfen - dt * 1.5);
    if (SPIKE.entschaerfen <= 0) spikeBalkenAus(); else spikeBalken('Entschärfung unterbrochen', SPIKE.entschaerfen / SPIKE_ENTSCHAERFEN, true);
  }

  if (SPIKE.zeit <= 0) { SPIKE.gewonnen = true; besiegt = false; rundeBeenden(); }
}

function spikeBalken(text, anteil, rot) {
  const b = document.getElementById('spike-balken');
  b.hidden = false;
  document.getElementById('spike-text').textContent = text;
  const f = document.getElementById('spike-fuell');
  f.style.transform = 'scaleX(' + Math.max(0, Math.min(1, anteil)) + ')';
  f.classList.toggle('rot', !!rot);
}
function spikeBalkenAus() {
  const b = document.getElementById('spike-balken');
  if (b) b.hidden = true;
}

/* ---------- 7. DER GAME LOOP --------------------------------------
   Diese Funktion läuft etwa 60 Mal pro Sekunde. dt ist die Zeit seit
   dem letzten Durchlauf – damit rechnen wir alles.
------------------------------------------------------------------- */
const uhr = new THREE.Clock();
let weltZeit = 0;

function schleife() {
  // VR: die Schleife startet jetzt renderer.setAnimationLoop – das läuft am Bildschirm und in der Brille
  const dt = Math.min(0.05, uhr.getDelta());
  weltZeit += dt;
  VR.eingabe(dt);

  const imDuell = (modus === 'duell');
  if (laeuft && imDuell) duellAktualisieren(dt);
  else if (laeuft) spielerBewegen(dt);
  else if (!VR.aktiv) {
    // Im Menü schwebt die Kamera langsam durch die Halle
    kamera.position.set(Math.sin(weltZeit * 0.14) * 2.5, 2.1, 11);
    kamera.rotation.set(-0.06, Math.sin(weltZeit * 0.1) * 0.16, 0);
  }

  if (!imDuell) {
  // Rückstoß klingt ab – nach oben und zur Seite
  rueckstossNicken += (0 - rueckstossNicken) * Math.min(1, dt * 8);
  rueckstossGier   += (0 - rueckstossGier)   * Math.min(1, dt * 8);

  // Dauerfeuer: solange die Maustaste unten ist, wird weitergeschossen.
  // schiessen() selbst achtet darauf, dass zwischen zwei Schüssen genug
  // Zeit vergangen ist – hier muss man sich darum nicht kümmern.
  if (maustasteUnten && laeuft) schiessen();

  // Nach kurzer Feuerpause fängt das Sprühmuster wieder von vorn an
  seitLetztemSchuss += dt;
  if (seitLetztemSchuss > 0.4) schussIndex = 0;

  // Mündungsfeuer erlischt sehr schnell
  if (muendungsfeuer.material.opacity > 0) {
    muendungsfeuer.material.opacity = Math.max(0, muendungsfeuer.material.opacity - dt * 22);
    blitzLicht.intensity = Math.max(0, blitzLicht.intensity - dt * 70);
  }

  // Waffe: zielen, wackeln, zurückrucken
  waffenRuck += (0 - waffenRuck) * Math.min(1, dt * 11);
  if (!VR.aktiv) {   // VR: die Waffe liegt in der Hand, siehe VR.waffeAnimieren
  const ziel = zielt ? WAFFE_ZIEL : WAFFE_HUEFTE;
  const zielX = zielt ? WAFFE_ZIEL.x : waffeSeitlich(kamera);
  const wackelX = Math.sin(laufZeit * 2.4) * 0.012 * Math.min(1, spieler.tempo / 5);
  const wackelY = Math.abs(Math.cos(laufZeit * 2.4)) * 0.012 * Math.min(1, spieler.tempo / 5);
  waffe.position.x += (zielX + wackelX - waffe.position.x) * Math.min(1, dt * 14);
  waffe.position.y += (ziel.y + wackelY - waffe.position.y) * Math.min(1, dt * 14);
  waffe.position.z += (ziel.z + waffenRuck * 0.14 - waffe.position.z) * Math.min(1, dt * 18);
  waffe.rotation.x = waffenRuck * 0.18;
  }
  kern.material.color.setHex(nachladen > 0 ? 0x8d6fe0 : 0x52d6c4);

  // Nachladen
  if (nachladen > 0) {
    nachladen -= dt;
    waffe.rotation.z = Math.sin((STELL.nachladeZeit - nachladen) * 5.5) * 0.30;
    if (nachladen <= 0) { nachladen = 0; magazin = STELL.magazin; waffe.rotation.z = 0; hudMunition(); }
  }
  if (feuerSperre > 0) feuerSperre -= dt;

  // Wurfbewegung: die Armbrust kippt kurz zur Seite weg
  wurfSchwung += (0 - wurfSchwung) * Math.min(1, dt * 9);
  // Aus der Hüfte hält die Figur das Gewehr leicht schräg, damit man die
  // Seite sieht. Beim Zielen dreht es sich gerade – dann liegen Kimme und
  // Korn genau auf der Bildmitte.
  zielGrad += ((zielt ? 1 : 0) - zielGrad) * Math.min(1, dt * 14);
  if (VR.aktiv) VR.waffeAnimieren(dt);
  else {
    waffe.rotation.y = -0.15 * (1 - zielGrad) - wurfSchwung * 0.5;
    waffe.position.x += wurfSchwung * 0.05;
  }

  }
  huelsenAktualisieren(dt);
  if (wurfPause > 0) wurfPause -= dt;
  messerAktualisieren(dt);
  bombenAktualisieren(dt);
  wolkenAktualisieren(dt);
  atomAktualisieren(dt);
  if (rauchSperre > 0) rauchSperre -= dt;
  if (atomSperre > 0) { atomSperre -= dt; if (Math.ceil(atomSperre + dt) !== Math.ceil(atomSperre)) hudAtom(); }

  // Dauerfeuer bei gedrückter Maustaste? Nein – diese Armbrust ist halbautomatisch.

  // Ziele bewegen und nachwachsen lassen
  const m = MODI[modus];
  let aktiveZiele = 0;
  for (const z of ziele) { z.aktualisieren(dt, weltZeit); if (z.aktiv) aktiveZiele++; }
  for (const z of ziele) {
    if (z.aktiv || z.wartet <= 0) continue;
    z.wartet -= dt;
    if (z.wartet <= 0 && laeuft && aktiveZiele < m.aktive) {
      const belegt = ziele.filter(a => a.aktiv).map(a => a.stelle);
      const moeglich = SOCKEL.filter(s => belegt.indexOf(s) === -1);
      z.einblenden(moeglich[Math.floor(Math.random() * moeglich.length)] || z.stelle);
      aktiveZiele++;
    }
  }

  staubAktualisieren(dt);

  // Die Wächter denken und laufen
  if (!imDuell) {
    for (const w of waechter) w.aktualisieren(dt);
    waechterNachschieben(dt);
  spikeAktualisieren(dt);
  }

  // Panzerung erholt sich, wenn man ein paar Sekunden nicht getroffen wurde
  if (laeuft && !imDuell) anleitung.pruefen(dt);
  if (laeuft && !imDuell && spieler.leben > 0) {
    seitSchaden += dt;
    if (seitSchaden > 4 && spieler.leben < 100) {
      spieler.leben = Math.min(100, spieler.leben + dt * 9);
      hudLeben();
    }
  }

  // Fackeln flackern
  for (const f of fackeln) {
    const flacker = 0.8 + Math.sin(weltZeit * 9 + f.phase) * 0.12 + Math.random() * 0.16;
    f.licht.intensity = 1.6 * flacker;
    f.flamme.scale.set(0.9 + flacker * 0.2, 0.85 + flacker * 0.35, 0.9 + flacker * 0.2);
    f.glanz.scale.setScalar(2.1 + flacker * 0.6);
  }

  // Leuchtspuren ausblenden
  for (const s of spuren) {
    if (s.leben > 0) {
      s.leben -= dt;
      s.linie.material.opacity = Math.max(0, s.leben / 0.09) * 0.85;
    }
  }

  // Funken fliegen und fallen
  for (const f of funkenTeile) {
    if (f.leben <= 0) { if (f.mesh.visible) f.mesh.visible = false; continue; }
    f.leben -= dt;
    f.geschw.y -= 9 * dt;
    f.mesh.position.addScaledVector(f.geschw, dt);
    f.mesh.material.opacity = Math.max(0, f.leben / 0.6);
    f.mesh.rotation.x += dt * 8; f.mesh.rotation.y += dt * 6;
    if (f.leben <= 0) f.mesh.visible = false;
  }

  // Uhr im Zeitmodus
  if (laeuft && m.zeit > 0) {
    restzeit -= dt;
    if (restzeit <= 0) { restzeit = 0; rundeBeenden(); }
    el.uhr.textContent = restzeit.toFixed(1);
  } else if (laeuft && modus === 'praezision') {
    el.uhr.textContent = uebrig + ' übrig';
  } else if (laeuft && modus === 'waechter') {
    el.uhr.textContent = (MODI.waechter.gegner - ausgeschaltet) + ' übrig';
  } else if (laeuft && modus === 'bombe') {
    /* die Uhr setzt spikeAktualisieren */
  } else if (laeuft) {
    el.uhr.textContent = '∞';
  }

  // Die Serie verfällt, wenn zwei Sekunden lang nichts getroffen wird
  if (laeuft && serie > 0 && weltZeit - letzterTreffer > 2) {
    serie = 0;
    el.serie.classList.remove('an');
  }

  if (imDuell && laeuft) { duellZeichnen(); return; }
  kreuzAktualisieren();
  VR.vorDemZeichnen(dt);
  renderer.render(szene, kamera);
}

/* ---------- Menü, Start, Auswertung -------------------------------- */
const ebene = document.getElementById('ebene');
const modiBehaelter = document.getElementById('modi');
const startKnopf = document.getElementById('start-knopf');
const untertitel = document.getElementById('untertitel');
const auswertungBereich = document.getElementById('auswertung-bereich');
const auswertung = document.getElementById('auswertung');
const rekordHinweis = document.getElementById('rekord-hinweis');

function modiZeichnen() {
  modiBehaelter.innerHTML = '';
  Object.entries(MODI).forEach(([schluessel, m]) => {
    const b = document.createElement('button');
    b.className = 'modus' + (schluessel === modus ? ' gewaehlt' : '');
    b.type = 'button';
    const best = bestwerte[schluessel];
    b.innerHTML = '<strong></strong><span></span><span class="rekord"></span>';
    b.querySelector('strong').textContent = m.name;
    b.querySelector('span').textContent = m.kurz;
    b.querySelector('.rekord').textContent = best
      ? (schluessel === 'praezision' ? 'Beste Quote ' + best + '%' : 'Rekord ' + best + ' Punkte')
      : 'noch kein Rekord';
    b.addEventListener('click', () => { modus = schluessel; modiZeichnen(); untertitelSetzen(); });
    modiBehaelter.appendChild(b);
  });
}
const KARTEN_TEXT = {
  halle: ['Runenhalle', 'Dunkler Tempel unter der Erde. Fackellicht, ein Lichtschacht, wenig Deckung.'],
  lager: ['Lagerhalle', 'Große helle Halle voller Kisten und Regale. Viel Deckung, lange Sichtachsen.']
};
function kartenZeichnen() {
  const behaelter = document.getElementById('karten');
  behaelter.innerHTML = '';
  Object.keys(KARTEN_TEXT).forEach(schluessel => {
    const b = document.createElement('button');
    b.className = 'modus' + (schluessel === karteName ? ' gewaehlt' : '');
    b.type = 'button';
    b.innerHTML = '<strong></strong><span></span>';
    b.querySelector('strong').textContent = KARTEN_TEXT[schluessel][0];
    b.querySelector('span').textContent = KARTEN_TEXT[schluessel][1];
    b.addEventListener('click', () => {
      karteName = schluessel;
      karteWaehlen(schluessel);
      kartenZeichnen();
    });
    behaelter.appendChild(b);
  });
}

function steuerungUmschalten() {
  const duell = (modus === 'duell');
  document.getElementById('duell-tasten').hidden = !duell;
  document.getElementById('einzel-tasten').hidden = duell;
  document.getElementById('steuerung-titel').textContent = duell ? 'Steuerung für zwei Spieler' : 'Steuerung';
  document.getElementById('maus-hinweis').style.display = duell ? 'none' : '';
  startKnopf.textContent = duell ? 'Duell starten' : 'Halle betreten';
}

function untertitelSetzen() {
  steuerungUmschalten();
  if (modus === 'duell') {
    untertitel.textContent = 'Zwei Spieler an einer Tastatur. Der linke Bildschirm gehört Spieler 1, '
      + 'der rechte Spieler 2. Gedreht wird mit Tasten, nicht mit der Maus. '
      + 'Wer zuerst sieben Ausschaltungen hat, gewinnt.';
    return;
  }
  untertitel.textContent =
    'Unter dem Tempel üben die Bogenwachen. Auf den Sockeln schweben Runensteine: ' +
    'ein Treffer auf den Stein bringt ' + STELL.punkteStein + ' Punkte, ' +
    'der kleine leuchtende Kern darüber ' + STELL.punkteKern + '. ' +
    'Mit E wirfst du ein Messer – schwerer zu treffen, dafür ' + STELL.messerStein + ' und ' + STELL.messerKern + ' Punkte.';
}

function auswertungZeigen() {
  const versuche = stat.schuesse + stat.wuerfe;
  const quote = versuche ? Math.round(stat.treffer / versuche * 100) : 0;
  const kernquote = stat.treffer ? Math.round(stat.kerne / stat.treffer * 100) : 0;
  const wert = modus === 'praezision' ? quote : punkte;
  const alt = bestwerte[modus] || 0;
  const neuerRekord = wert > alt && versuche > 0 && !besiegt;
  if (neuerRekord) { bestwerte[modus] = wert; bestwerteSichern(); }

  auswertung.innerHTML = '';
  if (modus === 'duell' && duellant1) {
    const q = d => d.schuesse ? Math.round(d.treffer / d.schuesse * 100) + '%' : '–';
    const kacheln2 = [
      ['Spieler 1', duellant1.punkte, duellSieger === duellant1],
      ['Quote P1', q(duellant1), false],
      ['Schüsse P1', duellant1.schuesse, false],
      ['Spieler 2', duellant2.punkte, duellSieger === duellant2],
      ['Quote P2', q(duellant2), false],
      ['Schüsse P2', duellant2.schuesse, false]
    ];
    for (const [etikett, zahl, heraus] of kacheln2) {
      const d = document.createElement('div');
      d.className = 'kachel' + (heraus ? ' heraus' : '');
      d.innerHTML = '<div class="etikett"></div><div class="zahl"></div>';
      d.querySelector('.etikett').textContent = etikett;
      d.querySelector('.zahl').textContent = zahl;
      auswertung.appendChild(d);
    }
    const a = document.getElementById('ausgang');
    a.hidden = false; a.classList.remove('verloren');
    a.textContent = duellSieger
      ? 'Spieler ' + duellSieger.nummer + ' gewinnt das Duell.'
      : 'Duell unterbrochen.';
    auswertungBereich.hidden = false;
    rekordHinweis.hidden = true;
    modiZeichnen();
    menueSichtbar(true);
    return;
  }
  const kacheln = modus === 'waechter' ? [
    ['Punkte', punkte, true],
    ['Ausgeschaltet', ausgeschaltet + ' / ' + MODI.waechter.gegner, false],
    ['Kopftreffer', stat.kerne, false],
    ['Trefferquote', quote + '%', false],
    ['Messertreffer', stat.messerTreffer, false],
    ['Schüsse', stat.schuesse, false]
  ] : [
    ['Punkte', punkte, true],
    ['Treffer', stat.treffer, false],
    ['Trefferquote', quote + '%', false],
    ['Kerntreffer', stat.kerne, false],
    ['Messertreffer', stat.messerTreffer, false],
    ['Würfe', stat.wuerfe, false],
    ['Schüsse', stat.schuesse, false]
  ];
  for (const [etikett, zahl, heraus] of kacheln) {
    const d = document.createElement('div');
    d.className = 'kachel' + (heraus ? ' heraus' : '');
    d.innerHTML = '<div class="etikett"></div><div class="zahl"></div>';
    d.querySelector('.etikett').textContent = etikett;
    d.querySelector('.zahl').textContent = zahl;
    auswertung.appendChild(d);
  }
  const ausgang = document.getElementById('ausgang');
  if (modus === 'bombe') {
    ausgang.hidden = false;
    ausgang.classList.toggle('verloren', !SPIKE.gewonnen);
    ausgang.textContent = SPIKE.gewonnen
      ? 'Die Bombe ist hochgegangen. Auftrag erfüllt.'
      : (SPIKE.entschaerfen >= SPIKE_ENTSCHAERFEN
          ? 'Ein Wächter hat die Bombe entschärft.'
          : 'Du wurdest ausgeschaltet, bevor die Zeit um war.');
  } else if (modus === 'waechter') {
    ausgang.hidden = false;
    ausgang.classList.toggle('verloren', besiegt);
    ausgang.textContent = besiegt
      ? 'Deine Panzerung hat aufgegeben. ' + ausgeschaltet + ' von ' + MODI.waechter.gegner + ' Wächtern lagen schon am Boden.'
      : 'Die Kammer ist gesichert. Alle Wächter stillgelegt.';
  } else {
    ausgang.hidden = true;
  }
  auswertungBereich.hidden = false;
  rekordHinweis.hidden = !neuerRekord;
  modiZeichnen();
  menueSichtbar(true);
}

function menueSichtbar(sichtbar) {
  ebene.classList.toggle('aus', !sichtbar);
  document.body.classList.toggle('menue', sichtbar);
}

startKnopf.addEventListener('click', () => {
  audioStarten();
  menueSichtbar(false);
  auswertungBereich.hidden = true;
  rundeStarten();
  if (modus !== 'duell') leinwand.requestPointerLock();
});

// Wenn die Maus freigegeben wird (Esc), wird pausiert
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== leinwand && laeuft) {
    laeuft = false;
    menueSichtbar(true);
    startKnopf.textContent = 'Weiter üben';
  }
});

// Mausempfindlichkeit
const sens = document.getElementById('sens');
const sensWert = document.getElementById('sens-wert');
sens.addEventListener('input', () => {
  empfindlichkeit = sens.value / 100;
  sensWert.textContent = empfindlichkeit.toFixed(2);
});

// Lernkarte auf- und zuklappen
const lernSchalter = document.getElementById('lern-schalter');
const lernkarte = document.getElementById('lernkarte');
lernSchalter.addEventListener('click', () => {
  const auf = lernkarte.hidden;
  lernkarte.hidden = !auf;
  lernSchalter.setAttribute('aria-expanded', String(auf));
  lernSchalter.textContent = auf ? 'Lernkarte schließen' : 'Lernkarte: Was steckt im Code?';
});

// Hinweis für Geräte ohne Maus
if (!('onpointerlockchange' in document) || matchMedia('(pointer: coarse)').matches) {
  document.getElementById('maus-hinweis').innerHTML =
    '<span class="warnung">Dieses Spiel braucht Tastatur und Maus.</span> ' +
    'Auf Handy oder Tablet lässt es sich nicht steuern.';
}

karteWaehlen('halle');
kartenZeichnen();
document.getElementById('emblem').src = BILDER.emblem;
document.body.classList.add('menue');
modiZeichnen();
untertitelSetzen();
hudMunition();
hudStatistik();
hudRauch();
VR.einrichten();
renderer.setAnimationLoop(schleife);
