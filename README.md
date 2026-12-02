# Gym Tracker

Progressive Web App zum Tracken von Krafttraining – fürs Handy, offline-fähig, ohne Konto und ohne Server.
Alle Daten liegen nur auf dem Gerät (IndexedDB). Gesichert wird per JSON-Export.

- Nur HTML, CSS und JavaScript (ES-Module), kein Build-Schritt
- Bibliotheken lokal in `lib/`: Chart.js 4.6.2, SortableJS 1.15.7
- Offline per Service Worker (Cache-First, versioniert)

## Projektstruktur

```
index.html, manifest.json, sw.js   App-Hülle, PWA-Manifest, Service Worker
css/app.css                        Styles (Dark Mode, mobile first)
js/app.js                          Start, Routen, Tab-Leiste
js/db.js                           Speicherschicht (einziger IndexedDB-Zugriff)
js/migrate.js                      Datenformat-Version + Migrationen
js/model.js, js/stats.js           Fachlogik, Vorbelegung, Kennzahlen, Bestwerte
js/backup.js, js/pwa.js            Export/Import, Service Worker + Updates
js/demo.js                         Demo-Datensatz (8 Wochen)
js/views/, js/sheets/              Screens und Dialoge
tools/                             nur für die Entwicklung (Testserver, Icons, Prüfskript)
```

## Lokal starten

```
node tools/serve.mjs
```

Dann <http://localhost:8080> öffnen (Chrome → F12 → Strg+Umschalt+M für Handy-Ansicht).

Vor dem Veröffentlichen wie auf GitHub Pages testen (Unterpfad, HTTP-Cache):

```
node tools/serve.mjs --pages
```

→ <http://localhost:8090/gym-tracker/>

Auf dem Entwicklungsserver (Port 8080) holt der Service Worker immer zuerst die frischen Dateien –
Änderungen sind nach einem Neuladen (F5) sichtbar. Der `--pages`-Modus verhält sich dagegen wie
die echte Seite (Cache-First): Änderungen erscheinen dort erst nach einer Versionserhöhung.

## Neue Version veröffentlichen

1. `VERSION` in `sw.js` und `APP_VERSION` in `js/config.js` auf denselben neuen Wert setzen (z. B. `1.0.1`).
2. Neue Dateien in die `ASSETS`-Liste in `sw.js` eintragen.
3. `node tools/check-sw.mjs` ausführen – muss „Alles in Ordnung“ melden.
4. Committen und pushen:
   ```
   git add -A
   git commit -m "Version 1.0.1: …"
   git push
   ```
5. Nach ca. 1 Minute ist die Seite aktualisiert. Beim nächsten Öffnen zeigt die App „Neue Version verfügbar“.

Ändert sich das **Datenformat**, `DATA_VERSION` in `js/migrate.js` erhöhen und dort eine Migration ergänzen.
Sie läuft automatisch für gespeicherte Daten und für importierte alte Backups.

## Veröffentlichen mit GitHub Pages (einmalig)

GitHub Pages ist kostenlos für **öffentliche** Repositories. Öffentlich ist nur der Code – deine Trainingsdaten
liegen ausschließlich auf deinem Handy.

1. Auf <https://github.com> anmelden → oben rechts **+** → **New repository**.
   Name z. B. `gym-tracker`, **Public**, *keine* README/.gitignore/Lizenz anhaken → **Create repository**.
2. Im Projektordner (PowerShell), einmalig Name und E-Mail für Git setzen:
   ```
   git config --global user.name "Dein Name"
   git config --global user.email "deine@mail.de"
   ```
3. Repository anlegen und hochladen (`DEIN-NAME` ersetzen):
   ```
   git init -b main
   git add -A
   git commit -m "Gym Tracker 1.0.0"
   git remote add origin https://github.com/DEIN-NAME/gym-tracker.git
   git push -u origin main
   ```
   Beim ersten Push öffnet sich ein Browserfenster zur GitHub-Anmeldung.
4. Auf GitHub im Repository: **Settings** → **Pages** → *Build and deployment* →
   Source **Deploy from a branch** → Branch **main**, Ordner **/ (root)** → **Save**.
5. Nach 1–2 Minuten steht oben auf der Pages-Seite die Adresse:
   `https://DEIN-NAME.github.io/gym-tracker/`

## Auf dem Handy installieren

**iPhone (Safari):** Adresse in **Safari** öffnen → unten **Teilen** (Quadrat mit Pfeil) →
**Zum Home-Bildschirm** → **Hinzufügen**. Danach nur noch über das Icon öffnen.

**Android (Chrome):** Adresse in **Chrome** öffnen → Menü **⋮** → **App installieren**
(oder „Zum Startbildschirm hinzufügen“ → Installieren).

Nach dem ersten Öffnen mit Internet funktioniert die App offline.
Prüfen: Einstellungen → „Offline verfügbar: Ja“ und „Als App installiert: Ja“.

### Wichtig zu deinen Daten

- **Die installierte App hat ihren eigenen Speicher.** Was du vorher im normalen Browser-Tab eingegeben
  hast, ist dort nicht. Übertragen: im Browser exportieren → in der App importieren.
- **iPhone:** Wird das Home-Bildschirm-Icon gelöscht, sind auch die Daten weg. Vorher ein Backup machen.
- **Android:** „Websitedaten löschen“ in Chrome löscht auch die App-Daten.
- **Handywechsel:** altes Handy exportieren → Datei aufs neue Handy → dort importieren.
- Vor dem echten Start die Demo-Daten löschen (Einstellungen → Testdaten).
