# beuggert.com

Startseite mit zwei getrennten Anmeldungen: **Privat** und **Projekte**. Node.js ab Version 20, ohne weitere Pakete.

## Lokal starten

```sh
mkdir data && cp data.example/content.json data/
npm run user add privat beat      # fragt nach dem Passwort
npm run user add projekte beat
npm start                         # http://localhost:3080
```

`data/` enthält Zugänge und Links. Der Ordner gehört nicht ins Repository.

- `content.json`: die Einträge der beiden Bereiche. Jeder Eintrag ist eine Zeile; `text` und `url` sind freiwillig. Mit `items` (Liste mit `title`, `text`, `url`, `image`) öffnet er eine eigene Seite mit Bildern. Änderungen gelten sofort.
- `bilder/privat/` und `bilder/projekte/`: die Bilder zu `image`, nur nach der Anmeldung im jeweiligen Bereich abrufbar.
- `dateien/privat/` und `dateien/projekte/`: ZIP-Dateien zum Herunterladen, nur nach der Anmeldung. Als `url` steht dann `/privat/dateien/NAME.zip`.
- `users.json`: Zugänge, Passwörter nur als scrypt-Hash. Verwalten mit `npm run user add|remove|list`. Ein neues Passwort beendet bestehende Sitzungen.

## Benutzer für «Projekte»

Wer mit `npm run user add projekte …` angelegt wurde, sieht alles und verwaltet unter `/benutzer` weitere Benutzer: Name, Passwort und welche Einträge sichtbar sind. In `users.json` haben diese ein Feld `sees`. Neue oder umbenannte Einträge sehen sie erst nach der Freigabe. «Privat» bleibt ihnen verschlossen.

Die Freigabe gilt für die Einträge und ihre Bilder auf dieser Website, nicht für die verlinkten Seiten.

Sitzungen dauern 12 Stunden und enden bei einem Neustart. Nach 8 Fehlversuchen ist die Anmeldung für 15 Minuten gesperrt.

## Web-Apps unter «Privat»

`data/apps/<name>/` erscheint unter `/privat/<name>/`, jede Datei nur nach der Anmeldung bei «Privat». Den Link dazu trägt man in `content.json` ein.

- `data/apps/<name>.json`: eigene Content-Security-Policy, `{ "csp": "…" }`. Ohne diese Datei darf die App nur von der eigenen Seite laden.
- `/privat/<name>/speicher`: ein JSON-Dokument für alle Geräte, mit `GET` lesen und mit `PUT` ersetzen (höchstens 900 KB). Es liegt in `data/speicher/`.

## Auf dem VPS

```sh
useradd --system --home /var/lib/beuggert --shell /usr/sbin/nologin beuggert
git clone https://github.com/beuggert-create/CLaude /opt/beuggert.com
cp /opt/beuggert.com/deploy/beuggert.service /etc/systemd/system/
install -d -o beuggert -g beuggert -m 700 /var/lib/beuggert
install -o beuggert -g beuggert -m 600 /opt/beuggert.com/data.example/content.json /var/lib/beuggert/
cd /opt/beuggert.com
sudo -u beuggert DATA_DIR=/var/lib/beuggert node bin/user.mjs add privat beat
sudo -u beuggert DATA_DIR=/var/lib/beuggert node bin/user.mjs add projekte beat
systemctl enable --now beuggert
```

Danach `deploy/nginx-location.conf` in den HTTPS-Block von beuggert.com übernehmen, mit `nginx -t` prüfen und nginx neu laden.

## Tests

`npm test`
