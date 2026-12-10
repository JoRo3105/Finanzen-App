# Einnahmen- und Ausgabenübersicht

Eine Web-App für Sparziel, Ausgaben, Monatsrückblick und Depot. Sie lässt sich auf iPhone und Android
auf den Startbildschirm legen und läuft danach auch ohne Internet. Alle Daten bleiben auf dem Gerät.

## Dateien

- `index.html`: die ganze App
- `manifest.webmanifest`: Name, Symbol und Startverhalten der installierten App
- `sw.js`: speichert die App für den Offline-Betrieb
- `icons/`: App-Symbole

## Auf dem Handy installieren

- **iPhone:** Adresse in Safari öffnen, auf Teilen tippen, „Zum Home-Bildschirm“ wählen.
  Die installierte App hat auf dem iPhone einen eigenen Speicher. Erst installieren, dann eintragen.
- **Android:** Adresse in Chrome öffnen, Menü mit den drei Punkten, „App installieren“.

## Daten aus der Claude-Version übernehmen

1. In der Claude-Version unter „Daten und Sicherung“ auf „Sicherungsdatei speichern“ tippen.
2. In der installierten App unter „Daten und Sicherung“ auf „Sicherung laden“ tippen und die Datei wählen.

## Sicherung

Die Daten liegen nur im Speicher des Browsers auf diesem Gerät. Wer die App löscht oder das Handy wechselt,
braucht eine Sicherungsdatei. Die App erinnert nach dem Eintragen des Depotwerts daran, wenn die letzte
Sicherung länger als 25 Tage her ist.

## Funktionen ab Version 2

- **Beträge ausblenden:** Auge oben rechts, an und aus mit einem Tipp.
- **App-Sperre:** vierstelliger Code unter „Daten und Sicherung“. Schützt vor Blicken, verschlüsselt aber nicht.
- **Sicherungs-Erinnerung:** alle 7, 14 oder 30 Tage, einstellbar unter „Daten und Sicherung“.
- **Schnell-Eintrag:** Plus-Knopf unten rechts. Auf Android auch per langem Druck aufs App-Symbol.
- **Kontoauszug einlesen:** CSV-Export der Bank unter „Ausgaben“ laden, die App gleicht ab, was fehlt.
- **Wischen zum Löschen:** Einträge nach links wischen, danach lässt sich das Löschen rückgängig machen.
- **Jahresrückblick:** unten im Bereich „Rückblick“.

## Funktionen ab Version 5

- **Suche:** Suchfeld bei „Ausgaben“, findet Einträge aller Monate nach Text, Kategorie oder Betrag.
- **Eigene Kategorien:** in den Einstellungen anlegen, umbenennen und löschen.
- **Monatsabschluss:** Depot und Tagesgeld, Kontostand-Abgleich und Sicherung auf einer Seite. Zum Monatsende erscheint ein Hinweis, sonst über „Monat abschließen“ im Rückblick.
- **Abo-Radar:** unter „Tipps“, findet wiederkehrende Ausgaben und macht sie auf Wunsch zu festen Ausgaben.

## Buchungen aus Screenshots (ab Version 9)

Unter „Ausgaben“ → „Buchungen übernehmen“: Screenshot aus der Banking-App, eingefügter Text oder CSV-Datei.
Die Texterkennung ist [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) mit deutschen Sprachdaten.
Sie liegt im Ordner `vendor/tesseract`, läuft komplett auf dem Gerät und wird beim ersten Screenshot einmal geladen (etwa 9 MB).

## Schrift (ab Version 11)

Inter und Inter Tight liegen im Ordner `fonts/` (SIL Open Font License, siehe die Lizenzdateien dort).
Die App lädt dadurch nichts mehr von fremden Servern.
Größere Schrift lässt sich unter Einstellungen → Darstellung einstellen.

## Tests

`npm install`, einmal `npx playwright install chromium`, dann `npm test`.
Die Tests öffnen beide Apps in einem simulierten iPhone und spielen die wichtigsten Abläufe mit erfundenen Daten durch.
Auf GitHub laufen sie bei jeder Änderung von selbst (Reiter „Actions“). Neue Tests kommen als `tests/<name>.test.js` dazu.

## Änderungen veröffentlichen

