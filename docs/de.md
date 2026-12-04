# ComfyUI

## Überblick

Diese Integration verbindet Gladys mit **ComfyUI**, dem freien Werkzeug zur Bildgenerierung, das auf deinem eigenen Computer läuft. Gladys fordert damit Bilder aus deinen Szenen und dem Dashboard an und zeigt das letzte wie eine Kamera: auf einem Dashboard, in einer Benachrichtigung, per Telegram mit „Kamerabild senden“.

Alles bleibt in deinem Netzwerk: Gladys spricht per HTTP und WebSocket mit deinem ComfyUI-Server, ohne Cloud, ohne Konto und ohne API-Schlüssel.

Was du bekommst:

- das Gerät **ComfyUI**: das letzte Bild (Kamera), den Status, die Warteschlange, die Dauer der letzten Generierung;
- drei Widgets: das **Generierte Bild** (mit einem Formular „Generieren“), die **Letzten Bilder** als Raster, den **ComfyUI-Server** (Warteschlange, freier Speicher, Stopp);
- zwei Szenen-Auslöser: **Ein Bild ist fertig**, **Eine Generierung schlägt fehl**;
- drei Szenen-Aktionen: **Ein Bild generieren**, **Generierung stoppen**, **Speicher von ComfyUI freigeben**.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- ComfyUI auf einem Computer in deinem Netzwerk, idealerweise mit einer Grafikkarte (NVIDIA, AMD oder Apple Silicon). Starte es mit `--listen`, damit Gladys es erreicht, zum Beispiel `python main.py --listen 0.0.0.0` (standardmäßig Port 8188).
- Für den eingebauten Workflow ein Stable-Diffusion-1.5- oder SDXL-Checkpoint im Ordner `models/checkpoints` von ComfyUI. Flux, Video und andere Modelle funktionieren mit deinen eigenen Workflows.

ComfyUI hat kein Passwort: jeder in deinem Netzwerk kann es nutzen. Öffne seinen Port nie zum Internet.

## Konfiguration

1. **Adresse des ComfyUI-Servers**: die IP-Adresse des Computers und der Port, zum Beispiel `http://192.168.1.20:8188`.
2. **Zugriffstoken**: leer lassen, außer dein ComfyUI steht hinter einem Reverse-Proxy, der ein Token `Authorization: Bearer` verlangt.
3. **Eingebauter Workflow**: der Checkpoint (leer: der erste des Servers), die Größe, die Schritte, die CFG-Skala, der Sampler, der Scheduler und der Negativ-Prompt. Die Standardwerte passen zu SDXL.
4. **Deine eigenen Workflows** (bis zu drei): öffne den Workflow in ComfyUI, dann **Workflow → Export (API)**. Öffne die gespeicherte Datei mit einem Texteditor, kopiere alles, füge es in das Feld ein und gib dem Workflow einen Namen. Gladys setzt deinen Text dort ein, wo der Workflow `{{prompt}}` sagt (tippe es vor dem Export in das Textfeld deines Workflows), sonst in den mit dem Sampler verbundenen Textknoten; der Negativ-Prompt kommt in `{{negative_prompt}}` oder den negativen Textknoten; jeder Sampler bekommt den Seed.
5. **Jedem Bild von ComfyUI folgen**: auch die direkt in ComfyUI erstellten Bilder zeigen und für sie „Ein Bild ist fertig“ auslösen.
6. Klicke auf **Verbindung testen**: Version, Grafikkarte, Checkpoints und der Zustand jedes deiner Workflows werden angezeigt.

## Verwendung

### Geräte

Öffne **Erkennung** und füge das Gerät **ComfyUI** hinzu. Seine Funktionen:

- **Letztes Bild**: eine Kamera, bei jedem neuen Bild aktualisiert (ein kleines JPEG von etwa 512 × 512 px; das vollständige Bild bleibt im Ordner `output` von ComfyUI);
- **Status**: Bereit, Generiert, Offline, Zugriff verweigert;
- **Warteschlange**: die laufenden und wartenden Bilder;
- **Dauer der letzten Generierung**, in Sekunden.

### Dashboard-Widgets

