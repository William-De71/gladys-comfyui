# Gladys ComfyUI

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-comfyui?sort=semver)](https://github.com/William-De71/gladys-comfyui/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-comfyui/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-comfyui/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ComfyUI für Gladys Assistant](cover.jpg)

Externe [Gladys-Assistant](https://gladysassistant.com)-Integration für **ComfyUI**, das freie Werkzeug zur Bildgenerierung, das auf deinem eigenen Computer läuft: Gladys fordert damit Bilder aus Szenen und dem Dashboard an und zeigt sie wie eine Kamera. Alles bleibt in deinem Netzwerk: keine Cloud, kein Konto, kein API-Schlüssel.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Nicht mit Comfy Org verbunden. Getestet mit einem laufenden ComfyUI 0.47.0 (auf dem Prozessor, mit einem Workflow ohne Modell); noch nicht mit einer Grafikkarte und einem echten Checkpoint.

## Funktionen

- **Ein Bild generieren** aus einer Szene oder einem Formular im Dashboard: ein eingebauter Text-zu-Bild-Workflow für Stable-Diffusion-1.5- und SDXL-Checkpoints, oder bis zu **drei eigene Workflows** (Flux, LoRA, Hochskalierung…), exportiert mit „Export (API)“.
- Dein Text kommt dorthin, wo der Workflow `{{prompt}}` (und `{{negative_prompt}}`) sagt, sonst in die mit dem Sampler verbundenen Text-Encoder; jeder Sampler bekommt den Seed der Generierung (zufällig oder deiner).
- **Ein Gerät**: das letzte Bild als Kamerabild (bereit für „Kamerabild senden“), der Status, die Warteschlange und die Dauer der letzten Generierung.
- **2 Szenen-Auslöser**, **3 Szenen-Aktionen** und **3 Dashboard-Widgets** (unten), ein Button **Verbindung testen**, der die Checkpoints auflistet und deine Workflows prüft.
- Live: der WebSocket von ComfyUI meldet, wann ein Bild fertig ist und wie weit die Generierung ist; schrittweise Wiederverbindung, wenn der Computer schläft.
- Vier Sprachen überall: Englisch, Französisch, Deutsch, Spanisch.

## Funktionsweise

![Architektur: der Container der Integration spricht mit Gladys und im lokalen Netzwerk mit dem ComfyUI-Server deines Computers (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[Container gladys-comfyui]
  I -- "Gerät, Kamerabild, Szenen-Ereignisse, Widgets" --> G
  I -- "POST /prompt, GET /history, /queue, /view?preview=jpeg" --> C[ComfyUI-Server :8188]
  C -- "WebSocket /ws: status, progress, execution" --> I
  S[(/data: state.json, images/)] -- "bereits behandelte Läufe, letzte 12 Bilder" --> I
```

Von einer Szene zu einem Bild:

```mermaid
sequenceDiagram
  participant U as Benutzer
  participant G as Gladys
  participant I as Integration
  participant C as ComfyUI
  U->>G: Erkennung, „ComfyUI“ hinzufügen
  G->>I: Szenen-Aktion generate_image („unser Haus im Schnee“)
  I->>C: POST /prompt (Workflow + Text + Seed + Vorschauzweig)
  C-->>I: WebSocket: execution_start, progress 10/25…
  C-->>I: WebSocket: status, Warteschlange leer
  I->>C: GET /history, GET /view?preview=jpeg
  I->>G: Kamerabild des Geräts ComfyUI
  I-->>G: Ausgaben der Aktion: done, Seed, Dauer, Bildadresse
  G->>G: die Szene schickt das Kamerabild per Telegram
```

### Transport

`transports: ["local"]`: die Integration spricht nur mit dem ComfyUI-Server, dessen Adresse du angibst, per HTTP und WebSocket in deinem Netzwerk. Deine Texte und Bilder verlassen nie dein Zuhause. `/data` speichert die bereits behandelten Läufe (ein Neustart löst nie zweimal aus), die letzten 12 Läufe und ihr kleines JPEG.

## Geräte und Funktionen

| Funktion                      | Kategorie / Typ              | Einheit | Hinweise                                       |
| ----------------------------- | ---------------------------- | ------- | ---------------------------------------------- |
| Letztes Bild                  | `camera` / `image`           | —       | JPEG ≤ 110 KB, aus einer 0,25-MP-Vorschau      |
| Status                        | `text` / `text`              | —       | Bereit, Generiert, Offline, Zugriff verweigert |
| Warteschlange                 | `counter-sensor` / `integer` | —       | laufende und wartende Läufe                    |
| Dauer der letzten Generierung | `duration` / `decimal`       | s       | des letzten beendeten Laufs                    |

Ein Gerät pro Integration (der Server der Konfiguration). Alle Funktionen sind schreibgeschützt.

## Szenen-Auslöser, Aktionen und Widgets

![Generierte Illustration der drei Widgets: das generierte Bild mit den Buttons „Generieren“ und „Variante“, die letzten Bilder und der ComfyUI-Server — kein Screenshot](docs/assets/widgets.de.png)

Widgets:

- **Generiertes Bild**: das letzte Bild, sein Text, der Status (mit dem Prozentsatz der laufenden Generierung), **Generieren** (ein Formular: Text, Workflow, Seed) und **Variante** (gleicher Text, neuer Seed).
- **Letzte Bilder**: die letzten 12 Bilder als Raster, ein Badge (Dauer, Fehler, gestoppt), Details per Tippen (Text, Workflow, Seed, Dauer, Fehler, Datei).
- **ComfyUI-Server**: Warteschlange, freier VRAM und RAM, letzte Dauer, Version und Grafikkarte, **Stoppen**, **Warteschlange leeren**, **Speicher freigeben**.

Szenen-Auslöser: **Ein Bild ist fertig**, **Eine Generierung schlägt fehl** — für die im Dashboard angeforderten oder in ComfyUI erstellten Bilder (Filter: angefordert von, Workflow). Ein von einer Szene angefordertes Bild löst sie nie aus: die Szene hat das Ergebnis bereits in den Ausgaben ihrer Aktion, und eine an „ein Bild ist fertig“ gebundene Szene, die ein Bild generiert, würde endlos laufen.

Szenen-Aktionen: **Ein Bild generieren** (Text, Negativ-Prompt, Workflow, Seed, bis zu 105 s warten; Ausgaben: Status, Kennung, Seed, Dauer, Adresse des vollständigen Bildes), **Generierung stoppen** (und Warteschlange leeren), **Speicher von ComfyUI freigeben** (Modelle entladen).

Beispiele:

- Jeden Morgen um 7 Uhr → „unser Haus unter {{dem Wetter}}, Aquarell“ generieren und im Dashboard zeigen.
- Wenn es an Weihnachten klingelt → eine Weihnachtskarte generieren und das Kamerabild per Telegram senden.
- Wenn der Spiele-PC startet → den Speicher von ComfyUI freigeben.

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (ältere Instanzen können sie nicht installieren).
- Ein von Gladys erreichbarer ComfyUI-Server: gestartet mit `--listen` (zum Beispiel `python main.py --listen 0.0.0.0`), standardmäßig Port 8188.
- Für den eingebauten Workflow: ein Stable-Diffusion-1.5- oder SDXL-Checkpoint in `models/checkpoints`. Für alles andere: dein eigener Workflow.

## Installation

- **Aus dem Store**: Integrationen → ComfyUI → Installieren.
- **Über die Repository-URL**: Integrationen → externe Integration → `https://github.com/William-De71/gladys-comfyui`.
- **Entwicklermodus**: `npm start` mit den von Gladys gelieferten Variablen starten (siehe Entwicklung).

## Konfiguration

| Feld oder Button              | Standard    | Bedeutung                                           |
| ----------------------------- | ----------- | --------------------------------------------------- |
| Adresse des ComfyUI-Servers   | —           | Pflicht, `http://192.168.1.20:8188`                 |
| Zugriffstoken (optional)      | —           | Bearer-Token eines Reverse-Proxys, geheim           |
| Checkpoint                    | der erste   | Eingebauter Workflow: Datei in `models/checkpoints` |
| Breite, Höhe                  | 1024        | Eingebauter Workflow, 64 bis 2048 px                |
| Schritte, CFG-Skala           | 25, 7       | Eingebauter Workflow                                |
| Sampler, Scheduler            | euler       | Eingebauter Workflow                                |
| Negativ-Prompt                | blurry…     | Außer eine Szene sagt etwas anderes                 |
| Workflow 1 bis 3 und ihr Name | —           | Das JSON von „Export (API)“                         |
| Jedem Bild von ComfyUI folgen | ja          | Auch in ComfyUI erstellte Bilder zeigen, Auslöser   |
| Sprache der Gerätetexte       | automatisch | Namen der Funktionen und Status                     |
| Verbindung testen             | —           | Version, Checkpoints, Zustand deiner Workflows      |

## Verwendung

1. Gib die Adresse des Servers ein und klicke auf **Verbindung testen** (Integrationen → ComfyUI → Konfiguration).
2. **Erkennung**, dann das Gerät **ComfyUI** hinzufügen.
3. Die Widgets **Generiertes Bild**, **Letzte Bilder** und **ComfyUI-Server** zu einem Dashboard hinzufügen.
4. Szenen mit den Aktionen und Auslösern erstellen; „Kamerabild senden“ schickt das letzte Bild des Geräts ComfyUI.

## Entwicklung

```bash
npm install
npm test                       # node --test, nie mit Netzwerkzugriff
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<Sprache>.png
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR` (von Gladys im Entwicklermodus geliefert), und die Integration liest `TZ` (erste Schätzung der Sprache). `DEBUG=gladys-integration-sdk` zeigt die SDK-Logs. Ein Test-ComfyUI läuft auf dem Prozessor: `python main.py --cpu --listen`; ein Workflow `EmptyImage → SaveImage` mit `{{prompt}}` im Dateinamen-Präfix braucht kein Modell.

Die Tests decken den Client (Routen, Token, Vorschau von `/view`, Fehler), die Workflows (eingebauter Graph, eingefügte Workflows und ihre Fehler, Platzhalter, Text-Encoder über die Flux-Guidance, Seeds, Vorschauzweig, Verlaufseinträge), das Gerät (von der Erkennung verlangte Felder, Kategorie/Typ-Paare), die Szenen-Ereignisse, die Widgets (`validateWidgetContent`, `validateWidgetImage`), das Manifest, die vier Sprachen, das Release-Skript und die ganze Integration gegen das falsche Gladys des SDK, einen falschen Client und einen falschen WebSocket ab (Generierung aus Szenen und Widgets, Auslöser, keine Schleife, JPEG-Qualität, offline, abgelehntes Token, Wiederverbindung, Neustart). `test/structure.test.js` friert jeden bei Nutzern gespeicherten Schlüssel ein.

## Release-Prozess

![Release-Pipeline (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/de/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (ein Minor vor 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, der Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, das GitHub-Release wird erstellt und ein letzter Job prüft das öffentliche Image, den Store-Validator und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: schreibe ihn auf Englisch, für den Nutzer (`pr-title.yml` prüft ihn). Bearbeite `CHANGELOG.md` nie von Hand.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne etwas zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die Tags `v*`; nur der Maintainer und Deploy-Keys kommen durch. Das Release pusht mit dem Deploy-Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): ein Lauf aus einem anderen Branch bekommt ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: das Release ruft sie auf, oder starte sie von Hand (Actions → Run workflow, mit `version` für das Image), um ein Release abzuschließen.
- Nach dem ersten Release das Paket auf `ghcr.io` öffentlich machen (Package settings → Change visibility), sonst kann Gladys es nicht laden.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Melde Probleme mit den Versionen von Gladys, der Integration und ComfyUI, deiner Grafikkarte, dem Ergebnis von „Verbindung testen“ und den Logs der Integration. Füge nie dein Zugriffstoken ein.

## Mitwirken

Issues und Pull Requests sind willkommen. Führe `npm run format:check && npm run lint && npm test` vor einem Pull Request aus und lass jede externe ID und jeden gespeicherten Schlüssel unverändert (siehe [CLAUDE.md](CLAUDE.md)).

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Sicherheitslücken bitte privat melden. ComfyUI hat keine eigene Authentifizierung: jeder in deinem Netzwerk, der Port 8188 erreicht, kann es nutzen, mit oder ohne Gladys. Lass es im lokalen Netzwerk (öffne es nie zum Internet), oder setze einen Reverse-Proxy davor, der ein Token verlangt, und gib dieses Token der Integration (ein Feld `secret`: nie protokolliert, nie in `/data` geschrieben).

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Screenshots. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (Adresse und „Verbindung testen“), `discovery.png`, `device.png` (die Kamera des Geräts ComfyUI), `scene.png` (die Aktion „Ein Bild generieren“).

## Lizenz

[Apache License 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). ComfyUI ist ein Projekt von Comfy Org (GPL-3.0); seine Routen stammen aus seinem Quellcode und seiner `openapi.yaml`, kein Code wurde kopiert. Danke an die Dokumentation und das SDK von Gladys.
