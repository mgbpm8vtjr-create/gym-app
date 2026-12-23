# Gym-App

Installierbare Web-App für Krafttraining mit Daten aus Garmin Connect. Hier liegt nur die App, keine Trainingsdaten.

- `src/logik.js`: Zuordnung der Sätze zu Geräten, schwerster Satz, Zusammenführen
- `src/speicher.js`: Speicher auf dem Gerät und Abgleich mit dem privaten Repository `gym-daten`
- `src/app.js`: Oberfläche
- `sync/`: läuft auf dem Mac, holt Trainings über Garmins Personal API (nur lesend)

`npm test`, `npm run build`, `node test/e2e.mjs <Ordner mit garmin.json und nutzer.json>`

Körperkarte: react-native-body-highlighter, MIT, siehe `public/LIZENZ-koerperkarte.txt`. Schriften: Barlow und Saira, SIL Open Font License.

## Veröffentlichen

`npm run build`, dann `dist/app` nach `docs` kopieren. GitHub Pages liefert `docs` aus.