![Generierte Illustration der drei Widgets: das generierte Bild mit den Buttons „Generieren“ und „Variante“, die letzten Bilder als Raster und der ComfyUI-Server — kein Screenshot](https://raw.githubusercontent.com/William-De71/gladys-comfyui/main/docs/assets/widgets.de.png)

- **Generiertes Bild**: das letzte Bild und sein Text, der Fortschritt des laufenden Bildes, **Generieren** (Text eingeben, Workflow wählen, optional einen Seed) und **Variante** (derselbe Text mit neuem Seed).
- **Letzte Bilder**: die letzten 12 Bilder; tippe auf eines für Text, Workflow, Seed, Dauer und Dateinamen.
- **ComfyUI-Server**: Warteschlange, freier Speicher der Grafikkarte und des Computers, letzte Dauer, Version und die Buttons **Stoppen**, **Warteschlange leeren** und **Speicher freigeben**.

### Szenen

Aktion **Ein Bild generieren**: der Text (Szenenvariablen funktionieren), der Negativ-Prompt (leer: der aus der Konfiguration), der Workflow, der Seed (leer: jedes Mal ein neues Bild) und „Auf das Bild warten“. Die Aktion wartet bis zu 105 Sekunden und liefert dann den Status (`done` oder `queued`), die Kennung, den Seed, die Dauer und die Adresse des vollständigen Bildes. Nach 105 Sekunden läuft die Szene weiter, und das Bild kommt auf die Kamera, sobald es fertig ist. Zum Versenden füge nach der Aktion „Kamerabild senden“ mit dem Gerät ComfyUI hinzu.

Aktion **Generierung stoppen**: stoppt das laufende Bild und leert auf Wunsch die Warteschlange.

Aktion **Speicher von ComfyUI freigeben**: entlädt die Modelle aus der Grafikkarte, zum Beispiel vor einem Spiel.

Auslöser **Ein Bild ist fertig** und **Eine Generierung schlägt fehl**: für die im Dashboard angeforderten oder in ComfyUI erstellten Bilder (Filter: angefordert von, Workflow). Ein von einer Szene angefordertes Bild löst sie nie aus, damit sich eine Szene nie selbst in einer Schleife aufruft: diese Szene hat das Ergebnis bereits in den Ausgaben ihrer Aktion.

Beispiele:

- Jeden Morgen um 7 Uhr → „unser Haus im Schnee, Aquarell“ mit dem eingebauten Workflow generieren → das Widget Generiertes Bild auf dem Küchen-Tablet zeigen.
- Wenn es an Weihnachten klingelt → eine Weihnachtskarte generieren → das Kamerabild von ComfyUI per Telegram senden.
- Wenn der Spiele-Computer startet → den Speicher von ComfyUI freigeben.

### Transport

Nur lokal: Gladys spricht per HTTP und WebSocket mit der angegebenen Adresse. Deine Texte und Bilder verlassen nie dein Zuhause. Die Integration speichert die letzten 12 Bilder (kleines JPEG) und die bereits behandelten Läufe in ihrem eigenen Ordner `/data`.

## Fehlerbehebung

- **„ComfyUI antwortet nicht“**: prüfe Adresse und Port, ob ComfyUI läuft und ob es mit `--listen` gestartet wurde (ohne antwortet es nur auf dem Computer selbst). Auch eine Firewall auf dem Computer kann Port 8188 blockieren.
- **„Kein Checkpoint in models/checkpoints“**: lege einen Checkpoint in diesen Ordner und starte ComfyUI neu, oder nutze deinen eigenen Workflow.
- **„Value not in list“ beim Generieren**: der Checkpoint oder ein in einem Workflow genanntes Modell fehlt auf dem Server; „Verbindung testen“ listet die Checkpoints.
- **„im Oberflächenformat gespeichert“**: der Workflow wurde mit „Speichern“ oder „Export“ gesichert; nutze **Export (API)**.
- **„kein Platz für den Text“**: tippe `{{prompt}}` in das Textfeld deines Workflows, exportiere ihn erneut mit Export (API) und füge ihn erneut ein.
- **Die Aktion antwortet „queued“**: das Bild hat länger als 105 Sekunden gebraucht; es erscheint auf der Kamera, sobald es fertig ist. Verringere Größe oder Schritte für ein schnelleres Bild.
- **Kein Bild auf der Kamera**: ein sehr großes, direkt in ComfyUI erstelltes Bild kann selbst als JPEG niedriger Qualität zu groß bleiben; die von Gladys angeforderten Bilder passen immer (sie fügt dem Workflow eine kleine Vorschau hinzu).
- **„Zugriff verweigert“**: der Reverse-Proxy hat das Token abgelehnt; prüfe es in der Konfiguration.
