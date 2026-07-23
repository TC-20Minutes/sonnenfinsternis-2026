# Sonnenfinsternis 12. August 2026 — 3D-Widget

Selbstenthaltendes 3D-Widget (eine einzige HTML-Datei) der totalen Sonnenfinsternis
vom 12. August 2026. Zeigt den Kernschatten des Mondes, wie er über Grönland, Island
und Nordspanien zieht. Automatische, kinematische Verfolgung mit Zeitregler und
Auto-Loop.

## Live & Einbetten

**Live:** https://tc-20minutes.github.io/sonnenfinsternis-2026/

```html
<iframe src="https://tc-20minutes.github.io/sonnenfinsternis-2026/"
        width="100%" height="640" style="border:0;max-width:100%"
        loading="lazy" title="Sonnenfinsternis 12. August 2026"></iframe>
```

## Deliverable
- **`sonnenfinsternis-2026.html`** / **`index.html`** — die fertige, einzeln
  einbettbare Datei (~2,7 MB). Keine externen Requests, kein CDN, keine
  Server-Abhängigkeit.
- Die interne 20-Minuten-Design-System-Mappe (`20Min_Skill/`) ist **nicht** Teil
  dieses Repos (proprietär, „internal use only"). Die benötigten Assets (Matter-Web-
  Subset, Logo) sind in der HTML-Datei eingebettet.

### Features
- 3D-Erde mit **4K-Tag-Textur**, **Nachtlichtern** und **Wolkenschicht**. Gleichmässig
  helle **Tag-Ansicht** — die Bahnregion bleibt immer gut sichtbar.
- **Verdunkelungs-Gradient** an der Schattenposition: im Kern (100 %) fast schwarz,
  über einen Graustufen-Ring bis hell — kompakt, verdeckt Europa nicht. Mit
  Graustufen-Legende. **Selbst berechnet** aus der Finsternis-Geometrie (schematisch,
  editorial-frei; keine timeanddate-Daten).
- **Leuchtpunkt** (dezent) an der aktuellen Position; dahinter eine gut sichtbare
  **Kometen-Spur** (leuchtender Schlauch), die langsam von hinten ausblendet. Faint
  durchgehende Route als Kontext.
- **Vollautomatische, kinematische Verfolgung** — die Ansicht folgt dem Schatten von
  selbst; der Nutzer kann die Erde nicht manuell drehen. Steuerung nur über Play +
  Zeitregler.

### Einbetten im CMS
```html
<iframe src="sonnenfinsternis-2026.html" width="100%" height="640"
        style="border:0;max-width:100%" loading="lazy"
        title="Sonnenfinsternis 12. August 2026"></iframe>
```
Mobile-first, responsiv. Minimalhöhe 480 px. `?debug` an die URL hängen aktiviert
Test-Hooks (nur für Entwicklung).

## Quellen & Lizenz (freigegeben für redaktionelle/kommerzielle Nutzung)
- **Finsternispfad-Daten** (Zentrallinie, Nord-/Südgrenze, Zeiten): NASA GSFC,
  F. Espenak — *Public Domain* (US-Regierung). Pfadtabelle 2026-08-12.
- **Kartengrafik**: **Natural Earth** (Natural Earth II, Shaded Relief + Water),
  Tom Patterson / naturalearthdata.com — *Public Domain*. Helle, editoriale Weltkarte
  mit sanftem Relief (4096×2048). (Frühere Version: NASA Blue Marble — ebenfalls
  gemeinfrei, aber dunkler; ersetzt durch die hellere Natural-Earth-Grundlage.)
- **Verdeckungs-Gradient**: von uns berechnet (Physik), nicht kopiert — editorial-frei.
- **Three.js r160**: MIT-Lizenz.
- **Matter-Schrift, 20-Minuten-Logo, Design-Tokens**: Eigentum 20 Minuten / TX Group.

> Hinweis: Die interaktiven Karten von Xavier Jubier sind urheberrechtlich geschützt
> und wurden **nicht** verwendet — nur als visuelle Gegenprobe. Alle eingebetteten
> Daten stammen aus gemeinfreien NASA-Quellen.

Credit-Zeile im Widget: „Bahndaten & Erdtextur: NASA · F. Espenak (GSFC)".

## Build (Quellen im Ordner `build/`)
- `index.html` — Markup + CSS (20-Minuten-Tokens, dunkles „Space"-Theme)
- `app.js` — Three.js-Szene, Pfad-Interpolation, Kamera-Follow, Timeline
- `assets/` — Erdtextur, `eclipse-path.json`, Matter-woff2 (subset), Logo, Three.js
- `make_path.py` — erzeugt `eclipse-path.json` aus der NASA-Pfadtabelle
- `inline.py` — bündelt alles in `sonnenfinsternis-2026.html`

Neu bauen:
```bash
cd build
python3 make_path.py     # nur nötig, wenn Daten geändert werden
python3 inline.py        # erzeugt ../sonnenfinsternis-2026.html
```
Lokal testen: `cd build && python3 -m http.server 8765` → http://localhost:8765/index.html

## Genauigkeit
Illustrativ: Der Schatten folgt der echten NASA-Zentrallinie (Stützpunkte alle 2 Min,
17:02–18:32 UT), Zwischenwerte linear interpoliert. Schattengrösse aus der lokalen
Pfadbreite (leicht überzeichnet für Sichtbarkeit). Zeiten in UT und MESZ.
