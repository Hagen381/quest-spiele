/* ==================================================================
   RUNENHALLE VR – die WebXR-Schicht für die Meta Quest 3S
   ------------------------------------------------------------------
   Wird VOR spiel.js geladen. spiel.js ruft an ein paar Stellen VR.xyz()
   auf; solange keine VR-Sitzung läuft (VR.aktiv === false), tun diese
   Aufrufe nichts, und das Spiel am Bildschirm bleibt genau wie vorher.

   In VR gilt:
   - Der Kopf ist die Kamera. Kamera und Controller hängen an einem
     "Rig" (Gestell), das wir durch die Halle schieben und drehen.
   - Die Waffe liegt in der rechten Hand, gezielt wird mit der Hand.
   - Rückstoß bewegt nur die Waffe und den Schuss, nie den Blick.
   - Anzeigen hängen als Tafeln im Raum statt als HTML über dem Bild.
   ================================================================== */
const VR = (function () {
  const V = {
    aktiv: false,
    stick: { vor: 0, seit: 0 },          // linker Stick, -1..1
    koerperSchritt: { x: 0, z: 0 },      // wie weit man sich seit dem letzten Bild körperlich bewegt hat
    linkeHand: null, rechteHand: null,   // Stellvertreter mit getWorldDirection/getWorldPosition
    tat: { gehen: false, drehen: false }
  };

  /* Stellschrauben für VR */
  const VS = {
    drehSchritt: Math.PI / 6,        // 30 Grad pro Stick-Ausschlag
    totzone: 0.18,
    waffeOrt: new THREE.Vector3(0, 0.035, 0.09),   // Lage der Waffe in der rechten Hand
    hudAbstand: 1.0,
    menueAbstand: 1.7,
    streuungFaktor: 0.6              // mit der echten Hand zielt man ohnehin unruhiger
  };

  let sitzung = null, rig = null;
  const hand = { links: null, rechts: null };          // Controller-Gruppen (Zielstrahl-Raum)
  const knoepfeVorher = { links: [], rechts: [] };
  let rigGier = 0, hoehenAusgleich = 0, kalibrierenIn = 0;
  let drehGesperrt = false, sprint = false;
  const letzterKopf = new THREE.Vector3(); let kopfGueltig = false;
  let ebenenRepariert = false;
  let schrittBisher = null;          // Anleitung vom Bildschirm, wird in VR getauscht
  let ergebnisDa = false;

  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

  /* ---------- Hilfen ---------------------------------------------- */
  function handVon(seite) { return hand[seite] || hand.rechts || hand.links; }
  function stellvertreter(seite) {
    return {
      getWorldDirection(v) {
        const c = handVon(seite);
        if (!c) return kamera.getWorldDirection(v);
        c.getWorldQuaternion(_q);
        return v.set(0, 0, -1).applyQuaternion(_q);
      },
      getWorldPosition(v) {
        const c = handVon(seite);
        return c ? c.getWorldPosition(v) : kamera.getWorldPosition(v);
      }
    };
  }
  V.linkeHand = stellvertreter('links');
  V.rechteHand = stellvertreter('rechts');

  V.ruetteln = function (seite, staerke, ms) {
    if (!sitzung) return;
    for (const q of sitzung.inputSources) {
      if (seite !== 'beide' && q.handedness !== (seite === 'links' ? 'left' : 'right')) continue;
      const a = q.gamepad && q.gamepad.hapticActuators && q.gamepad.hapticActuators[0];
      if (a && a.pulse) a.pulse(staerke, ms);
    }
  };

  function leinwandTafel(breite, hoehe, pxB, pxH) {
    const c = document.createElement('canvas');
    c.width = pxB; c.height = pxH;
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(breite, hoehe),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    m.renderOrder = 1000;
    m.frustumCulled = false;
    return { c, g: c.getContext('2d'), t, m };
  }
  function rundRechteck(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function umbrechen(g, text, x, y, breite, zeile) {
    const woerter = String(text).split(' ');
    let z = '';
    for (const w of woerter) {
      const probe = z ? z + ' ' + w : w;
      if (g.measureText(probe).width > breite && z) { g.fillText(z, x, y); y += zeile; z = w; }
      else z = probe;
    }
    if (z) { g.fillText(z, x, y); y += zeile; }
    return y;
  }
  const FARBE = {
    tief: '#0a0d14', stein: '#171c28', steinAlt: '#232a3a', kante: '#39415a', pergament: '#ece2cf',
    gedaempft: '#9aa0b4', fackel: '#f0a64b', arkan: '#8d6fe0', rune: '#52d6c4', blut: '#d9544e'
  };
  const SCHRIFT = { titel: 'Cinzel, Georgia, serif', text: 'Barlow, system-ui, sans-serif', zahl: '"IBM Plex Mono", ui-monospace, monospace' };

  /* ---------- Anzeige vor dem Gesicht (HUD) -------------------------- */
  let hud = null, meldung = null, hudSchluessel = '', meldungSchluessel = '';
  function hudBauen() {
    hud = leinwandTafel(0.86, 0.13, 1536, 232);
    hud.m.position.set(0, -0.34, -VS.hudAbstand);
    hud.m.rotation.x = 0.32;
    meldung = leinwandTafel(0.78, 0.11, 1408, 198);
    meldung.m.position.set(0, 0.27, -VS.hudAbstand);
    meldung.m.rotation.x = -0.25;
    hud.m.visible = meldung.m.visible = false;
  }
  function hudZeichnen() {
    const m = MODI[modus];
    const uhrText = el.uhr.textContent;
    const leben = Math.ceil(Math.max(0, spieler.leben));
    const atom = atomSperre <= 0 ? 'bereit' : Math.ceil(atomSperre) + 's';
    const schluessel = [punkte, uhrText, leben, magazin, nachladen > 0, atom, sprint, m.name].join('|');
    if (schluessel === hudSchluessel) return;
    hudSchluessel = schluessel;
    const { g, c, t } = hud;
    g.clearRect(0, 0, c.width, c.height);
    rundRechteck(g, 4, 4, c.width - 8, c.height - 8, 40);
    g.fillStyle = 'rgba(10,13,20,0.72)'; g.fill();
    g.lineWidth = 4; g.strokeStyle = FARBE.kante; g.stroke();
    const etikett = (text, x, y, ausr) => { g.textAlign = ausr || 'left'; g.fillStyle = FARBE.gedaempft; g.font = '600 30px ' + SCHRIFT.text; g.fillText(text.toUpperCase(), x, y); };
    const wert = (text, x, y, farbe, groesse, ausr) => { g.textAlign = ausr || 'left'; g.fillStyle = farbe; g.font = '600 ' + (groesse || 78) + 'px ' + SCHRIFT.zahl; g.fillText(text, x, y); };
    // Punkte
    etikett('Punkte', 60, 76); wert(String(punkte), 60, 170, FARBE.fackel);
    // Modus und Uhr in der Mitte
    g.textAlign = 'center'; g.fillStyle = FARBE.gedaempft; g.font = '500 32px ' + SCHRIFT.titel;
    g.fillText(m.name.toUpperCase(), 768, 70);
    wert(uhrText, 768, 170, FARBE.rune, 80, 'center');
    // Leben
    etikett('Panzerung', 1010, 76);
    const anteil = Math.max(0, spieler.leben) / 100;
    rundRechteck(g, 1010, 104, 230, 34, 17); g.fillStyle = FARBE.steinAlt; g.fill();
    if (anteil > 0) { rundRechteck(g, 1010, 104, Math.max(34, 230 * anteil), 34, 17); g.fillStyle = anteil > 0.5 ? FARBE.rune : (anteil > 0.25 ? FARBE.fackel : FARBE.blut); g.fill(); }
    wert(String(leben), 1010, 196, FARBE.pergament, 44);
    g.fillStyle = FARBE.gedaempft; g.font = '500 28px ' + SCHRIFT.text; g.textAlign = 'left';
    g.fillText('Atom ' + atom + (sprint ? '  ·  Sprint' : ''), 1112, 194);
    // Munition
    etikett('Magazin', 1476, 76, 'right');
    wert(nachladen > 0 ? '··' : String(magazin).padStart(2, '0'), 1476, 170, magazin === 0 ? FARBE.blut : FARBE.pergament, 84, 'right');
    if (magazin === 0 && nachladen <= 0) { g.fillStyle = FARBE.blut; g.font = '600 28px ' + SCHRIFT.text; g.textAlign = 'right'; g.fillText('Nachladen: B', 1476, 210); }
    t.needsUpdate = true;
  }
  function meldungZeichnen() {
    // Was steht gerade an? Anleitung, Bomben-Balken oder Serie.
    const tut = document.getElementById('tut0');
    const spike = document.getElementById('spike-balken');
    let kopf = '', text = '', anteil = -1, gruen = false, rot = false;
    if (spike && !spike.hidden) {
      text = document.getElementById('spike-text').textContent.replace('Halte F', 'Halte den rechten Griff');
      const f = document.getElementById('spike-fuell');
      const mm = /scaleX\(([\d.]+)\)/.exec(f.style.transform || '');
      anteil = mm ? parseFloat(mm[1]) : 0;
      rot = f.classList.contains('rot');
    } else if (tut && !tut.hidden && !tut.classList.contains('weg')) {
      kopf = Array.from(tut.querySelectorAll('.anl-tasten kbd')).map(k => k.textContent).join(' · ');
      text = tut.querySelector('.anl-text').textContent;
      gruen = tut.classList.contains('geschafft');
    } else if (el.serie.classList.contains('an')) {
      text = el.serie.textContent;
    }
    const schluessel = [kopf, text, anteil.toFixed(2), gruen, rot].join('|');
    meldung.m.visible = !!text && V.aktiv && laeuft;
    if (schluessel === meldungSchluessel) return;
    meldungSchluessel = schluessel;
    const { g, c, t } = meldung;
    g.clearRect(0, 0, c.width, c.height);
    if (!text) { t.needsUpdate = true; return; }
    rundRechteck(g, 4, 4, c.width - 8, c.height - 8, 36);
    g.fillStyle = 'rgba(10,13,20,0.78)'; g.fill();
    g.lineWidth = 5; g.strokeStyle = gruen ? FARBE.rune : (rot ? FARBE.blut : FARBE.fackel); g.stroke();
    g.textAlign = 'center';
    if (kopf) { g.fillStyle = FARBE.fackel; g.font = '600 44px ' + SCHRIFT.text; g.fillText(kopf, 704, 72); }
    g.fillStyle = gruen ? FARBE.rune : FARBE.pergament; g.font = '600 56px ' + SCHRIFT.text;
    g.fillText(text, 704, kopf ? 150 : (anteil >= 0 ? 92 : 118));
    if (anteil >= 0) {
      rundRechteck(g, 204, 126, 1000, 30, 15); g.fillStyle = FARBE.steinAlt; g.fill();
      rundRechteck(g, 204, 126, Math.max(30, 1000 * anteil), 30, 15); g.fillStyle = rot ? FARBE.blut : FARBE.fackel; g.fill();
    }
    t.needsUpdate = true;
  }

  /* ---------- Das Menü als Tafel im Raum ------------------------------ */
  let tafel = null, knoepfe = [], schwebt = null, tafelSchluessel = '';
  const zeiger = { linie: null, punkt: null };
  const tafelStrahl = new THREE.Raycaster();
  const TB = 1600, TH = 1100;
  function tafelBauen() {
    tafel = leinwandTafel(1.6, 1.1, TB, TH);
    tafel.m.material.depthTest = true;
    tafel.m.visible = false;
    szene.add(tafel.m);
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    zeiger.linie = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xf0a64b, transparent: true, opacity: 0.8, toneMapped: false }));
    zeiger.linie.visible = false;
    zeiger.punkt = schimmer(0xffb356, 0.05);
    zeiger.punkt.material.depthTest = false;
    zeiger.punkt.renderOrder = 1001;
    zeiger.punkt.visible = false;
    szene.add(zeiger.punkt);
  }
  const VR_MODI = ['frei', 'jagd', 'waechter', 'bombe', 'praezision'];
  const STEUERUNG = [
    ['Linker Stick', 'laufen'], ['Linken Stick drücken', 'rennen'], ['Rechter Stick', 'drehen (30°)'],
    ['Trigger rechts', 'schießen (halten)'], ['B', 'nachladen'], ['A', 'springen'],
    ['Trigger links', 'Messer werfen'], ['Griff links', 'Rauchbombe'], ['X', 'Atombombe'],
    ['Griff rechts', 'Bombe legen (halten)'], ['Y', 'Pause / Menü'], ['Rechten Stick drücken', 'Größe neu messen']
  ];
  function tafelZeichnen() {
    const schluessel = [modus, karteName, schwebt, ergebnisDa, startKnopf.textContent, JSON.stringify(bestwerte)].join('|');
    if (schluessel === tafelSchluessel) return;
    tafelSchluessel = schluessel;
    const { g, t } = tafel;
    knoepfe = [];
    g.clearRect(0, 0, TB, TH);
    rundRechteck(g, 6, 6, TB - 12, TH - 12, 40);
    g.fillStyle = 'rgba(17,21,31,0.96)'; g.fill();
    g.lineWidth = 6; g.strokeStyle = FARBE.kante; g.stroke();

    g.textAlign = 'center';
    g.fillStyle = FARBE.pergament; g.font = '700 70px ' + SCHRIFT.titel;
    g.fillText('Die Runenhalle', TB / 2, 96);
    g.fillStyle = FARBE.gedaempft; g.font = '500 30px ' + SCHRIFT.text;
    g.fillText(MODI[modus].kurz.replace('mit F', 'mit dem rechten Griff'), TB / 2, 146);

    const knopf = (x, y, w, h, aktion, gewaehlt, zeichnen) => {
      const ueber = schwebt === aktion;
      rundRechteck(g, x, y, w, h, 18);
      g.fillStyle = gewaehlt ? 'rgba(240,166,75,0.16)' : (ueber ? FARBE.steinAlt : FARBE.stein); g.fill();
      g.lineWidth = gewaehlt || ueber ? 4 : 2; g.strokeStyle = gewaehlt ? FARBE.fackel : (ueber ? FARBE.pergament : FARBE.kante); g.stroke();
      zeichnen(x, y, w, h);
      knoepfe.push({ x, y, w, h, aktion });
    };
    const ueberschrift = (text, x, y) => { g.textAlign = 'left'; g.fillStyle = FARBE.gedaempft; g.font = '600 26px ' + SCHRIFT.text; g.fillText(text.toUpperCase(), x, y); };

    // Linke Spalte: Übung, Karte, Start
    ueberschrift('Übung wählen', 50, 210);
    VR_MODI.forEach((k, i) => {
      const best = bestwerte[k];
      knopf(50, 226 + i * 102, 720, 90, 'modus:' + k, modus === k, (x, y) => {
        g.textAlign = 'left'; g.fillStyle = FARBE.pergament; g.font = '600 38px ' + SCHRIFT.text; g.fillText(MODI[k].name, x + 26, y + 56);
        g.textAlign = 'right'; g.fillStyle = FARBE.gedaempft; g.font = '500 26px ' + SCHRIFT.text;
        g.fillText(best ? (k === 'praezision' ? 'Beste Quote ' + best + '%' : 'Rekord ' + best) : 'noch kein Rekord', x + 694, y + 54);
      });
    });
    ueberschrift('Karte', 50, 768);
    Object.keys(KARTEN_TEXT).forEach((k, i) => {
      knopf(50 + i * 368, 784, 352, 86, 'karte:' + k, karteName === k, (x, y, w) => {
        g.textAlign = 'center'; g.fillStyle = FARBE.pergament; g.font = '600 36px ' + SCHRIFT.text; g.fillText(KARTEN_TEXT[k][0], x + w / 2, y + 54);
      });
    });
    knopf(50, 920, 470, 120, 'start', false, (x, y, w) => {
      rundRechteck(g, x, y, w, 120, 18); g.fillStyle = schwebt === 'start' ? '#ffbe6b' : FARBE.fackel; g.fill();
      g.textAlign = 'center'; g.fillStyle = FARBE.tief; g.font = '700 46px ' + SCHRIFT.titel;
      g.fillText(laeuftPausiert() ? 'Neu starten' : 'Halle betreten', x + w / 2, y + 76);
    });
    knopf(540, 920, 230, 120, 'verlassen', false, (x, y, w) => {
      g.textAlign = 'center'; g.fillStyle = FARBE.pergament; g.font = '600 32px ' + SCHRIFT.text;
      g.fillText('VR verlassen', x + w / 2, y + 72);
    });

    // Rechte Spalte: Auswertung, Steuerung
    let y = 210;
    if (ergebnisDa) {
      ueberschrift('Auswertung', 830, y);
      const kacheln = Array.from(auswertung.children).slice(0, 6);
      kacheln.forEach((k, i) => {
        const x = 830 + (i % 3) * 244, ky = y + 16 + Math.floor(i / 3) * 124;
        const heraus = k.classList.contains('heraus');
        rundRechteck(g, x, ky, 230, 112, 16);
        g.fillStyle = heraus ? 'rgba(240,166,75,0.14)' : FARBE.stein; g.fill();
        g.lineWidth = 2; g.strokeStyle = heraus ? FARBE.fackel : FARBE.kante; g.stroke();
        g.textAlign = 'left'; g.fillStyle = FARBE.gedaempft; g.font = '600 22px ' + SCHRIFT.text;
        g.fillText(k.querySelector('.etikett').textContent.toUpperCase(), x + 18, ky + 36);
        g.fillStyle = heraus ? FARBE.fackel : FARBE.pergament; g.font = '600 44px ' + SCHRIFT.zahl;
        g.fillText(k.querySelector('.zahl').textContent, x + 18, ky + 90);
      });
      y += 16 + Math.ceil(kacheln.length / 3) * 124 + 30;
      const ausgang = document.getElementById('ausgang');
      g.textAlign = 'left'; g.font = '600 30px ' + SCHRIFT.text;
      if (!ausgang.hidden) { g.fillStyle = ausgang.classList.contains('verloren') ? FARBE.blut : FARBE.rune; y = umbrechen(g, ausgang.textContent, 830, y, 720, 38); }
      if (!rekordHinweis.hidden) { g.fillStyle = FARBE.fackel; g.font = '700 34px ' + SCHRIFT.titel; g.fillText('Neuer Rekord', 830, y + 4); y += 44; }
      y += 20;
    }
    ueberschrift('Steuerung', 830, Math.max(y, ergebnisDa ? y : 210));
    let sy = Math.max(y, 210) + 44;
    // Nach einer Runde ist weniger Platz: dann nur so viele Zeilen, wie gut lesbar passen
    const hoehe = ergebnisDa ? 42 : Math.min(56, (TH - 40 - sy) / STEUERUNG.length);
    STEUERUNG.forEach(([taste, was], i) => {
      const zy = sy + i * hoehe;
      if (zy > TH - 30) return;
      g.textAlign = 'left'; g.fillStyle = FARBE.fackel; g.font = '600 ' + Math.round(hoehe * 0.5) + 'px ' + SCHRIFT.text; g.fillText(taste, 830, zy);
      g.fillStyle = FARBE.pergament; g.font = '500 ' + Math.round(hoehe * 0.5) + 'px ' + SCHRIFT.text; g.fillText(was, 1210, zy);
    });
    t.needsUpdate = true;
  }
  function laeuftPausiert() { return !laeuft && startKnopf.textContent === 'Weiter üben'; }

  function tafelOeffnen() {
    // Die Tafel erscheint vor dem Kopf, auf Augenhöhe, und schaut einen an
    kamera.getWorldPosition(_v);
    kamera.getWorldDirection(_v2); _v2.y = 0;
    if (_v2.lengthSq() < 1e-4) _v2.set(0, 0, -1);
    _v2.normalize();
    tafel.m.position.copy(_v).addScaledVector(_v2, VS.menueAbstand);
    tafel.m.position.y = _v.y - 0.05;
    tafel.m.lookAt(_v.x, tafel.m.position.y, _v.z);
    tafel.m.visible = true;
    tafelSchluessel = '';
    tafelZeichnen();
  }
  function tafelSchliessen() {
    tafel.m.visible = false;
    zeiger.linie.visible = zeiger.punkt.visible = false;
    schwebt = null;
  }
  function tafelZeigen(dt) {
    const c = hand.rechts || hand.links;
    if (!c) { zeiger.linie.visible = zeiger.punkt.visible = false; return; }
    c.getWorldPosition(_v);
    c.getWorldQuaternion(_q);
    _v2.set(0, 0, -1).applyQuaternion(_q);
    tafelStrahl.set(_v, _v2);
    const t = tafelStrahl.intersectObject(tafel.m, false)[0];
    let neu = null, laenge = 3;
    if (t && t.uv) {
      laenge = t.distance;
      const px = t.uv.x * TB, py = (1 - t.uv.y) * TH;
      const k = knoepfe.find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
      neu = k ? k.aktion : null;
      zeiger.punkt.position.copy(t.point);
      zeiger.punkt.visible = true;
    } else zeiger.punkt.visible = false;
    if (neu !== schwebt) { schwebt = neu; if (neu) V.ruetteln(c === hand.rechts ? 'rechts' : 'links', 0.15, 15); }
    // Die Linie hängt am Controller, ihre Länge ist der Abstand zur Tafel
    if (zeiger.linie.parent !== c) c.add(zeiger.linie);
    zeiger.linie.scale.z = laenge;
    zeiger.linie.visible = true;
    tafelZeichnen();
  }
  function tafelKlick() {
    if (!schwebt) return;
    const [art, wert] = schwebt.split(':');
    klangSchritt();
    if (art === 'modus') { modus = wert; modiZeichnen(); untertitelSetzen(); }
    else if (art === 'karte') { karteName = wert; karteWaehlen(wert); kartenZeichnen(); }
    else if (art === 'start') rundeStartenVR();
    else if (art === 'verlassen') { if (sitzung) sitzung.end(); }
    tafelSchluessel = '';
  }

  function rundeStartenVR() {
    if (modus === 'duell') modus = 'frei';
    menueSichtbar(false);
    auswertungBereich.hidden = true;
    ergebnisDa = false;
    rundeStarten();
    rigGier = 0;
    kopfGueltig = false;
    tafelSchliessen();
  }
  function pausieren() {
    if (!laeuft) return;
    laeuft = false;
    maustasteUnten = false;
    menueSichtbar(true);
    startKnopf.textContent = 'Weiter üben';
    tafelOeffnen();
  }
  V.rundeVorbei = function () {
    if (!V.aktiv) return;
    maustasteUnten = false;
    tastenLoesen();
    ergebnisDa = true;
    tafelOeffnen();
  };

  /* ---------- Treffer, Schaden, Blitz ---------------------------------- */
  const zahlen = [];
  function zahlenBauen() {
    for (let i = 0; i < 8; i++) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 128;
      const t = new THREE.CanvasTexture(c);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      s.renderOrder = 999; s.visible = false;
      szene.add(s);
      zahlen.push({ s, c, t, leben: 0, groesse: 1 });
    }
  }
  let zahlZeiger = 0;
  V.treffer = function (punkt, text, kopf) {
    if (!V.aktiv) return;
    V.ruetteln('rechts', kopf ? 0.9 : 0.6, kopf ? 70 : 45);
    if (!text) return;
    const z = zahlen[zahlZeiger = (zahlZeiger + 1) % zahlen.length];
    const g = z.c.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    g.textAlign = 'center'; g.font = '700 84px ' + SCHRIFT.zahl;
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, 128, 92);
    g.fillStyle = kopf ? FARBE.fackel : FARBE.rune; g.fillText(text, 128, 92);
    z.t.needsUpdate = true;
    z.s.position.copy(punkt);
    kamera.getWorldPosition(_v);
    z.groesse = Math.max(0.25, _v.distanceTo(punkt) * 0.07);
    z.leben = 0.8;
    z.s.visible = true;
  };
  function zahlenBewegen(dt) {
    for (const z of zahlen) {
      if (!z.s.visible) continue;
      z.leben -= dt;
      if (z.leben <= 0) { z.s.visible = false; continue; }
      z.s.position.y += dt * z.groesse * 0.9;
      z.s.scale.set(z.groesse, z.groesse * 0.5, 1);
      z.s.material.opacity = Math.min(1, z.leben / 0.3);
    }
  }

  let schadenKugel = null, blitzKugel = null;
  function kugelBauen(farbe) {
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12),
      new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    k.renderOrder = 998; k.visible = false; k.frustumCulled = false;
    return k;
  }
  V.schaden = function () {
    if (!V.aktiv) return;
    schadenKugel.material.opacity = Math.min(0.55, 0.22 + (100 - spieler.leben) / 260);
    schadenKugel.visible = true;
    V.ruetteln('beide', 0.8, 120);
  };
  V.blitz = function () {
    if (!V.aktiv) return;
    blitzKugel.material.opacity = 0.95;
    blitzKugel.visible = true;
    V.ruetteln('beide', 1, 400);
  };
  function kugelnBlenden(dt) {
    for (const [k, tempo] of [[schadenKugel, 2.2], [blitzKugel, 0.7]]) {
      if (!k.visible) continue;
      k.material.opacity = Math.max(0, k.material.opacity - dt * tempo);
      if (k.material.opacity <= 0) k.visible = false;
    }
  }

  /* ---------- Zielpunkt der Waffe (wie ein Rotpunkt) ------------------ */
  let zielPunkt = null;
  const zielStrahlR = new THREE.Raycaster();
  function zielPunktZeigen() {
    if (!hand.rechts || !laeuft) { zielPunkt.visible = false; return; }
    V.zielStrahl(_v, _v2);
    zielStrahlR.set(_v, _v2);
    zielStrahlR.far = 80;
    const t = zielStrahlR.intersectObjects(zielFlaechen.concat(waechterFlaechen, weltTeile), false)[0];
    if (!t) { zielPunkt.visible = false; return; }
    zielPunkt.position.copy(t.point).addScaledVector(_v2, -0.02);
    zielPunkt.scale.setScalar(Math.max(0.03, t.distance * 0.012));
    zielPunkt.visible = true;
  }

  /* ---------- Was spiel.js aufruft ------------------------------------- */
  V.zielStrahl = function (start, richtung) {
    const c = hand.rechts || hand.links;
    if (!c) { kamera.getWorldPosition(start); return kamera.getWorldDirection(richtung); }
    c.getWorldPosition(start);
    c.getWorldQuaternion(_q);
    // Der Rückstoß dreht den Schuss nach oben und zur Seite – nicht den Kopf
    _e.set(rueckstossNicken, rueckstossGier, 0);
    return richtung.set(0, 0, -1).applyEuler(_e).applyQuaternion(_q).normalize();
  };
  V.streuung = function () { return V.aktiv ? VS.streuungFaktor : 1; };
  V.blickGier = function () {
    kamera.getWorldDirection(_v);
    return Math.atan2(-_v.x, -_v.z);
  };
  V.kopfHoehe = function () {
    return Math.max(0.6, Math.min(2.2, kamera.position.y + hoehenAusgleich));
  };
  V.rigSetzen = function () {
    // Das Gestell so legen, dass der Kopf genau über spieler.pos steht
    const c = Math.cos(rigGier), s = Math.sin(rigGier);
    const ox = kamera.position.x * c + kamera.position.z * s;
    const oz = -kamera.position.x * s + kamera.position.z * c;
    rig.position.set(spieler.pos.x - ox, spieler.pos.y + hoehenAusgleich, spieler.pos.z - oz);
    rig.rotation.set(0, rigGier, 0);
    gier = V.blickGier();
  };
  V.waffeAnimieren = function () {
    if (waffe.parent !== hand.rechts) return;
    waffe.position.set(VS.waffeOrt.x, VS.waffeOrt.y, VS.waffeOrt.z + waffenRuck * 0.07);
    waffe.rotation.x = rueckstossNicken + waffenRuck * 0.12;
    waffe.rotation.y = rueckstossGier;
  };

  function tastenLoesen() {
    ['Space', 'KeyF', 'ShiftLeft'].forEach(k => { tasten[k] = false; });
    sprint = false;
    V.stick.vor = V.stick.seit = 0;
  }

  /* Controller abfragen – einmal pro Bild, ganz am Anfang */
  V.eingabe = function (dt) {
    if (!V.aktiv || !sitzung) return;

    // Kopfbewegung im echten Raum seit dem letzten Bild
    const k = kamera.position;
    if (kopfGueltig) {
      const dx = k.x - letzterKopf.x, dz = k.z - letzterKopf.z;
      const c = Math.cos(rigGier), s = Math.sin(rigGier);
      V.koerperSchritt.x = dx * c + dz * s;
      V.koerperSchritt.z = -dx * s + dz * c;
    } else { V.koerperSchritt.x = V.koerperSchritt.z = 0; }
    letzterKopf.copy(k); kopfGueltig = true;

    if (kalibrierenIn > 0 && --kalibrierenIn === 0) hoeheMessen();

    const zustand = { links: null, rechts: null };
    for (const q of sitzung.inputSources) {
      if (!q.gamepad || (q.handedness !== 'left' && q.handedness !== 'right')) continue;
      zustand[q.handedness === 'left' ? 'links' : 'rechts'] = q.gamepad;
    }
    const gedrueckt = (seite, i) => { const gp = zustand[seite]; return !!(gp && gp.buttons[i] && gp.buttons[i].pressed); };
    const neu = (seite, i) => gedrueckt(seite, i) && !knoepfeVorher[seite][i];
    const achse = (seite, i) => { const gp = zustand[seite]; if (!gp) return 0; return gp.axes.length >= 4 ? (gp.axes[i + 2] || 0) : (gp.axes[i] || 0); };

    if (tafel.m.visible) {
      tastenLoesen();
      maustasteUnten = false;
      if (neu('rechts', 0) || neu('links', 0) || (!hand.rechts && neu('links', 0))) tafelKlick();
    } else if (laeuft) {
      // Laufen: linker Stick
      let lx = achse('links', 0), ly = achse('links', 1);
      const betrag = Math.hypot(lx, ly);
      if (betrag < VS.totzone) { lx = ly = 0; }
      else { const f = (betrag - VS.totzone) / (1 - VS.totzone) / betrag; lx *= f; ly *= f; }
      V.stick.vor = -ly; V.stick.seit = lx;
      if (lx || ly) V.tat.gehen = true;
      if (neu('links', 3)) sprint = !sprint;
      if (Math.hypot(lx, ly) < 0.2) sprint = false;
      tasten['ShiftLeft'] = sprint;

      // Drehen in festen Schritten: rechter Stick
      const rx = achse('rechts', 0);
      if (!drehGesperrt && Math.abs(rx) > 0.7) {
        rigGier -= Math.sign(rx) * VS.drehSchritt;
        drehGesperrt = true; V.tat.drehen = true;
      } else if (drehGesperrt && Math.abs(rx) < 0.3) drehGesperrt = false;
      if (neu('rechts', 3)) hoeheMessen();

      maustasteUnten = gedrueckt('rechts', 0);
      tasten['Space'] = gedrueckt('rechts', 4);
      if (neu('rechts', 5)) nachladenStarten();
      tasten['KeyF'] = gedrueckt('rechts', 1);
      if (neu('links', 0)) { messerWerfen(); V.ruetteln('links', 0.4, 40); }
      if (neu('links', 1)) { rauchbombeNutzen(); V.ruetteln('links', 0.3, 40); }
      if (neu('links', 4)) atomNutzen();
      if (neu('links', 5)) pausieren();
    } else if (neu('rechts', 0) || neu('links', 0) || neu('links', 5)) {
      tafelOeffnen();
    }

    for (const seite of ['links', 'rechts']) {
      const gp = zustand[seite];
      knoepfeVorher[seite] = gp ? gp.buttons.map(b => b.pressed) : [];
    }
  };

  function hoeheMessen() {
    // Egal ob man sitzt oder steht: im Spiel hat man immer die eingestellte Augenhöhe
    const y = kamera.position.y;
    hoehenAusgleich = y > 0.3 ? STELL.augenhoehe - y : 0;
    klangSchritt();
  }

  /* Kurz vor dem Zeichnen: Anzeigen, Zeiger, Effekte */
  V.vorDemZeichnen = function (dt) {
    if (!V.aktiv) return;
    // three.js r128 schaltet in VR die Ebenen 1 und 2 für je ein Auge ein.
    // Auf Ebene 1 liegen hier aber die VERSTECKTEN Dinge – also wieder aus.
    if (!ebenenRepariert) {
      const xc = renderer.xr.getCamera(kamera);
      if (xc.cameras && xc.cameras.length) {
        [xc].concat(xc.cameras).forEach(c => { c.layers.disable(1); c.layers.disable(2); });
        ebenenRepariert = true;
      }
    }
    if (!laeuft && !tafel.m.visible) rig.rotation.set(0, rigGier, 0);
    if (tafel.m.visible) tafelZeigen(dt);
    hud.m.visible = laeuft;
    if (laeuft) hudZeichnen();
    meldungZeichnen();
    zielPunktZeigen();
    zahlenBewegen(dt);
    kugelnBlenden(dt);
    if (hand.rechts && waffe.parent !== hand.rechts) waffeInHand();
  };

  function waffeInHand() {
    hand.rechts.add(waffe);
    waffe.position.copy(VS.waffeOrt);
    waffe.rotation.set(0, 0, 0);
  }

  /* ---------- Sitzung starten und beenden ------------------------------ */
  const schattenWar = { an: true };
  function materialienNeu() {
    szene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }

  async function starten() {
    audioStarten();
    if (sitzung) return;
    const hinweis = document.getElementById('vr-hinweis');
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
      sitzung = s;
      renderer.xr.setReferenceSpaceType('local-floor');
      await renderer.xr.setSession(s);
      s.addEventListener('end', beendet);
      s.addEventListener('visibilitychange', () => { if (s.visibilityState !== 'visible') pausieren(); });
      try { if (s.renderState.baseLayer) s.renderState.baseLayer.fixedFoveation = 1; } catch (e) { /* egal */ }

      if (document.pointerLockElement) document.exitPointerLock();
      laeuft = false;
      V.aktiv = true;
      ebenenRepariert = false;
      if (modus === 'duell') { modus = 'frei'; modiZeichnen(); untertitelSetzen(); }

      // Kamera ans Gestell, Gestell an den Start der Karte
      rig.add(kamera);
      kamera.position.set(0, 0, 0);
      kamera.rotation.set(0, 0, 0);
      karteWaehlen(karteName);
      spieler.pos.set(KARTEN[karteName].start.x, 0, KARTEN[karteName].start.z);
      rigGier = 0; kopfGueltig = false;
      rig.position.set(spieler.pos.x, 0, spieler.pos.z);
      rig.rotation.set(0, 0, 0);
      kamera.remove(waffe);
      kalibrierenIn = 20;

      // Leistung: in der Brille keine Schatten und keine Lichter an den Zielen
      // (sonst ändert sich beim Erscheinen jedes Ziels die Zahl der Lampen,
      // und die Quest muss jedes Mal ihre Shader neu bauen – das ruckelt)
      schattenWar.an = renderer.shadowMap.enabled;
      renderer.shadowMap.enabled = false;
      ziele.forEach(z => z.gruppe.remove(z.leuchten));
      materialienNeu();

      if (!schrittBisher) schrittBisher = anleitung.schritte;
      anleitung.schritte = VR_SCHRITTE;

      kamera.add(hud.m, meldung.m, schadenKugel, blitzKugel);
      startKnopf.textContent = 'Halle betreten';
      ergebnisDa = false;
      // Erst ein paar Bilder warten, bis die Kopfposition steht, dann das Menü zeigen
      setTimeout(() => { if (V.aktiv) tafelOeffnen(); }, 400);
      if (hinweis) hinweis.textContent = '';
    } catch (e) {
      sitzung = null;
      if (hinweis) hinweis.textContent = 'VR-Start fehlgeschlagen: ' + (e && e.message ? e.message : e);
    }
  }

  function beendet() {
    sitzung = null;
    V.aktiv = false;
    laeuft = false;
    tastenLoesen();
    maustasteUnten = false;
    tafelSchliessen();
    if (zeiger.linie.parent) zeiger.linie.parent.remove(zeiger.linie);
    zielPunkt.visible = false;
    kamera.remove(hud.m, meldung.m, schadenKugel, blitzKugel);
    szene.add(kamera);
    kamera.position.set(0, STELL.augenhoehe, 12);
    kamera.rotation.set(0, 0, 0);
    kamera.add(waffe);
    waffe.position.copy(WAFFE_HUEFTE);
    waffe.rotation.set(0, 0, 0);
    renderer.shadowMap.enabled = schattenWar.an;
    ziele.forEach(z => z.gruppe.add(z.leuchten));
    materialienNeu();
    if (schrittBisher) anleitung.schritte = schrittBisher;
    anleitung.abbrechen();
    startKnopf.textContent = 'Halle betreten';
    menueSichtbar(true);
    kameraAnpassen();
  }

  const VR_SCHRITTE = [
    { tasten: ['Linker Stick'],         text: 'Lauf los',                         pruef: () => V.tat.gehen },
    { tasten: ['Rechter Stick'],        text: 'Dreh dich nach links oder rechts', pruef: () => V.tat.drehen },
    { tasten: ['Trigger rechts'],       text: 'Schieß einmal',                    pruef: () => tatSchuss },
    { tasten: ['B'],                    text: 'Lade nach',                        pruef: () => tatLaden },
    { tasten: ['Trigger links'],        text: 'Wirf ein Messer',                  pruef: () => tatMesser },
    { tasten: ['Griff links'],          text: 'Wirf eine Rauchbombe',             pruef: () => tatRauch },
    { tasten: ['X'],                    text: 'Wirf die Atombombe',               pruef: () => tatAtom },
    { tasten: ['A'],                    text: 'Spring auf eine Kiste',            pruef: () => tatSprung },
    { tasten: ['Linken Stick drücken'], text: 'Renn los',                         pruef: () => tasten['ShiftLeft'] }
  ];

  /* ---------- Einrichten (am Ende von spiel.js aufgerufen) ------------- */
  V.einrichten = function () {
    strahlEbenen(zielStrahlR);
    rig = new THREE.Group();
    rig.name = 'vr-gestell';
    szene.add(rig);
    for (let i = 0; i < 2; i++) {
      const c = renderer.xr.getController(i);
      c.addEventListener('connected', e => {
        const h = e.data && e.data.handedness;
        if (h === 'left') hand.links = c;
        else if (h === 'right') hand.rechts = c;
      });
      c.addEventListener('disconnected', () => {
        if (hand.links === c) hand.links = null;
        if (hand.rechts === c) { hand.rechts = null; if (waffe.parent === c) c.remove(waffe); }
      });
      rig.add(c);
    }
    hudBauen();
    tafelBauen();
    zahlenBauen();
    schadenKugel = kugelBauen(0xd9544e);
    blitzKugel = kugelBauen(0xfff4dc);
    zielPunkt = schimmer(0xff5a3a, 0.04);
    zielPunkt.material.depthTest = false;
    zielPunkt.renderOrder = 997;
    zielPunkt.visible = false;
    szene.add(zielPunkt);

    // Knopf im Menü
    const knopf = document.getElementById('vr-knopf');
    const hinweis = document.getElementById('vr-hinweis');
    if (knopf && navigator.xr) {
      navigator.xr.isSessionSupported('immersive-vr').then(ja => {
        knopf.hidden = !ja;
        if (ja) {
          const mh = document.getElementById('maus-hinweis');
          if (mh) mh.textContent = 'Mit der Quest: „In VR spielen" antippen. Am PC greift das Spiel beim Start nach deiner Maus, Esc gibt sie zurück.';
        }
      }).catch(() => { knopf.hidden = true; });
      knopf.addEventListener('click', starten);
    } else if (hinweis && !window.isSecureContext) {
      hinweis.textContent = 'VR braucht eine https-Adresse.';
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { tafelSchluessel = ''; hudSchluessel = ''; meldungSchluessel = ''; });
  };

  return V;
})();
