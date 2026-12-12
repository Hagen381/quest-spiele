# Quest-Spiele

WebXR-Spiele für die Meta Quest 3S, reines HTML/JavaScript mit three.js
(`vendor/`, Version 0.187.0, MIT-Lizenz). Kein Build-Schritt, keine Konten, keine Secrets.

- `blockfall/` – Block-Stapelspiel (VR, Mixed Reality, Bildschirm)
- `runenhalle/` – Ego-Shooter-Übungsstand (Bildschirm wie im Original, dazu VR)
  - `spiel.js` – das Originalspiel; VR-Eingriffe sind mit `VR` markiert
  - `vr.js` – die WebXR-Schicht (Rig, Controller, Waffe in der Hand, Tafeln im Raum)
  - `three.min.js` – three.js r128 (MIT), `bilder.js` – eingebettete Texturen
  - Duell (geteilter Bildschirm) gibt es nur am Bildschirm, nicht in VR

Veröffentlichung: GitHub Pages über `.github/workflows/pages.yml` bei jedem Push auf `main`.
Lokal testen: `python3 -m http.server` im Repo-Ordner, dann `http://localhost:8000/`.