Nach jeder Änderung in `sw.js` die Zeile `const CACHE = 'finanzen-v…'` hochzählen (`v2`, `v3` …).
Sonst zeigt die installierte App weiter die alte Fassung aus ihrem Speicher.

## Trainingsplan (zweite App im Ordner `training/`)

Ein eigener Trainingsbegleiter mit Tag A (Arme) und Tag B (Breite). Jede Übung zeigt eine animierte
Strichfigur mit Ansage für jede Phase („Hochdrücken“, „2 s absenken“ …), dazu Satz-Tracker, Pausen-Timer
mit Ton und Vibration und eine Zusammenfassung am Ende.

- Adresse: dieselbe wie die Finanzen-App, nur mit `training/` am Ende.
- Installieren wie oben beschrieben. Auf dem Startbildschirm erscheint sie als eigene App „Training“.
- Die Trainings-App hat ihren eigenen Offline-Speicher (`training/sw.js`, Zeile `const CACHE = 'training-v11'`).
  Nach Änderungen dort hochzählen.
- Die Trainingsdaten liegen getrennt von den Finanzdaten.
- **Rückgängig:** In der Pausen-Leiste „Rückgängig“ tippen, oder einen abgehakten Satz (orangener Kreis) antippen und löschen.
- **Verlauf:** Jedes Training wird mit Datum gespeichert. Bei jeder Übung stehen die letzten Trainings und das beste Gewicht,
  im Reiter „Verlauf“ die komplette Liste. Ein Training vom Vortag wird beim Öffnen automatisch abgeschlossen.
- **Sicherung:** im Reiter „Mehr“. Die Datei lässt sich auf einem neuen Handy wieder laden. Nach dem Training
  erinnert die App daran, wenn die letzte Sicherung über 25 Tage her ist.
- **Richtiger Tag:** Der Wochenplan legt fest, an welchen Tagen trainiert wird. Welcher Tag dran ist, richtet sich nach
  dem letzten Training: A und B wechseln sich immer ab, auch wenn mal ein Tag verrutscht.
  An Ruhetagen zeigt die App, wann das nächste Training ist. In der Woche bekommt jeder Trainingstag einen Haken.
- **Kurven:** pro Übung das höchste Gewicht je Training, antippen zeigt Datum und Satz.
- **Körper:** Gewicht, Bauchumfang, Armumfang und Schultern eintragen, mit Kurve. Ist in der Sicherung enthalten.
- **Beine und Bauch:** Tag A endet mit Goblet Squat, Unterarmstütz und Dead Bug, Tag B mit Rumänischem Kreuzheben,
  Seitstütz und Reverse Crunch. Bei Unterarmstütz und Seitstütz zählt die App die Zeit runter, beim Seitstütz mit Seitenwechsel.
- **Griff-Ansicht:** bei den Curls und der engen Floor Press zeigt ein kleines Bild oben rechts, wie die Hand dreht.
- **Vorschlag:** Vor dem ersten Satz trägt die App Gewicht und Wiederholungen aus dem letzten Training ein.
  Regel: Wiederholungen steigern, bis der obere Wert in allen Sätzen geschafft ist, dann mehr Gewicht und unten neu anfangen.
- **Wie schwer war's?** Nach dem letzten Satz einer Übung Leicht, Passt oder Hart antippen. „Hart“ bremst den nächsten
  Vorschlag, „Leicht“ beschleunigt ihn.
- **Plan bearbeiten:** im Reiter „Mehr“. Übungen umsortieren, entfernen, hinzufügen oder eigene
  anlegen, Sätze, Wiederholungen, Pause und Steigerung pro Übung ändern, Wochenplan festlegen. Der Plan ist in der Sicherung.
- **Reiter unten:** Training (nur die aktuelle Übung), Verlauf (Woche und alle Trainings), Körper (Maße mit Kurve)
  und Mehr (Plan, Aufwärmen, Sicherung).
- **Farben:** Tag A ist orange, Tag B türkis. Knöpfe, Fortschritt und Kurven nehmen die Farbe des gewählten Tags an.
- **Hell oder dunkel:** unter „Mehr“ → „Aussehen“. „Automatisch“ folgt der Einstellung des Handys.
- **Pausen-Leiste:** kompakt, etwa ein Drittel des Bildschirms. Zeit, nächste Übung, ±15 s und Rückgängig auf einen Blick.
