# Gym-App

Installierbare Web-App für Krafttraining mit Daten aus Garmin Connect. Hier liegt nur die App, keine Trainingsdaten.

- `src/logik.js`: Zuordnung der Sätze zu Geräten, schwerster Satz, Zusammenführen
- `src/speicher.js`: Speicher auf dem Gerät und Abgleich mit dem privaten Repository `gym-daten`
- `src/app.js`: Oberfläche
- `src/puls.js`: Pulskurven
- `sync/`: läuft auf dem Mac, holt Trainings über Garmins Personal API (nur lesend)

`npm test`, `npm run build`, `node test/e2e.mjs <Ordner mit garmin.json und nutzer.json>`

Körperkarte: react-native-body-highlighter, MIT, siehe `public/LIZENZ-koerperkarte.txt`. Schriften: Barlow und Saira, SIL Open Font License.

## Veröffentlichen

`npm run build`, dann `dist/app` nach `docs` kopieren. GitHub Pages liefert `docs` aus.

`mac/garmin-sync.mjs` ist das fertig gebaute Abhol-Programm. Es ersetzt die gleichnamige Datei in `~/Documents/Gym-App` auf dem Mac.

## Felder eines Geräts in `nutzer.json`

- `name`, `muskel`, `nummer`, `marke`, `notiz`, `foto`: wie in der App. Dateien namens `produkt-…` zeigt die App auf Weiß.
- `stufen`: Gewichte des Stapels in kg. Plus und Minus springen beim Korrigieren darauf.
- `frei`: Vorlage für eine freie Übung. Sie wird erst vorgeschlagen, wenn sie einmal bestätigt wurde.
- `weg`: gelöscht, bleibt für den Abgleich erhalten.
- `haupt`, `hilft`: genaue Muskelstellen, Namen in `src/stellen.js`. Fehlen sie, gilt das Übliche für `muskel`.
- `kurz`: kurzer Name für die Kacheln auf der Seite „Training“. Fehlt er, steht dort `name`.
- `ablauf` in `nutzer.json`: was im Gym angetippt wurde, je Training `{beginn, letzt, geraete: [{geraet, zeit}]}`. Nachgetragenes hat `training` und keine `zeit`. Wie daraus Sätze zugeordnet werden, steht in `src/ablauf.js`.

## Puls in `garmin.json`

- `kurve`: Puls alle `schritt` Sekunden als Text, Aussetzer der Uhr sind leer. `null` heißt, die Datei enthält keinen Puls.
- je Satz `ab` (Sekunden seit Beginn) und `puls` mit `start`, `max` (bis 20 Sekunden nach dem Satz) und `danach` (nach einer Minute Pause)
- `belastung`: Garmins Trainingsbelastung
